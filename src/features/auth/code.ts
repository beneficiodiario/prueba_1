import { DEFAULT_LANG, translator, type Lang } from "@/lib/i18n";

/**
 * Utilidades puras del acceso con código de 6 cifras (sin React ni servidor).
 */

/** Cifras del código de acceso (coincide con `otpLength` en `src/lib/auth.ts`). */
export const CODE_LENGTH = 6;

/** Minutos de validez del código (coincide con `ACCESS_CODE_MINUTES` en `src/lib/auth.ts`). */
export const CODE_VALID_MINUTES = 10;

/** Segundos de espera antes de poder pedir otro código. */
export const RESEND_COOLDOWN_SECONDS = 30;

/** Intentos fallidos que admite un código (coincide con `allowedAttempts` en `src/lib/auth.ts`). */
export const MAX_CODE_ATTEMPTS = 5;

/** Espacios (incluidos los no separables) y guiones que la gente escribe o pega entre las cifras. */
const SEPARATORS = /[\s   \-‐-―−.]/g;

/**
 * Normaliza lo que se escribe o pega en el campo del código.
 * - Quita espacios y guiones: "123 456", "123-456" → "123456".
 * - Admite códigos incompletos mientras se escribe ("12" → "12").
 * - Devuelve null si hay cualquier otro carácter (letras, símbolos) o más de 6 cifras.
 */
export function normalizeCode(raw: string): string | null {
  const compact = raw.replace(SEPARATORS, "");
  if (!/^\d*$/.test(compact)) return null;
  if (compact.length > CODE_LENGTH) return null;
  return compact;
}

/** ¿Es un código completo de 6 cifras? */
export function isCompleteCode(code: string): boolean {
  return code.length === CODE_LENGTH && /^\d+$/.test(code);
}

/**
 * Código a partir de un texto pegado. Primero lo intenta como código limpio; si no, busca
 * un único grupo de 6 cifras (p. ej. "Tu código es 123 456"). null si no hay uno claro.
 */
export function codeFromPastedText(text: string): string | null {
  const direct = normalizeCode(text.trim());
  if (direct !== null) return direct;
  const groups = [...text.matchAll(/(?<!\d)(\d{3})[\s -]?(\d{3})(?!\d)/g)].map((m) => `${m[1]}${m[2]}`);
  const unique = [...new Set(groups)];
  return unique.length === 1 ? unique[0] : null;
}

/** Segundos que faltan para poder reenviar (0 si ya se puede). */
export function cooldownRemaining(sentAt: number | null, now: number, seconds = RESEND_COOLDOWN_SECONDS): number {
  if (sentAt === null) return 0;
  const left = Math.ceil((sentAt + seconds * 1000 - now) / 1000);
  return Math.max(0, Math.min(seconds, left));
}

/** Texto del botón de reenviar según la espera pendiente. */
export function resendLabel(remaining: number, lang: Lang = DEFAULT_LANG): string {
  const t = translator(lang);
  return remaining > 0 ? t(`Reenviar código en ${remaining} s`, `Resend code in ${remaining} s`) : t("Reenviar código", "Resend code");
}
