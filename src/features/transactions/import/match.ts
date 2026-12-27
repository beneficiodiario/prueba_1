import { FALLBACK_CATEGORY } from "@/lib/categories";
import type { MoneyTransfer, Transaction, TransactionKind } from "@/lib/db/schema";
import { foldText } from "@/lib/fold";
import type { ImportRow } from "./rows";

/** Compara las filas de un archivo con lo ya apuntado: categoría del mismo comercio y posibles repetidos. Módulo puro. */

/** Palabras con las que el banco envuelve el comercio ("COMPRA TARJ. … EN MERCADONA, VALENCIA"). */
const NOISE = new Set(
  ("a al con de del el en la las los para por y compra compras pago pagos tarjeta tarj movil contactless recibo adeudo " +
    "domiciliacion transferencia transf bizum traspaso operacion comercio internet online www com es sl sa slu payment card purchase to from the")
    .split(" "),
);

/**
 * Lo que identifica a un comercio: sin tildes, números de tarjeta, fechas ni palabras del banco.
 * "COMPRA TARJ. 5402XXXXXXXX1234 MERCADONA VALENCIA" → "mercadona valencia".
 */
export function merchantKey(text: string | null | undefined): string {
  if (!text) return "";
  const words = foldText(text)
    .split(/[^\p{L}\p{N}]+/u)
    // Se conservan nombres cortos con cifras, como "o2" o "h3".
    .filter((word) => word && !/^x+$/.test(word) && (!/\d/.test(word) || (word.length <= 3 && /\p{L}/u.test(word))));
  const names = words.filter((word) => !NOISE.has(word));
  return (names.length > 0 ? names : words).join(" ");
}

/** ¿Hablan del mismo comercio? Iguales, o uno contiene al otro como palabras enteras. */
function sameMerchant(a: string, b: string): boolean {
  if (!a || !b) return false;
  if (a === b) return true;
  const [short, long] = a.length < b.length ? [a, b] : [b, a];
  return short.length >= 4 && ` ${long} `.includes(` ${short} `);
}

// ───────────────────────── Categoría sugerida ─────────────────────────

export interface MerchantCategory {
  key: string;
  kind: TransactionKind;
  categoryId: string;
}

/** La categoría que más se ha usado con cada comercio (a igualdad, la más reciente). */
export function categoryHistory(transactions: readonly Pick<Transaction, "merchant" | "kind" | "categoryId" | "date">[]): MerchantCategory[] {
  const uses = new Map<string, Map<string, { count: number; last: string }>>();
  for (const { merchant, kind, categoryId, date } of transactions) {
    const key = merchantKey(merchant);
    // "Otros" no dice nada del comercio: es donde cae lo que nadie ha clasificado.
    if (!key || categoryId === FALLBACK_CATEGORY[kind]) continue;
    const id = `${kind}:${key}`;
    const byCategory = uses.get(id) ?? new Map<string, { count: number; last: string }>();
    const use = byCategory.get(categoryId) ?? { count: 0, last: "" };
    byCategory.set(categoryId, { count: use.count + 1, last: date > use.last ? date : use.last });
    uses.set(id, byCategory);
  }
  return [...uses].map(([id, byCategory]) => {
    const cut = id.indexOf(":");
    const [categoryId] = [...byCategory].sort(([, a], [, b]) => b.count - a.count || b.last.localeCompare(a.last))[0];
    return { kind: id.slice(0, cut) as TransactionKind, key: id.slice(cut + 1), categoryId };
  });
}

/** Devuelve la categoría de un comercio según el historial, o null. Recuerda lo ya buscado. */
export function categorySuggester(history: readonly MerchantCategory[]): (key: string, kind: TransactionKind) => string | null {
  const exact = new Map(history.map((h) => [`${h.kind}:${h.key}`, h.categoryId]));
  // Dos nombres del mismo comercio comparten alguna palabra: basta con mirar los que la tienen.
  const byWord = new Map<string, MerchantCategory[]>();
  for (const entry of history) {
    for (const word of new Set(entry.key.split(" "))) {
      const list = byWord.get(word);
      if (list) list.push(entry);
      else byWord.set(word, [entry]);
    }
  }
  const cache = new Map<string, string | null>();
  return (key, kind) => {
    if (!key) return null;
    const id = `${kind}:${key}`;
    let found = exact.get(id) ?? cache.get(id);
    if (found === undefined) {
      let best: MerchantCategory | null = null;
      for (const entry of key.split(" ").flatMap((word) => byWord.get(word) ?? [])) {
        // El nombre más largo es el más concreto: "amazon prime" antes que "amazon".
        if (entry.kind === kind && entry.key.length > (best?.key.length ?? 0) && sameMerchant(entry.key, key)) best = entry;
      }
      found = best?.categoryId ?? null;
      cache.set(id, found);
    }
    return found;
  };
}

