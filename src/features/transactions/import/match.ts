import { isCardCaptureTx } from "@/features/captures/ids";
import type { RuleChanges, RuleEngine } from "@/features/rules/apply";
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

/** Lo que las reglas de la persona ponen a cada fila (por `index`). La categoría que ya trae el archivo no se pisa. */
export function labelRows(rows: readonly ImportRow[], label: RuleEngine, accountId: string | null): Map<number, RuleChanges> {
  const labels = new Map<number, RuleChanges>();
  for (const row of rows) {
    const { changes } = label({ ...row, accountId }, { category: row.categoryId !== null });
    if (Object.keys(changes).length > 0) labels.set(row.index, changes);
  }
  return labels;
}

export interface SuggestedRow extends ImportRow {
  /** Filas que comparten categoría al cambiarla. */
  group: string;
  /** La que pone una regla o, si no, la de los movimientos anteriores del mismo comercio. */
  suggestion: string | null;
  suggestedBy: "rule" | "history" | null;
  /** Etiquetas que ponen las reglas. */
  tagIds: string[];
}

/** Añade a cada fila su grupo, lo que ponen las reglas y la categoría que sugiere el historial. */
export function withSuggestions(
  rows: readonly ImportRow[],
  suggest: (key: string, kind: TransactionKind) => string | null,
  labels: ReadonlyMap<number, RuleChanges> = new Map(),
): SuggestedRow[] {
  return rows.map((row) => {
    const { categoryId: byRule = null, merchant = row.merchant, tagIds = [] } = labels.get(row.index) ?? {};
    const key = merchantKey(merchant);
    // Con el nombre limpio de una regla, el historial puede tener cualquiera de los dos.
    const byHistory = byRule ? null : (suggest(key, row.kind) ?? (merchant === row.merchant ? null : suggest(merchantKey(row.merchant), row.kind)));
    // Mismo comercio y mismo tipo comparten categoría; sin comercio, cada fila va por su cuenta. El tipo va
    // siempre en la clave: al cambiarlo, la categoría elegida antes ya no sirve.
    return {
      ...row,
      merchant,
      tagIds,
      group: key ? `${row.kind}:${key}` : `#${row.kind}:${row.index}`,
      suggestion: byRule ?? byHistory,
      suggestedBy: byRule ? "rule" : byHistory ? "history" : null,
    };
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
  /** Lo apuntó la aplicación en la fecha prevista (un recurrente), que puede no ser la del banco. */
  expected?: true;
  /** Salió de un pago con el móvil: es seguro que se pagó, pero el banco lo carga después y con otro nombre. */
  phone?: true;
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
      ...(tx.id.startsWith("rec-") ? { expected: true as const } : {}),
      ...(isCardCaptureTx(tx.id) ? { phone: true as const } : {}),
    })),
    ...transfers.flatMap((t) => [
      ...(t.fromAccountId ? [{ date: t.date, cents: -t.amountCents, currency: t.currency, key: "", accountId: t.fromAccountId }] : []),
      ...(t.toAccountId ? [{ date: t.date, cents: t.receivedCents, currency: t.receivedCurrency, key: "", accountId: t.toAccountId }] : []),
    ]),
  ];
}

/** Lo que se mira de una fila para compararla. */
export type ComparedRow = Pick<ImportRow, "index" | "date" | "kind" | "amountCents" | "currency" | "merchant" | "repeated">;

/** El banco puede fechar una compra uno o dos días después de hacerla. */
const NEARBY_DAYS = 2;
/** Lo que puede tardar en cargar un pago con el móvil, con un fin de semana o un festivo por medio. */
const CHARGE_DAYS = 5;
const dayNumber = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / 86_400_000;

/**
 * Filas que parecen ya apuntadas, con la fecha del apunte al que se parecen. Coinciden el importe y
 * el día; o el importe, una fecha cercana y el comercio (si es un recurrente, con cualquier nombre: «Alquiler»
 * en Velora es «TRANSFERENCIA A…» en el banco). Un pago con el móvil se reconoce, con cualquier nombre, hasta
 * `CHARGE_DAYS` después. Cada apunte solo explica una fila: si hay dos billetes de metro iguales en el archivo
 * y uno apuntado, el segundo no es un repetido. Lo que está en otra cuenta no cuenta. `labels`: con el nombre que pone una regla se guardó la otra vez.
 */
export function findRepeated(
  rows: readonly ComparedRow[],
  existing: readonly ExistingEntry[],
  accountId: string | null,
  labels: ReadonlyMap<number, RuleChanges> = new Map(),
): Map<number, string> {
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

  const claim = (matches: (entry: ExistingEntry, row: ComparedRow, isSame: boolean) => boolean) => {
    for (const row of rows) {
      if (repeated.has(row.index)) continue;
      const candidates = byAmount.get(`${row.kind === "income" ? row.amountCents : -row.amountCents}${row.currency}`);
      if (!candidates?.length) continue;
      const keys = [row.merchant, labels.get(row.index)?.merchant].map(merchantKey);
      const at = candidates.findIndex((entry) => matches(entry, row, keys.some((key) => sameMerchant(entry.key, key))));
      if (at !== -1) repeated.set(row.index, candidates.splice(at, 1)[0].date);
    }
  };
  // De la coincidencia más clara a la menos: así una fila no se queda con el apunte de otra.
  claim((entry, row, isSame) => isSame && entry.date === row.date);
  claim((entry, row) => entry.date === row.date);
  const daysLater = (entry: ExistingEntry, row: ComparedRow) => dayNumber(row.date) - dayNumber(entry.date);
  const isNearby = (entry: ExistingEntry, row: ComparedRow) => Math.abs(daysLater(entry, row)) <= NEARBY_DAYS;
  const isCharge = (entry: ExistingEntry, row: ComparedRow) => entry.phone === true && daysLater(entry, row) >= 0 && daysLater(entry, row) <= CHARGE_DAYS;
  claim((entry, row, isSame) => isSame && (isNearby(entry, row) || isCharge(entry, row)));
  claim((entry, row) => (entry.expected === true && isNearby(entry, row)) || isCharge(entry, row));
  return repeated;
}
