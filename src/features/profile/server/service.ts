import "server-only";
import { z } from "zod";
import { kv, LockTimeoutError, tables, withUserLock } from "@/lib/db";
import { dateInTimeZone, todayISO } from "@/lib/dates";
import { legal } from "@/lib/site";
import { ApiError, parseOrThrow } from "@/server/api";
import { currentLang, tr } from "@/server/i18n";
import { DEFAULT_FRAME, FRAMES, FRAME_UNLOCKS_OPEN, MILESTONES, findFrame, frameState, isFrameId, isSeasonOpen, milestoneText, reachedMilestones, shownFrame, type FrameId, type Metrics } from "../catalog";
import {
  HANDLE_RE,
  MAX_DISPLAY_NAME,
  RESERVED_BRANDS,
  isReservedHandle,
  type HeaderProfile,
  type MyProfile,
  type ProfileOverview,
  type ProfileUpdateInput,
  type PublicProfile,
} from "../types";
import { avatarKey, handleKey, profileKey } from "./keys";
import { forgetPublic, publicAvatarCache, publicProfileCache } from "./public-cache";
import { countActiveReferrals } from "./referrals";
import {
  PROFILE_LOCK_SCOPE,
  ensureProfile,
  ensureProfileLocked,
  fallbackDisplayName,
  parseStoredProfile,
  readProfile,
  resolveDisplayName,
  withProfileLock,
  writeProfile,
  type StoredProfile,
} from "./store";

/*
 * Servidor del perfil. Coste en órdenes de Redis:
 *  - cabecera de la app (`getHeaderProfile`): 1 (GET del perfil);
 *  - página del perfil (`getProfileOverview`): 6 (perfil, movimientos, y HLEN/HVALS de
 *    operaciones, wallets, presupuestos e invitaciones); +3-4 la primera vez (crea el perfil y
 *    su código) y +4 cuando se consigue un marco (cerrojo, lectura, escritura, soltar cerrojo);
 *  - perfil público (`getPublicProfile`): 2 (dirección → id, perfil); su foto, otras 2. Ambos
 *    pasan por una caché en memoria de 45 s (también para direcciones que no existen, ver
 *    `public-cache.ts`): repetir la misma dirección en esa instancia no cuesta ninguna.
 */

export { applyReferral, findReferrer } from "./referrals";
export { getAvatar, removeAvatar, setAvatar } from "./avatar";

