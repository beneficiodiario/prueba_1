import { PAYMENT_METHODS, paymentMethodName } from "@/lib/categories";
import { isClockTime, isISODate } from "@/lib/dates";
import type { PaymentMethod, TransactionKind } from "@/lib/db/schema";
import { foldText } from "@/lib/fold";
import { LANGS } from "@/lib/i18n";
import { SUPPORTED_CURRENCIES, toCents } from "@/lib/money";

/** Lectura de las celdas de un CSV: fechas, importes, tipo, método de pago y moneda. Módulo puro. */

export type DateOrder = "dmy" | "mdy" | "ymd";
export type DecimalMark = "," | ".";

/** Más largo que esto no es una fecha ni un importe: evita repasar textos enormes. */
const MAX_VALUE_LENGTH = 60;

export const DATE_ORDERS: readonly DateOrder[] = ["dmy", "mdy", "ymd"];

const MONTHS: readonly (readonly string[])[] = [
  ["ene", "jan"],
  ["feb"],
  ["mar"],
  ["abr", "apr"],
  ["may"],
  ["jun"],
  ["jul"],
  ["ago", "aug"],
  ["sep", "set"],
  ["oct"],
  ["nov"],
  ["dic", "dec"],
];

function monthNumber(token: string): number | null {
  if (/^\d{1,2}$/.test(token)) return Number(token);
  if (!/^\p{L}{3,}$/u.test(token)) return null;
  const index = MONTHS.findIndex((names) => names.includes(token.slice(0, 3)));
  return index === -1 ? null : index + 1;
}

/** "01/12/2026", "1-12-26", "2026-12-01 10:22", "20261201" o "1 dic 2026" → "2026-12-01". */
export function parseDate(text: string, order: DateOrder): string | null {
  if (text.length > MAX_VALUE_LENGTH) return null;
  // Fuera la hora, si la lleva.
  const clean = foldText(text)
    .trim()
    .replace(/[t ]+\d{1,2}[:.]\d{2}([:.]\d{2})?(\.\d+)?\s*(z|[+-]\d{2}:?\d{2})?$/, "");
  const compact = /^(\d{4})(\d{2})(\d{2})$/.exec(clean);
  const tokens = compact && order === "ymd" ? compact.slice(1) : clean.split(/[/.\-\s]+(?:de\s+)?/).filter(Boolean);
  if (tokens.length !== 3) return null;
  const [year, month, day] =
    order === "ymd" ? tokens : order === "dmy" ? [tokens[2], tokens[1], tokens[0]] : [tokens[2], tokens[0], tokens[1]];
  const m = monthNumber(month);
  if (m === null || !/^\d{1,2}$/.test(day) || !/^(\d{4}|\d{2})$/.test(year)) return null;
  // Con el año delante se exigen cuatro cifras: "26-12-01" sería ambiguo.
  if (year.length === 2 && order === "ymd") return null;
  const y = year.length === 2 ? 2000 + Number(year) : Number(year);
  const iso = `${y}-${String(m).padStart(2, "0")}-${day.padStart(2, "0")}`;
  return y >= 1970 && y <= 2100 && isISODate(iso) ? iso : null;
}

/** "9:05", "09:05" o "09:05:33" → "09:05". */
export function parseTime(text: string): string | null {
  const [, hour, minutes] = /^(\d{1,2}):(\d{2})(:\d{2})?$/.exec(text.trim()) ?? [];
  const time = `${hour?.padStart(2, "0")}:${minutes}`;
  return isClockTime(time) ? time : null;
}

const NUMBER: Record<DecimalMark, RegExp> = {
  ",": /^(\d+|\d{1,3}(\.\d{3})+)(,\d*)?$/,
  ".": /^(\d+|\d{1,3}(,\d{3})+)?(\.\d*)?$/,
};

/**
 * Importe con signo en céntimos: "-1.234,56 €", "12,50-", "(12,50)", "+1,234.56". A diferencia de
 * `parseAmountToCents`, no adivina el decimal: en un archivo, "1.234" se lee según el resto de la columna.
 */
export function parseSignedCents(text: string, mark: DecimalMark, currency: string): number | null {
  if (text.length > MAX_VALUE_LENGTH) return null;
  let s = text.normalize("NFKC").replace(/^'/, "").replace(/[\s']/g, "").replace(/−/g, "-");
  const parenthesised = /^\((.+)\)$/.exec(s);
  if (parenthesised) s = `-${parenthesised[1]}`;
  s = s.replace(/^([+-]?)(?:[\p{L}\p{Sc}]+)([+-]?)/u, "$1$2").replace(/([+-]?)[\p{L}\p{Sc}]+([+-]?)$/u, "$1$2");
  const sign = /^([+-]?)(.*?)([+-]?)$/.exec(s);
  if (!sign || (sign[1] && sign[3])) return null;
  const digits = sign[2];
  if (!/\d/.test(digits) || !NUMBER[mark].test(digits)) return null;
  const plain = digits.replaceAll(mark === "," ? "." : ",", "").replace(mark, ".");
  const cents = toCents(Number(plain), currency);
  if (!Number.isSafeInteger(cents)) return null;
  return sign[1] === "-" || sign[3] === "-" ? -cents || 0 : cents;
}

