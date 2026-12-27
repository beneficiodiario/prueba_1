import { merchantKey } from "@/features/transactions/import/match";
import { currencyOfAmount } from "@/features/transactions/import/values";
import { parseAmountToCents, toCents } from "@/lib/money";

/** Lectura de lo que mandan los móviles. Módulo puro. */

const MERCHANT_MAX = 120;
/** El mismo tope que un movimiento escrito a mano. */
const MAX_CENTS = 1_000_000_000_00;

/** Fuera las marcas invisibles y el punto de las abreviaturas ("120,00 kr.", "Rs.500"), que parecería un decimal. */
const tidyAmount = (text: string) =>
  text
    .normalize("NFKC")
    .replace(/\p{Cf}/gu, "")
    .replace(/S\/\.?/i, "PEN ")
    .replace(/(\p{L})\./gu, "$1 ");

/**
 * Importe de un pago: "12,50 €", "£1.70", "1.234,56 EUR" o un número. Sin moneda escrita es la
 * `preferred` de la persona. Null si no es un gasto: cero, vacío, con signo (una devolución) o en una
 * moneda que no se conoce.
 */
export function readAmount(value: string | number, preferred: string): { amountCents: number; currency: string } | null {
  const text = typeof value === "string" ? tidyAmount(value) : "";
  const currency = currencyOfAmount(text, preferred);
  if (currency === null) return null;
  const money = currency ?? preferred;
  const cents = typeof value === "number" ? toCents(value, money) : parseAmountToCents(text, money);
  return cents !== null && cents > 0 && cents <= MAX_CENTS ? { amountCents: cents, currency: money } : null;
}

/** Comercio en una línea, sin caracteres de control. Null si no trae nada. */
export function cleanMerchant(text: string | null | undefined): string | null {
  const clean = (text ?? "")
    .replace(/[\p{Cc}\p{Cf}\s]+/gu, " ")
    .trim()
    .slice(0, MERCHANT_MAX)
    .trim();
  return clean || null;
}

/** ¿Pueden hablar del mismo pago? El primer aviso a veces llega sin comercio. */
export const compatibleMerchants = (a: string | null, b: string | null): boolean => !a || !b || merchantKey(a) === merchantKey(b);