/** Caracteres de control, invisibles y de cambio de dirección del texto. */
const INVISIBLE = /[\u0000-\u001f\u007f-\u009f\u00ad\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g;

export function cleanDisplayName(value: string): string {
  return value.normalize("NFC").replace(INVISIBLE, "").replace(/\s+/g, " ").trim();
}

/** Nombres que harían pasar a alguien por la propia app. */
function isReservedName(name: string): boolean {
  const folded = name
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
  return RESERVED_BRANDS.some((word) => folded.includes(word));
}

export function normalizeHandle(value: string): string {
  return value.trim().replace(/^@+/, "").toLowerCase();
}

const displayNameSchema = z
  .string({ error: () => tr("Escribe un nombre.", "Enter a name.") })
  .max(200, { error: () => tr(`Máximo ${MAX_DISPLAY_NAME} caracteres.`, `No more than ${MAX_DISPLAY_NAME} characters.`) })
  .transform(cleanDisplayName)
  .pipe(
    z
      .string()
      .min(1, { error: () => tr("Escribe un nombre.", "Enter a name.") })
      .max(MAX_DISPLAY_NAME, { error: () => tr(`Máximo ${MAX_DISPLAY_NAME} caracteres.`, `No more than ${MAX_DISPLAY_NAME} characters.`) })
      .refine((name) => !isReservedName(name), { error: () => tr("Ese nombre está reservado. Elige otro.", "That name is reserved. Choose another one.") }),
  );

const handleSchema = z
  .string({ error: () => tr("Elige una dirección.", "Choose an address.") })
  .max(100, { error: () => tr("Usa como máximo 20 caracteres.", "Use no more than 20 characters.") })
  .transform(normalizeHandle)
  .pipe(
    z
      .string()
      .regex(HANDLE_RE, {
        error: () => tr(
          "Usa de 3 a 20 letras minúsculas, números, puntos o guiones, empezando y acabando en letra o número.",
          "Use 3 to 20 lowercase letters, numbers, full stops or hyphens, starting and ending with a letter or number.",
        ),
      })
      .refine((handle) => !isReservedHandle(handle), { error: () => tr("Esa dirección está reservada. Elige otra.", "That address is reserved. Choose another one.") }),
  );

const updateSchema = z
  .object({
    displayName: displayNameSchema.optional(),
    handle: handleSchema.nullable().optional(),
    isPublic: z.boolean({ error: () => tr("Valor no válido.", "Invalid value.") }).optional(),
    frameId: z.string().refine(isFrameId, { error: () => tr("Ese marco no existe.", "That frame doesn’t exist.") }).optional(),
  });

function toMyProfile(stored: StoredProfile, account: { name: string }): MyProfile {
  return {
    displayName: resolveDisplayName(stored, account.name),
    handle: stored.handle,
    isPublic: stored.isPublic,
    frameId: shownFrame(stored.frameId, FRAME_UNLOCKS_OPEN),
    avatarVersion: stored.avatarVersion,
    referralCode: stored.referralCode ?? "",
  };
}

/** Métricas de los hitos: hábitos, nunca importes. 5 órdenes. */
async function loadMetrics(userId: string): Promise<Metrics> {
  const [transactions, inversiones, wallets, presupuestos, referidos] = await Promise.all([
    tables.transactions.all(userId),
    tables.investmentOps.count(userId),
    tables.wallets.count(userId),
    tables.budgets.count(userId),
    countActiveReferrals(userId),
  ]);
  const days = new Set<string>();
  const months = new Set<string>();
  let tickets = 0;
  for (const tx of transactions) {
    days.add(tx.date);
    months.add(tx.date.slice(0, 7));
    // Un ticket escaneado y guardado es un gasto con su foto.
    if (tx.receiptId) tickets += 1;
  }
  return {
    movimientos: transactions.length,
    tickets,
    dias: days.size,
    meses: months.size,
    inversiones,
    wallets,
    presupuestos,
    referidos,
  };
}

/** Añade marcos conseguidos (nunca quita). Devuelve el perfil guardado. */
async function persistUnlocked(userId: string, frames: FrameId[]): Promise<StoredProfile> {
  return withProfileLock(userId, async () => {
    const fresh = await ensureProfileLocked(userId);
    const missing = frames.filter((f) => !fresh.unlocked.includes(f));
    if (missing.length === 0) return fresh;
    const next = { ...fresh, unlocked: [...fresh.unlocked, ...missing] };
    await writeProfile(userId, next);
    return next;
  });
}

export async function getProfileOverview(userId: string, account: { name: string; email: string }): Promise<ProfileOverview> {
  const [stored, metrics] = await Promise.all([readProfile(userId), loadMetrics(userId)]);
  let profile = await ensureProfile(userId, stored);
  const reached = reachedMilestones(metrics).map((m) => m.frameId);
  const newlyUnlocked = reached.filter((f) => !profile.unlocked.includes(f));
  if (newlyUnlocked.length > 0) profile = await persistUnlocked(userId, newlyUnlocked);

  const unlocked = new Set<string>(profile.unlocked);
  const today = todayISO();
  const lang = currentLang();
  return {
    profile: toMyProfile(profile, account),
    metrics,
    milestones: MILESTONES.map((m) => {
      const done = unlocked.has(m.frameId) || metrics[m.metric] >= m.goal;
      return {
        id: m.id,
        ...milestoneText(m, lang),
        metric: m.metric,
        goal: m.goal,
        current: done ? m.goal : Math.min(metrics[m.metric], m.goal),
        done,
        frameId: m.frameId,
      };
    }),
    frames: FRAMES.map((f) => ({ id: f.id, state: frameState(f, unlocked, today, FRAME_UNLOCKS_OPEN) })),
    referrals: metrics.referidos,
    // Sin lanzar, lo conseguido se guarda igual pero no se celebra: aún no se puede usar.
    newlyUnlocked: FRAME_UNLOCKS_OPEN ? newlyUnlocked : [],
  };
}

/** Mensaje para quien tiene el perfil retirado por moderación. */
const moderatedMessage = () =>
  tr(
    `Tu perfil se ha ocultado por no cumplir las normas de la comunidad, así que no puede ser público ni tener foto. Si crees que es un error, escríbenos a ${legal.email}.`,
    `Your profile has been hidden for breaking the community guidelines, so it can’t be public or have a photo. If you think this is a mistake, email us at ${legal.email}.`,
  );

/**
 * Suelta una dirección que sigue reservada a nombre de `owner` aunque su perfil ya no la use
 * (o ya no exista): p. ej. si falló soltarla al cambiar de dirección. Se comprueba y se borra
 * con el cerrojo "perfil" de `owner`, así no puede volver a cogerla entre medias; y el borrado
 * es condicionado (solo si sigue siendo suya). true si quedó libre.
 */
async function releaseStaleHandle(owner: string, handle: string): Promise<boolean> {
  try {
    return await withUserLock(
      owner,
      PROFILE_LOCK_SCOPE,
      async () => {
        const profile = await readProfile(owner);
        if (profile?.handle === handle) return false;
        return kv.compareAndDelete(handleKey(handle), owner);
      },
      { waitMs: 1_500 },
    );
  } catch (error) {
    if (error instanceof LockTimeoutError) return false;
    throw error;
  }
}

/**
 * Reserva una dirección pública (SET NX). Si está a nombre de otra persona cuyo perfil ya no la
 * usa (una liberación que falló, o una cuenta que ya no existe), la recupera. Lanza 409 si es
 * de verdad de otra persona.
 */
async function claimHandle(userId: string, handle: string): Promise<void> {
  const key = handleKey(handle);
  for (let attempt = 0; attempt < 2; attempt++) {
    if (await kv.set(key, userId, { nx: true })) return;
    const owner = await kv.get<string>(key);
    if (owner === userId) return;
    if (typeof owner === "string" && owner && !(await releaseStaleHandle(owner, handle))) break;
  }
  throw new ApiError(409, tr("Esa dirección ya la usa otra persona. Prueba con otra.", "Someone else is already using that address. Try another one."), {
    handle: tr("Esa dirección ya la usa otra persona.", "Someone else is already using that address."),
  });
}

export async function updateProfile(userId: string, account: { name: string; email: string }, input: ProfileUpdateInput): Promise<MyProfile> {
  const data = parseOrThrow(updateSchema, input);
  return withProfileLock(userId, async () => {
    const current = await ensureProfileLocked(userId);
    const next: StoredProfile = { ...current };

    if (data.displayName !== undefined) next.displayName = data.displayName;

    if (data.frameId !== undefined && data.frameId !== current.frameId) {
      const frame = findFrame(data.frameId);
      if (!frame || frameState(frame, new Set(current.unlocked), todayISO(), FRAME_UNLOCKS_OPEN) !== "disponible") {
        const msg = tr("Ese marco aún no es tuyo.", "That frame isn’t yours yet.");
        throw new ApiError(400, msg, { frameId: msg });
      }
      next.frameId = frame.id;
    }

    const handleChanges = data.handle !== undefined && data.handle !== current.handle;
    if (handleChanges) next.handle = data.handle ?? null;
    if (data.isPublic !== undefined) {
      if (data.isPublic && current.moderated) throw new ApiError(403, moderatedMessage());
      next.isPublic = data.isPublic && !current.moderated;
    }
    if (!next.handle) {
      if (data.isPublic === true) {
        const msg = tr("Elige una dirección para tu perfil público.", "Choose an address for your public profile.");
        throw new ApiError(400, msg, { handle: msg });
      }
      next.isPublic = false;
    }
    // Al hacerlo público se fija el nombre que se enseña (el de la cuenta si no ha elegido otro).
    if (next.isPublic && !next.displayName) next.displayName = resolveDisplayName(null, account.name);

    const claimed = handleChanges && next.handle ? next.handle : null;
    if (claimed) await claimHandle(userId, claimed);
    try {
      await writeProfile(userId, next);
    } catch (error) {
      if (claimed) await kv.compareAndDelete(handleKey(claimed), userId).catch(() => false);
      throw error;
    }
    if (handleChanges && current.handle) {
      forgetPublic(current);
      await kv.compareAndDelete(handleKey(current.handle), userId).catch(() => false);
    }
    return toMyProfile(next, account);
  });
}

export async function claimFrame(userId: string, frameId: FrameId): Promise<void> {
  const frame = typeof frameId === "string" ? findFrame(frameId) : undefined;
  if (!frame) throw new ApiError(400, tr("Ese marco no existe.", "That frame doesn’t exist."));
  if (frame.unlock.type !== "season") throw new ApiError(400, tr("Ese marco no se puede reclamar.", "That frame can’t be claimed."));
  if (!FRAME_UNLOCKS_OPEN) throw new ApiError(409, tr("Este marco aún no está disponible. Próximamente.", "This frame isn’t available yet. Coming soon."));
  if (!isSeasonOpen(frame.unlock, todayISO())) throw new ApiError(409, tr("Este evento no está abierto ahora. Vuelve en sus fechas.", "This event isn’t open right now. Come back when it is."));
  await persistUnlocked(userId, [frame.id]);
}

/** Dueño y perfil de una dirección pública, solo si el perfil es público y la dirección sigue siendo suya. */
async function resolvePublic(handle: string): Promise<{ owner: string; profile: StoredProfile } | null> {
  if (typeof handle !== "string") return null;
  const normalized = normalizeHandle(handle);
  if (!HANDLE_RE.test(normalized)) return null;
  const owner = await kv.get<string>(handleKey(normalized));
  if (typeof owner !== "string" || !owner) return null;
  const profile = await readProfile(owner);
  if (!profile || !profile.isPublic || profile.moderated || profile.handle !== normalized || !profile.referralCode) return null;
  return { owner, profile };
}

/** Perfil público por dirección (null si no existe o no es público). Con caché en memoria de 45 s. */
export async function getPublicProfile(handle: string): Promise<PublicProfile | null> {
  if (typeof handle !== "string") return null;
  const normalized = normalizeHandle(handle);
  if (!HANDLE_RE.test(normalized)) return null;
  const cached = publicProfileCache.get(normalized);
  if (cached !== undefined) return localizePublicProfile(cached as CachedPublicProfile | null);
  const value = await loadPublicProfile(normalized);
  publicProfileCache.set(normalized, value);
  return localizePublicProfile(value);
}

/** Lo que se cachea no lleva textos traducibles: la misma entrada sirve a visitas en los dos idiomas. */
interface CachedPublicProfile extends Omit<PublicProfile, "displayName" | "badges"> {
  displayName: string | null;
  badgeIds: string[];
}

function localizePublicProfile(cached: CachedPublicProfile | null): PublicProfile | null {
  if (!cached) return null;
  const { badgeIds, displayName, ...rest } = cached;
  const lang = currentLang();
  return {
    ...rest,
    displayName: displayName ?? fallbackDisplayName(),
    badges: MILESTONES.filter((m) => badgeIds.includes(m.id)).map((m) => ({ id: m.id, ...milestoneText(m, lang) })),
  };
}

async function loadPublicProfile(handle: string): Promise<CachedPublicProfile | null> {
  const found = await resolvePublic(handle);
  if (!found) return null;
  const { profile } = found;
  const unlocked = new Set<string>(profile.unlocked);
  // Solo estos campos: sin correo, importes, contadores ni id de usuario.
  return {
    handle: profile.handle!,
    displayName: profile.displayName,
    frameId: shownFrame(profile.frameId, FRAME_UNLOCKS_OPEN),
    avatarVersion: profile.avatarVersion,
    referralCode: profile.referralCode!,
    badgeIds: MILESTONES.filter((m) => unlocked.has(m.frameId)).map((m) => m.id),
    memberSince: profile.memberSince ?? dateInTimeZone(new Date(profile.createdAt || Date.now())).slice(0, 7),
  };
}

/**
 * Foto de un perfil público (2 órdenes: dirección → id; perfil y foto juntos), con caché en
 * memoria de 45 s. Si se pide una versión (`?v=` de la URL) distinta de la cacheada, se vuelve a
 * leer: así una foto recién cambiada en otra instancia nunca se sirve (ni se queda en la CDN)
 * con la versión nueva.
 */
export async function getPublicAvatar(handle: string, version?: number | null): Promise<Buffer | null> {
  if (typeof handle !== "string") return null;
  const normalized = normalizeHandle(handle);
  if (!HANDLE_RE.test(normalized)) return null;
  const cached = publicAvatarCache.get(normalized);
  if (cached !== undefined && (version == null || cached?.version === version)) return cached?.bytes ?? null;
  const fresh = await loadPublicAvatar(normalized);
  publicAvatarCache.set(normalized, fresh);
  return fresh?.bytes ?? null;
}

async function loadPublicAvatar(handle: string): Promise<{ version: number; bytes: Buffer } | null> {
  const owner = await kv.get<string>(handleKey(handle));
  if (typeof owner !== "string" || !owner) return null;
  const [rawProfile, base64] = await kv.mget<unknown>([profileKey(owner), avatarKey(owner)]);
  const profile = parseStoredProfile(rawProfile);
  if (!profile || !profile.isPublic || profile.moderated || profile.handle !== handle || profile.avatarVersion === null) return null;
  return typeof base64 === "string" && base64 ? { version: profile.avatarVersion, bytes: Buffer.from(base64, "base64") } : null;
}

export async function getHeaderProfile(userId: string): Promise<HeaderProfile> {
  const profile = await readProfile(userId);
  return { frameId: shownFrame(profile?.frameId ?? DEFAULT_FRAME, FRAME_UNLOCKS_OPEN), avatarVersion: profile?.avatarVersion ?? null };
}