export interface SuggestedRow extends ImportRow {
  /** Filas que comparten categoría al cambiarla. */
  group: string;
  /** Categoría de los movimientos anteriores del mismo comercio, o null. */
  suggestion: string | null;
}

/** Añade a cada fila su grupo y la categoría que sugiere el historial. */
export function withSuggestions(rows: readonly ImportRow[], suggest: (key: string, kind: TransactionKind) => string | null): SuggestedRow[] {
  return rows.map((row) => {
    const key = merchantKey(row.merchant);
    // Mismo comercio y mismo tipo comparten categoría; sin comercio, cada fila va por su cuenta. El tipo va
    // siempre en la clave: al cambiarlo, la categoría elegida antes ya no sirve.
    return { ...row, group: key ? `${row.kind}:${key}` : `#${row.kind}:${row.index}`, suggestion: suggest(key, row.kind) };
  });
}

// ───────────────────────── Posibles repetidos ─────────────────────────

/** Lo justo de un apunte ya guardado para compararlo con el archivo. */
export interface ExistingEntry {
  date: string;
  /** Con signo: negativo si salió dinero. */
  cents: number;
  currency: string;
  key: string;
  accountId: string | null;
}

/** Movimientos y traspasos ya apuntados (en el banco, un traspaso es un movimiento más de cada cuenta). */
export function existingEntries(transactions: readonly Transaction[], transfers: readonly MoneyTransfer[]): ExistingEntry[] {
  return [
    ...transactions.map((tx) => ({
      date: tx.date,
      cents: tx.kind === "income" ? tx.amountCents : -tx.amountCents,
      currency: tx.currency,
      key: merchantKey(tx.merchant),
      accountId: tx.accountId ?? null,
    })),
    ...transfers.flatMap((t) => [
      ...(t.fromAccountId ? [{ date: t.date, cents: -t.amountCents, currency: t.currency, key: "", accountId: t.fromAccountId }] : []),
      ...(t.toAccountId ? [{ date: t.date, cents: t.receivedCents, currency: t.receivedCurrency, key: "", accountId: t.toAccountId }] : []),
    ]),
  ];
}

/** El banco puede fechar una compra uno o dos días después de hacerla. */
const NEARBY_DAYS = 2;
const dayNumber = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / 86_400_000;

/**
 * Filas que parecen ya apuntadas, con la fecha del apunte al que se parecen. Coinciden el importe y
 * el día; o el importe, el comercio y una fecha cercana. Cada apunte solo explica una fila: si hay
 * dos billetes de metro iguales en el archivo y uno apuntado, el segundo no es un repetido. Lo que
 * está en otra cuenta no cuenta.
 */
export function findRepeated(rows: readonly ImportRow[], existing: readonly ExistingEntry[], accountId: string | null): Map<number, string> {
  const byAmount = new Map<string, ExistingEntry[]>();
  for (const entry of existing) {
    if (accountId && entry.accountId && entry.accountId !== accountId) continue;
    const id = `${entry.cents}${entry.currency}`;
    const list = byAmount.get(id);
    if (list) list.push(entry);
    else byAmount.set(id, [entry]);
  }
  const repeated = new Map<number, string>();
  for (const row of rows) if (row.repeated) repeated.set(row.index, row.date);

  const claim = (matches: (entry: ExistingEntry, row: ImportRow, key: string) => boolean) => {
    for (const row of rows) {
      if (repeated.has(row.index)) continue;
      const candidates = byAmount.get(`${row.kind === "income" ? row.amountCents : -row.amountCents}${row.currency}`);
      if (!candidates?.length) continue;
      const key = merchantKey(row.merchant);
      const at = candidates.findIndex((entry) => matches(entry, row, key));
      if (at !== -1) repeated.set(row.index, candidates.splice(at, 1)[0].date);
    }
  };
  // De la coincidencia más clara a la menos: así una fila no se queda con el apunte de otra.
  claim((entry, row, key) => entry.date === row.date && sameMerchant(entry.key, key));
  claim((entry, row) => entry.date === row.date);
  claim((entry, row, key) => Math.abs(dayNumber(entry.date) - dayNumber(row.date)) <= NEARBY_DAYS && sameMerchant(entry.key, key));
  return repeated;
}
