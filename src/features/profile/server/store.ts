import "server-only";
import { randomBytes } from "node:crypto";
import { kv, LockTimeoutError, withUserLock } from "@/lib/db";
import { dateInTimeZone } from "@/lib/dates";
import { ApiError } from "@/server/api";
import { tr } from "@/server/i18n";
import { DEFAULT_FRAME, isFrameId, type FrameId } from "../catalog";
import { applyShareChange, LOOSE_ACCOUNT_ID, parseShareSettings, type ShareSettings } from "../share";
import { HANDLE_RE, MAX_DISPLAY_NAME, REFERRAL_CODE_RE } from "../types";
import { profileKey, referralCodeKey } from "./keys";
import { forgetPublic } from "./public-cache";

/** Lo que se guarda en `u:<id>:profile`. */
export interface StoredProfile {
  /** null: aún no lo ha elegido (se usa el nombre de la cuenta o "Persona usuaria"). */
  displayName: string | null;
  /**
   * `displayName` lo ha escrito la persona. Al publicar sin elegir nombre se guarda ahí el de la
   * cuenta: ese solo se enseña mientras el perfil es público.
   */
  nameChosen: boolean;
  handle: string | null;
  isPublic: boolean;
  frameId: FrameId;
  avatarVersion: number | null;
  /** Lo que ocupa la foto guardada (base64), para devolverlo al contador global al cambiarla. */
  avatarBytes: number;
  referralCode: string | null;
  /** Marcos conseguidos (hitos, eventos, regalos). Nunca se quitan. */
  unlocked: FrameId[];
  /** "YYYY-MM" de alta de la cuenta. */
  memberSince: string | null;
  /**
   * Retirado por moderación (`scripts/moderar-perfil.mjs --ocultar`): no puede volver a ser
   * público ni subir foto hasta que se restaure (`--restaurar`).
   */
  moderated: boolean;
  /** Qué datos enseña en su perfil público. Solo cuenta mientras es público. */
  share: ShareSettings;
  createdAt: number;
  updatedAt: number;
}

export const PROFILE_LOCK_SCOPE = "perfil" as const;
/** Nombre público cuando la cuenta no tiene nombre. Nunca se deriva del correo. */
export const fallbackDisplayName = (): string => tr("Persona usuaria", "User");

/**
 * Interpreta lo guardado, tolerando perfiles parciales (p. ej. uno creado por
 * `scripts/grant-reward.mjs` con solo `unlocked`). null si no hay nada.
 */
export function parseStoredProfile(raw: unknown): StoredProfile | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  const handle = typeof r.handle === "string" && HANDLE_RE.test(r.handle) ? r.handle : null;
  const unlocked = Array.isArray(r.unlocked) ? [...new Set(r.unlocked.filter(isFrameId))] : [];
  const moderated = r.moderated === true;
  return {
    displayName: typeof r.displayName === "string" && r.displayName.trim() ? r.displayName.slice(0, MAX_DISPLAY_NAME) : null,
    nameChosen: r.nameChosen === true,
    handle,
    isPublic: r.isPublic === true && handle !== null && !moderated,
    frameId: isFrameId(r.frameId) ? r.frameId : DEFAULT_FRAME,
    avatarVersion: num(r.avatarVersion),
    avatarBytes: Math.max(0, Math.trunc(num(r.avatarBytes) ?? 0)),
    referralCode: typeof r.referralCode === "string" && REFERRAL_CODE_RE.test(r.referralCode) ? r.referralCode : null,
    unlocked,
    memberSince: typeof r.memberSince === "string" && /^\d{4}-\d{2}$/.test(r.memberSince) ? r.memberSince : null,
    moderated,
    share: parseShareSettings(r.share),
    createdAt: num(r.createdAt) ?? 0,
    updatedAt: num(r.updatedAt) ?? 0,
  };
}

/** Perfil guardado (una orden). null si aún no existe. */
export async function readProfile(userId: string): Promise<StoredProfile | null> {
  return parseStoredProfile(await kv.get(profileKey(userId)));
}

export function resolveDisplayName(stored: StoredProfile | null, accountName: string | null | undefined): string {
  return stored?.displayName ?? (accountName?.trim().slice(0, MAX_DISPLAY_NAME) || fallbackDisplayName());
}

/** Cerrojo "perfil" del usuario; si está ocupado demasiado tiempo, 409 con un mensaje para la persona. */
export async function withProfileLock<T>(userId: string, fn: () => Promise<T>): Promise<T> {
  try {
    return await withUserLock(userId, PROFILE_LOCK_SCOPE, fn);
  } catch (error) {
    if (error instanceof LockTimeoutError) throw new ApiError(409, tr(error.message, "Another operation is in progress. Try again in a few seconds."));
    throw error;
  }
}

