import type { Lang } from "@/lib/i18n";
import { minorUnitDigits, parseAmountToCents } from "@/lib/money";

/** Longitud máxima del texto editable (dígitos y separadores). */
export const AMOUNT_MAX_LENGTH = 15;

/** Deja solo dígitos y separadores ("€ 1.234,56" → "1.234,56") y recorta la longitud. */
export function sanitizeAmountText(raw: string): string {
  return raw.replace(/[^\d.,]/g, "").slice(0, AMOUNT_MAX_LENGTH);
}

/**
 * Texto → céntimos. `null` si está vacío, no es un número o no cabe en un entero seguro
 * (15 nueves daban 99999999999999900 céntimos, fuera de `Number.MAX_SAFE_INTEGER`).
 */
export function amountTextToCents(text: string, currency: string): number | null {
  const cents = parseAmountToCents(text, currency);
  return cents !== null && Number.isSafeInteger(cents) ? cents : null;
}

/** Céntimos → texto editable sin separador de miles: 123450 → "1234,50" ("1234.50" en inglés); 1200 → "12". */
export function centsToEditable(cents: number | null, currency: string, lang: Lang = "es"): string {
  if (cents === null) return "";
  const digits = minorUnitDigits(currency);
  const value = cents / 10 ** digits;
  return Number.isInteger(value) ? String(value) : value.toFixed(digits).replace(".", lang === "en" ? "." : ",");
}
