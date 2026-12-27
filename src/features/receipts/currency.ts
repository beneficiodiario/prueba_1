import type { ParsedReceipt } from "@/lib/db/schema/receipts";
import { SUPPORTED_CURRENCIES, rescaleCents } from "@/lib/money";
import type { ReviewValues } from "./types";

const AMOUNTS = ["amountCents", "taxCents"] as const;

/** Lectura de un ticket con la moneda ya decidida. */
export interface SettledReceipt extends ParsedReceipt {
  currency: string;
}

/** Símbolos que comparten varias monedas, con la más habitual de cada uno. */
const SHARED_SYMBOLS: Record<string, string> = { $: "USD", "¥": "JPY" };

function currencyOf(read: string | null, fallback: string): string {
  if (read === null) return fallback;
  const usual = SHARED_SYMBOLS[read];
  if (!usual) return read;
  // "R$" o "NT$" también valen: el OCR se come las letras a menudo.
  return SUPPORTED_CURRENCIES.find((c) => c.code === fallback)?.symbol.includes(read) ? fallback : usual;
}

/**
 * Decide la moneda de un ticket. Si no la dice, es `fallback` (la de la cuenta principal o la de la
 * persona). Un "$" suelto tampoco la dice: es la de `fallback` si usa ese símbolo y, si no, el dólar.
 * Los importes se leen con dos decimales y se pasan a la unidad menor de la moneda elegida.
 */
export function settleCurrency(parsed: ParsedReceipt, fallback: string): SettledReceipt {
  const currency = currencyOf(parsed.currency, fallback);
  const rescale = (cents: number | null) => rescaleCents(cents, parsed.currency ?? undefined, currency);
  return {
    ...parsed,
    currency,
    totalCents: rescale(parsed.totalCents),
    taxCents: rescale(parsed.taxCents),
    items: parsed.items.map((item) => ({ ...item, amountCents: rescale(item.amountCents) })),
  };
}

/** Un cambio de la persona en la revisión. Si elige una cuenta en otra moneda, los importes siguen siendo el mismo número. */
export function applyReview(prev: ReviewValues, patch: Partial<ReviewValues>): ReviewValues {
  const next = { ...prev, ...patch };
  for (const key of AMOUNTS) if (!(key in patch)) next[key] = rescaleCents(prev[key], prev.currency, next.currency);
  return next;
}

/**
 * Lo que lee la IA rellena la revisión sin pisar lo que la persona ya ha tocado. Cada importe viene en
 * la moneda de quien lo puso, así que se reescala si la que queda al final es otra.
 */
export function mergeReview(prev: ReviewValues, fromAi: ReviewValues, touched: ReadonlySet<keyof ReviewValues>): ReviewValues {
  const next: ReviewValues = { ...fromAi, note: prev.note };
  for (const key of touched) Object.assign(next, { [key]: prev[key] });
  for (const key of AMOUNTS) {
    next[key] = rescaleCents(next[key], touched.has(key) ? prev.currency : fromAi.currency, next.currency);
  }
  return next;
}
