import { PAYMENT_METHODS, paymentMethodName } from "@/lib/categories";
import { isISODate } from "@/lib/dates";
import type { PaymentMethod, TransactionKind } from "@/lib/db/schema";
import { foldText } from "@/lib/fold";
import { LANGS } from "@/lib/i18n";
import { toCents } from "@/lib/money";

/** Lectura de las celdas de un CSV: fechas, importes, tipo, método de pago y moneda. Módulo puro. */

export type DateOrder = "dmy" | "mdy" | "ymd";
export type DecimalMark = "," | ".";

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

const NUMBER: Record<DecimalMark, RegExp> = {
  ",": /^(\d+|\d{1,3}(\.\d{3})+)(,\d*)?$/,
  ".": /^(\d+|\d{1,3}(,\d{3})+)?(\.\d*)?$/,
};

/**
 * Importe con signo en céntimos: "-1.234,56 €", "12,50-", "(12,50)", "+1,234.56". A diferencia de
 * `parseAmountToCents`, no adivina el decimal: en un archivo, "1.234" se lee según el resto de la columna.
 */
export function parseSignedCents(text: string, mark: DecimalMark, currency: string): number | null {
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

const CURRENCY_SYMBOLS: Record<string, string> = { "€": "EUR", "£": "GBP", euro: "EUR", euros: "EUR" };

export function parseCurrency(text: string): string | null {
  const clean = text.trim();
  if (/^[A-Za-z]{3}$/.test(clean)) return clean.toUpperCase();
  return CURRENCY_SYMBOLS[clean.toLowerCase()] ?? null;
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
