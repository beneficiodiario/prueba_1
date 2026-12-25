import "server-only";
import { cache } from "react";
import { describeError } from "@/server/api";
import { blockState, type BlockState } from "./server/blocks";
import type { Referrer } from "./server/referrals";
import { findReferrer, getPublicAvatar, getPublicProfile, getPublicShare } from "./server/service";
import { getSharedNumbers, getSharedOutline, isOwnProfile } from "./server/shared-view";
import { toOverview, type SharedOutline, type SharedOverview } from "./share";
import { HANDLE_RE, type PublicProfile } from "./types";
import { parseReferralParam } from "./ui-logic";
import { photoDataUri } from "./components/og-cards";

/** Dirección de la URL → candidato válido (sin tocar la base de datos si el formato no vale). */
function handleFromParam(raw: string): string | null {
  let value: string;
  try {
    value = decodeURIComponent(raw);
  } catch {
    return null;
  }
  value = value.trim().replace(/^@/, "").toLowerCase();
  return HANDLE_RE.test(value) ? value : null;
}

/**
 * Perfil público por dirección (memorizado durante la petición: lo usan la página y sus metadatos).
 * null si no existe o es privado: las dos cosas dan el mismo 404.
 */
export const loadPublicProfile = cache(async (raw: string): Promise<PublicProfile | null> => {
  const handle = handleFromParam(raw);
  if (!handle) return null;
  return getPublicProfile(handle);
});

export interface SharedData {
  /** Con sesión: los números, sin los movimientos (van en la página de cada cuenta). */
  numbers: SharedOverview | null;
  /** Sin sesión: solo nombres. */
  outline: SharedOutline | null;
  isOwn: boolean;
  /** Comparte algo, pero no se ha podido leer. */
  failed: boolean;
}

/** Lo que enseña un perfil a quien lo mira. `viewerId` es null si no tiene sesión: entonces no hay números. */
export async function loadSharedData(handle: string, viewerId: string | null): Promise<SharedData> {
  const nothing: SharedData = { numbers: null, outline: null, isOwn: false, failed: false };
  try {
    if (!viewerId) return { ...nothing, outline: await getSharedOutline(handle) };
    const [numbers, isOwn] = await Promise.all([getSharedNumbers(viewerId, handle), isOwnProfile(viewerId, handle)]);
    return { ...nothing, numbers: numbers && toOverview(numbers), isOwn };
  } catch (error) {
    // El perfil se ve igual: solo faltan los datos.
    console.error("[perfil] No se pudo leer lo compartido:", describeError(error));
    return { ...nothing, failed: true };
  }
}

/** Bloqueos entre quien mira y el titular del perfil. */
export async function loadBlockState(handle: string, viewerId: string | null): Promise<BlockState> {
  const ownerId = viewerId && (await getPublicShare(handle))?.ownerId;
  return ownerId ? blockState(viewerId, ownerId) : { key: null, blocksViewer: false };
}

/** Foto pública lista para la imagen de compartir (PNG en data URI) o null. */
export async function loadPublicPhoto(profile: PublicProfile): Promise<string | null> {
  if (profile.avatarVersion === null) return null;
  try {
    return await photoDataUri(await getPublicAvatar(profile.handle, profile.avatarVersion));
  } catch {
    return null;
  }
}

export interface Invite {
  /** Código con el que viaja la invitación hasta el registro. null: el enlace no es de nadie. */
  code: string | null;
  /** Nombre de quien invita, si ha elegido uno. */
  referrer: string | null;
  /** Su perfil, si es público. */
  profile: Referrer["profile"];
  /** Lo ha abierto quien invita. */
  isOwn: boolean;
}

const NO_INVITE: Invite = { code: null, referrer: null, profile: null, isOwn: false };

/** Quién invita con ese enlace (código o dirección). Un fallo del servidor no rompe la página: texto genérico. */
export const loadInvite = cache(async (raw: string, viewerId: string | null = null): Promise<Invite> => {
  let decoded = raw;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    // Se queda tal cual y no pasará la validación.
  }
  try {
    const found = await findReferrer(decoded);
    if (!found) return NO_INVITE;
    return { code: found.code, referrer: found.name, profile: found.profile, isOwn: found.ownerId === viewerId };
  } catch {
    // Sin poder comprobarlo, el código se conserva: lo validará el servidor al aplicarlo.
    return { ...NO_INVITE, code: parseReferralParam(decoded) };
  }
});