const KIND_WORDS: Record<TransactionKind, readonly string[]> = {
  expense: ["gasto", "gastos", "cargo", "cargos", "debe", "d", "debito", "adeudo", "pago", "expense", "debit", "out", "-"],
  income: ["ingreso", "ingresos", "abono", "abonos", "haber", "h", "credito", "income", "credit", "in", "c", "+"],
};

/** "Gasto", "Cargo", "D", "Abono"… → tipo de movimiento; null si la celda dice otra cosa. */
export function parseKind(text: string): TransactionKind | null {
  const word = foldText(text).trim();
  if (KIND_WORDS.expense.includes(word)) return "expense";
  return KIND_WORDS.income.includes(word) ? "income" : null;
}

/** Estados de un pago que no ha movido dinero: pendiente, rechazado, anulado… */
export const isUnsettled = (text: string) => /^(pend|revert|declin|rechaz|fail|fallid|cancel|anulad)/.test(foldText(text).trim());

/** El título de una columna sin tildes, signos ni mayúsculas, para compararlo: "F. Operación" → "f operacion". */
export const titleText = (cell: string) => foldText(cell).replace(/[^\p{L}\p{N}]+/gu, " ").trim();

const CURRENCY_WORDS: Record<string, string> = { euro: "EUR", euros: "EUR", us$: "USD", $: "USD", "¥": "JPY" };

/**
 * Código, símbolo o nombre de una moneda. Un símbolo compartido ("$", "kr") es la `preferred` si lo usa.
 * Uno hecho solo de letras ("R", "km") también puede ser otra palabra: vale únicamente si es el de la `preferred`.
 */
export function parseCurrency(text: string, preferred: string): string | null {
  const word = text.trim().toLowerCase();
  const code = /^[a-z]{3}$/.test(word) ? word.toUpperCase() : null;
  if (code && SUPPORTED_CURRENCIES.some((c) => c.code === code)) return code;
  const matches = SUPPORTED_CURRENCIES.filter((c) => c.symbol.toLowerCase() === word).map((c): string => c.code);
  if (matches.includes(preferred)) return preferred;
  // Símbolos de tres letras que solo son de una moneda: "lei", "din", "KSh", "CFA".
  if (code) return matches.length === 1 ? matches[0] : code;
  // "C$" es de Nicaragua y también de Canadá: si no es la de la persona, no se adivina.
  if (word === "c$") return preferred === "CAD" ? "CAD" : null;
  return CURRENCY_WORDS[word] ?? (matches.length === 1 && !/^[a-z]+$/.test(word) ? matches[0] : null);
}

/** Moneda escrita junto a un importe ("-100,00 USD", "€ 3"): undefined si no lleva, null si no se conoce. */
export function currencyOfAmount(text: string, preferred: string): string | null | undefined {
  const written = /[\p{L}\p{Sc}]+/u.exec(text)?.[0];
  return written ? supportedCurrency(written, preferred) : undefined;
}

function supportedCurrency(word: string, preferred: string): string | null {
  const currency = parseCurrency(word, preferred);
  return SUPPORTED_CURRENCIES.some((c) => c.code === currency) ? currency : null;
}

/** Moneda que dice el título de una columna ("Importe (USD)", "IMPORTE €"), si dice alguna. */
export function currencyOfTitle(title: string, preferred: string): string | null {
  for (const word of title.split(/[^\p{L}\p{Sc}]+/u)) {
    // Un código se escribe en mayúsculas: "pen" o "cop" podrían ser otra palabra.
    if (/^\p{L}{3}$/u.test(word) && word !== word.toUpperCase()) continue;
    const currency = supportedCurrency(word, preferred);
    if (currency) return currency;
  }
  return null;
}

/** Método de pago con el nombre que le da la propia exportación (en español o en inglés). */
export function parseMethod(text: string): PaymentMethod | null {
  const word = foldText(text).trim();
  const found = PAYMENT_METHODS.find(({ id }) => LANGS.some((lang) => foldText(paymentMethodName(id, lang) ?? "") === word));
  return found?.id ?? null;
}

/** Deshace el apóstrofo que la exportación antepone a las celdas que parecen fórmulas (ver `neutralizeFormula`). */
export function plainText(text: string): string {
  return text.replace(/^'(?=[=+\-@])/, "");
}
