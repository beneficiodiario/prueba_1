import "server-only";
import sharp from "sharp";
import { kv, type KVOp } from "@/lib/db";
import { detectImageType } from "@/features/receipts/server/image";
import { legal } from "@/lib/site";
import { ApiError } from "@/server/api";
import { tr } from "@/server/i18n";
import { storedSize } from "@/server/storage";
import { MAX_AVATAR_UPLOAD_BYTES } from "../types";
import { avatarKey, GLOBAL_AVATAR_BYTES_KEY, profileKey } from "./keys";
import { forgetPublic } from "./public-cache";
import { ensureProfileLocked, withProfileLock } from "./store";

/** Lado de la foto guardada (cuadrada). */
export const AVATAR_SIZE = 256;
/** Tope de la foto guardada (WebP). En base64 ocupa como mucho ~80 KB. */
export const MAX_AVATAR_BYTES = 60 * 1024;
/**
 * Tope de píxeles al decodificar una foto de perfil (~25 MP: más que cualquier cámara de móvil).
 * Los tickets tienen el suyo, mayor. Evita que una imagen pequeña en bytes pero enorme en píxeles
 * se coma la memoria al decodificarla.
 */
export const MAX_AVATAR_INPUT_PIXELS = 25_000_000;
/** Al pasar de esta parte del presupuesto global se avisa una vez en el registro del servidor. */
export const AVATAR_BUDGET_WARN_RATIO = 0.8;
/** Calidades WebP que se prueban, de mejor a peor, hasta quedar por debajo del tope. */
const QUALITY_STEPS = [82, 70, 58, 45, 32] as const;
/**
 * Presupuesto global para fotos de perfil (`AVATAR_STORAGE_BUDGET_MB`, 20 MB por defecto) de
 * los 250 MB del plan gratuito, aparte de los 150 MB de los tickets: un retrato de 256 px en
 * WebP ocupa unos 10–25 KB (≈ 13–33 KB en base64), así que caben más de 600 fotos aun en el
 * peor caso (80 KB) y unas 1.000–1.500 normalmente.
 */
export const DEFAULT_AVATAR_STORAGE_BUDGET_MB = 20;

export function avatarStorageBudgetBytes(env: NodeJS.ProcessEnv = process.env): number {
  const raw = env.AVATAR_STORAGE_BUDGET_MB?.trim();
  const mb = raw ? Number(raw) : NaN;
  return Math.floor((Number.isFinite(mb) && mb > 0 ? mb : DEFAULT_AVATAR_STORAGE_BUDGET_MB) * 1024 * 1024);
}

/** Subidas de foto de perfil al día por IP (`AVATAR_UPLOADS_PER_IP_DAY`, 8 por defecto). */
export function avatarUploadsPerIpDay(env: NodeJS.ProcessEnv = process.env): number {
  const n = Number(env.AVATAR_UPLOADS_PER_IP_DAY?.trim());
  return Number.isInteger(n) && n > 0 ? n : 8;
}

/** Como mucho 2 recodificaciones a la vez en el proceso (decodificar una foto de 4 MB pesa). */
const MAX_ACTIVE = 2;
const MAX_QUEUED = 16;
let active = 0;
const waiting: (() => void)[] = [];

async function withSlot<T>(fn: () => Promise<T>): Promise<T> {
  if (active >= MAX_ACTIVE) {
    if (waiting.length >= MAX_QUEUED) throw new ApiError(503, tr("Ahora mismo estamos procesando muchas fotos. Inténtalo de nuevo en unos segundos.", "We’re processing a lot of photos right now. Try again in a few seconds."));
    await new Promise<void>((resolve) => waiting.push(resolve));
  } else {
    active += 1;
  }
  try {
    return await fn();
  } finally {
    const next = waiting.shift();
    if (next) next();
    else active -= 1;
  }
}

/**
 * Valida y recodifica la foto de perfil. Nunca se guardan los bytes subidos:
 * - tipo real por sus "magic bytes" (JPG, PNG, WebP, AVIF; HEIC si el servidor lo lee) y ≤ 4 MB;
 * - gira según EXIF, recorta al cuadrado central y la deja en 256×256;
 * - WebP sin NINGÚN metadato (EXIF, GPS, ICC…) y ≤ 60 KB (baja la calidad si hace falta).
 */
export async function normalizeAvatar(input: Uint8Array): Promise<Buffer> {
  if (input.length === 0) throw new ApiError(400, tr("No hemos recibido ninguna foto.", "We didn’t receive a photo."));
  if (input.length > MAX_AVATAR_UPLOAD_BYTES) throw new ApiError(413, tr("La foto pesa más de 4 MB. Prueba con otra más ligera.", "The photo is over 4 MB. Try a smaller one."));
  const kind = detectImageType(input);
  if (!kind) throw new ApiError(415, tr("El archivo no es una imagen válida. Usa una foto JPG, PNG o WebP.", "The file isn’t a valid image. Use a JPG, PNG or WebP photo."));
  try {
    return await withSlot(async () => {
      const { data, info } = await sharp(input, { limitInputPixels: MAX_AVATAR_INPUT_PIXELS, failOn: "error", animated: false })
        .rotate()
        .resize({ width: AVATAR_SIZE, height: AVATAR_SIZE, fit: "cover", position: "centre" })
        .toColourspace("srgb")
        .ensureAlpha()
        .raw({ depth: "uchar" })
        .toBuffer({ resolveWithObject: true });
      const raw = { width: info.width, height: info.height, channels: info.channels as 4 };
      let best: Buffer | null = null;
      for (const quality of QUALITY_STEPS) {
        const out = await sharp(data, { raw }).webp({ quality, alphaQuality: 80, effort: 4 }).toBuffer();
        if (!best || out.length < best.length) best = out;
        if (out.length <= MAX_AVATAR_BYTES) break;
      }
      if (!best || best.length > MAX_AVATAR_BYTES) throw new ApiError(413, tr("La foto tiene demasiado detalle. Prueba con otra.", "The photo has too much detail. Try another one."));
      return best;
    });
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (kind === "heic") {
      throw new ApiError(415, tr(
        "No podemos leer fotos HEIC en el servidor. Cambia la cámara a «Más compatible» o elige otra foto.",
        "We can’t read HEIC photos on the server. Set your camera to “Most Compatible” or choose another photo.",
      ));
    }
    throw new ApiError(415, tr("No hemos podido leer la imagen. Prueba con otra foto.", "We couldn’t read the image. Try another photo."));
  }
}