/** Alfabeto de `REFERRAL_CODE_RE`: 32 símbolos sin i, o, 0 ni 1. */
const CODE_ALPHABET = "abcdefghjklmnpqrstuvwxyz23456789";

export function generateReferralCode(): string {
  const bytes = randomBytes(8);
  let out = "";
  for (const byte of bytes) out += CODE_ALPHABET[byte & 31];
  return out;
}

/** Reserva un código de invitación libre (SET NX). Unas pocas órdenes como mucho. */
async function claimReferralCode(userId: string): Promise<string> {
  for (let attempt = 0; attempt < 6; attempt++) {
    const code = generateReferralCode();
    if (await kv.set(referralCodeKey(code), userId, { nx: true })) return code;
  }
  throw new Error("No se pudo generar un código de invitación libre.");
}

const toMs = (value: unknown): number => {
  if (value === null || value === undefined) return 0;
  const ms = value instanceof Date ? value.getTime() : new Date(value as string | number).getTime();
  return Number.isFinite(ms) ? ms : 0;
};

/** Registro de la cuenta (better-auth). */
export const accountRecordKey = (userId: string) => `ba:user:${userId}`;

/** Fecha de alta que lleva ese registro. 0 si no existe. */
export const accountCreatedAt = (record: unknown): number => toMs((record as { createdAt?: unknown } | null)?.createdAt);

/** Fecha de alta de la cuenta: una orden. 0 si no existe. */
export async function readAccountCreatedAt(userId: string): Promise<number> {
  return accountCreatedAt(await kv.get(accountRecordKey(userId)));
}

/**
 * Perfil del usuario, creándolo la primera vez (con su código de invitación). Si ya existe
 * completo, una sola orden. La creación va bajo el cerrojo "perfil": dos cargas a la vez no
 * reservan dos códigos.
 */
export async function ensureProfile(userId: string, current?: StoredProfile | null): Promise<StoredProfile> {
  const existing = current === undefined ? await readProfile(userId) : current;
  if (existing?.referralCode && existing.memberSince) return existing;
  return withProfileLock(userId, () => ensureProfileLocked(userId));
}

/** Como `ensureProfile`, para quien YA tiene el cerrojo "perfil" (no es reentrante). Lee siempre. */
export async function ensureProfileLocked(userId: string): Promise<StoredProfile> {
  const fresh = await readProfile(userId);
  if (fresh?.referralCode && fresh.memberSince) return fresh;
  const now = Date.now();
  let claimed: string | null = null;
  try {
    const referralCode = fresh?.referralCode ?? (claimed = await claimReferralCode(userId));
    const createdAt = (await readAccountCreatedAt(userId)) || now;
    const next: StoredProfile = {
      displayName: null,
      nameChosen: false,
      handle: null,
      isPublic: false,
      frameId: DEFAULT_FRAME,
      avatarVersion: null,
      avatarBytes: 0,
      unlocked: [],
      moderated: false,
      share: parseShareSettings(null),
      ...fresh,
      createdAt: fresh?.createdAt || now,
      referralCode,
      memberSince: fresh?.memberSince ?? dateInTimeZone(new Date(createdAt)).slice(0, 7),
      updatedAt: now,
    };
    await kv.set(profileKey(userId), next);
    forgetPublic(next);
    return next;
  } catch (error) {
    if (claimed) await kv.compareAndDelete(referralCodeKey(claimed), userId).catch(() => false);
    throw error;
  }
}

/**
 * Guarda el perfil completo (llamar dentro de `withProfileLock`). Olvida lo cacheado de su
 * dirección y su código en esta instancia (si cambia de dirección, olvidar también la anterior).
 */
export async function writeProfile(userId: string, profile: StoredProfile): Promise<void> {
  await kv.set(profileKey(userId), { ...profile, updatedAt: Date.now() });
  forgetPublic(profile);
}

/**
 * Deja de enseñar los movimientos sin cuenta, si los enseñaba. Se llama antes de borrar una cuenta:
 * los suyos pasan a no tener ninguna y, sin esto, se harían públicos sin que nadie lo pidiera.
 */
export async function stopSharingLooseMovements(userId: string): Promise<boolean> {
  if (!(await readProfile(userId))?.share.accounts.includes(LOOSE_ACCOUNT_ID)) return false;
  await withProfileLock(userId, async () => {
    const profile = await ensureProfileLocked(userId);
    await writeProfile(userId, { ...profile, share: applyShareChange(profile.share, { accounts: { [LOOSE_ACCOUNT_ID]: false } }) });
  });
  return true;
}
