import type { ParsedReceipt } from "@/lib/db/schema/receipts";
import { DEFAULT_CATEGORIES } from "@/lib/categories";
import { isClockTime, isISODate, todayISO } from "@/lib/dates";
import { SUPPORTED_CURRENCIES, toCents } from "@/lib/money";
import { cleanMerchantName } from "./parser";

/** Forma de la respuesta estructurada que pedimos a la IA (importes en unidades, no céntimos). */
export interface AiReceiptOutput {
  merchant: string | null;
  date: string | null;
  time: string | null;
  total: number | null;
  tax: number | null;
  currency: string | null;
  category: string | null;
  payment_method: "card" | "cash" | null;
  items: { description: string; amount: number | null }[];
}

export const EXPENSE_CATEGORY_IDS = DEFAULT_CATEGORIES.filter((c) => c.kind === "expense").map((c) => c.id);

/** Por encima, la lectura es absurda. En la mayoría de monedas 50.000 es una compra normal (COP, IDR…), así que solo se corta mucho más arriba. */
const MAX_UNITS = 50_000_000;
const MAX_UNITS_BY_CURRENCY: Record<string, number> = { EUR: 50_000, USD: 50_000, GBP: 50_000, CHF: 50_000 };
const CURRENCY_CODES: readonly string[] = SUPPORTED_CURRENCIES.map((c) => c.code);

/** Quita caracteres de control y de formato (incl. marcas bidi que invierten el texto) de un texto de la IA. */
export function stripControlChars(s: string): string {
  return s.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+/gu, " ").replace(/\s+/g, " ").trim();
}

/**
 * Valida y normaliza lo que devuelve el modelo: nunca nos fiamos a ciegas de una
 * respuesta externa (fechas futuras, importes absurdos, categorías inventadas…).
 */
export function sanitizeAiReceipt(raw: AiReceiptOutput, opts: { today?: string } = {}): ParsedReceipt {
  const today = opts.today && isISODate(opts.today) ? opts.today : todayISO();
  const code = typeof raw.currency === "string" ? raw.currency.trim().toUpperCase() : "";
  // Un "$" sin país lo resuelve `settleCurrency` con la moneda de la persona.
  const currency = CURRENCY_CODES.includes(code) || code === "$" || code === "¥" ? code : null;
  const maxUnits = MAX_UNITS_BY_CURRENCY[currency ?? "EUR"] ?? MAX_UNITS;
  const money = (v: number | null): number | null => {
    if (typeof v !== "number" || !Number.isFinite(v) || v <= 0 || v > maxUnits) return null;
    const cents = toCents(v, currency ?? undefined);
    return cents > 0 ? cents : null;
  };
  const totalCents = money(raw.total);
  let taxCents = money(raw.tax);
  if (taxCents !== null && totalCents !== null && taxCents >= totalCents) taxCents = null;
  const date = raw.date && isISODate(raw.date) && raw.date <= today && raw.date >= "2000-01-01" ? raw.date : null;
  const time = isClockTime(raw.time) ? raw.time : null;
  const merchant = typeof raw.merchant === "string" ? (cleanMerchantName(stripControlChars(raw.merchant).slice(0, 200)) ?? null) : null;
  const categoryId = raw.category && EXPENSE_CATEGORY_IDS.includes(raw.category) ? raw.category : null;
  const paymentMethod = raw.payment_method === "card" || raw.payment_method === "cash" ? raw.payment_method : null;
  const items = (Array.isArray(raw.items) ? raw.items : [])
    .filter((i) => i && typeof i.description === "string" && stripControlChars(i.description).length > 0)
    .slice(0, 60)
    .map((i) => ({
      description: stripControlChars(i.description).slice(0, 80),
      amountCents: typeof i.amount === "number" && Number.isFinite(i.amount) && Math.abs(i.amount) <= maxUnits ? toCents(i.amount, currency ?? undefined) : null,
    }));
  const confidence =
    Math.round(
      ((totalCents !== null ? 0.5 : 0) + (date ? 0.2 : 0) + (merchant ? 0.15 : 0) + (categoryId ? 0.1 : 0) + (paymentMethod ? 0.05 : 0)) * 100,
    ) / 100;
  return { merchant, date, time, totalCents, taxCents, currency, categoryId, paymentMethod, items, confidence };
}
