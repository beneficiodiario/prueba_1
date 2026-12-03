import "server-only";
import { cache } from "react";
import { findReferrer, getPublicAvatar, getPublicProfile } from "./server/service";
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

/** Foto pública lista para la imagen de compartir (PNG en data URI) o null. */
export async function loadPublicPhoto(profile: PublicProfile): Promise<string | null> {
  if (profile.avatarVersion === null) return null;
  try {
    return await photoDataUri(await getPublicAvatar(profile.handle, profile.avatarVersion));
  } catch {
    return null;
  }
}

/**
 * Invitación: código válido y nombre de quien invita (null si su perfil no es público ahora mismo
 * o el código no existe). Un fallo del servidor no rompe la página: se muestra el texto genérico.
 */
export const loadInvite = cache(async (raw: string): Promise<{ code: string | null; referrer: string | null }> => {
  let decoded = raw;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    // Se queda tal cual y no pasará la validación.
  }
  const code = parseReferralParam(decoded);
  if (!code) return { code: null, referrer: null };
  try {
    const found = await findReferrer(code);
    if (!found) return { code: null, referrer: null };
    return { code, referrer: found.displayName?.trim() || null };
  } catch {
    // Sin poder comprobarlo, el código se conserva: lo validará el servidor al aplicarlo.
    return { code, referrer: null };
  }
});