/** Bytes de fotos de perfil en toda la instalación (nunca negativo). */
async function globalAvatarBytes(): Promise<number> {
  const raw = Number(await kv.get(GLOBAL_AVATAR_BYTES_KEY)) || 0;
  return raw >= 0 ? raw : kv.incrby(GLOBAL_AVATAR_BYTES_KEY, 0, { min: 0 });
}

let budgetWarned = false;

/** Un único aviso por instancia cuando las fotos de perfil pasan del 80 % de su presupuesto. */
export function warnIfAvatarBudgetHigh(totalBytes: number, budgetBytes: number = avatarStorageBudgetBytes()): boolean {
  if (budgetWarned || totalBytes <= budgetBytes * AVATAR_BUDGET_WARN_RATIO) return false;
  budgetWarned = true;
  console.warn(
    `[perfil] AVISO: las fotos de perfil ocupan ${Math.round(totalBytes / 1024)} KB, más del ${Math.round(AVATAR_BUDGET_WARN_RATIO * 100)} % de su presupuesto (${Math.round(budgetBytes / 1024)} KB). Revisa si hay abuso o sube AVATAR_STORAGE_BUDGET_MB.`,
  );
  return true;
}

/** Solo tests. */
export function resetAvatarBudgetWarning(): void {
  budgetWarned = false;
}

/** Mensaje de quien tiene el perfil retirado por moderación e intenta subir una foto. */
const moderatedPhotoMessage = () =>
  tr(
    `Tu perfil se ha ocultado por no cumplir las normas de la comunidad, así que no puedes subir una foto. Si crees que es un error, escríbenos a ${legal.email}.`,
    `Your profile has been hidden for breaking the community guidelines, so you can’t upload a photo. If you think this is a mistake, email us at ${legal.email}.`,
  );

/**
 * Sube (o sustituye) la foto de perfil. Lo pesado va fuera del cerrojo; dentro, foto + perfil +
 * contador global en una sola operación atómica. No cuenta para el cupo de fotos de tickets.
 */
export async function setAvatar(userId: string, bytes: Uint8Array): Promise<{ avatarVersion: number }> {
  const webp = await normalizeAvatar(bytes);
  const size = storedSize(webp.length);
  return withProfileLock(userId, async () => {
    const profile = await ensureProfileLocked(userId);
    if (profile.moderated) throw new ApiError(403, moderatedPhotoMessage());
    const delta = size - profile.avatarBytes;
    const totalAfter = delta > 0 ? (await globalAvatarBytes()) + delta : null;
    if (totalAfter !== null && totalAfter > avatarStorageBudgetBytes()) {
      throw new ApiError(503, tr(
        "Ahora mismo no queda espacio para guardar fotos de perfil. Inténtalo más adelante.",
        "There’s no space left for profile photos right now. Try again later.",
      ));
    }
    // Siempre crece (aunque dos subidas caigan en el mismo milisegundo), para que la caché se renueve.
    const avatarVersion = Math.max(Date.now(), (profile.avatarVersion ?? 0) + 1);
    const now = Date.now();
    const ops: KVOp[] = [
      { op: "set", key: avatarKey(userId), value: webp.toString("base64") },
      { op: "set", key: profileKey(userId), value: { ...profile, avatarVersion, avatarBytes: size, updatedAt: now } },
    ];
    if (delta !== 0) ops.push({ op: "incrby", key: GLOBAL_AVATAR_BYTES_KEY, by: delta });
    await kv.atomic(ops);
    forgetPublic(profile);
    if (totalAfter !== null) warnIfAvatarBudgetHigh(totalAfter);
    return { avatarVersion };
  });
}

/** Quita la foto de perfil (y devuelve sus bytes al contador global). */
export async function removeAvatar(userId: string): Promise<void> {
  await withProfileLock(userId, async () => {
    const profile = await ensureProfileLocked(userId);
    const ops: KVOp[] = [
      { op: "del", key: avatarKey(userId) },
      { op: "set", key: profileKey(userId), value: { ...profile, avatarVersion: null, avatarBytes: 0, updatedAt: Date.now() } },
    ];
    if (profile.avatarBytes > 0) ops.push({ op: "incrby", key: GLOBAL_AVATAR_BYTES_KEY, by: -profile.avatarBytes });
    await kv.atomic(ops);
    forgetPublic(profile);
  });
}

/** Foto de perfil propia (una orden). */
export async function getAvatar(userId: string): Promise<Buffer | null> {
  const base64 = await kv.get<string>(avatarKey(userId));
  return typeof base64 === "string" && base64 ? Buffer.from(base64, "base64") : null;
}
