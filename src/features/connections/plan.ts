import { splitFactor, unitsTolerance } from "@/features/investments/calc";
import type { Asset, ConnectionHolding, ConnectionReview, ConnectionState, DividendPayment, InvestmentOp } from "@/lib/db/schema";
import { addDays, daysBetween, toISODate } from "@/lib/dates";
import { toCents } from "@/lib/money";
import type { SplitEvent } from "@/server/market/types";

/** Qué se apunta de lo leído, qué hay que preguntar antes y si lo apuntado cuadra con lo que dice el bróker. Puro. */

export interface Book {
  assets: Asset[];
  ops: InvestmentOp[];
  payments: DividendPayment[];
}

export type Rows = Pick<Book, "ops" | "payments">;
export type SplitsOf = (assetId: string) => readonly SplitEvent[];
/** ¿Se puede guardar esta serie de operaciones de un activo? Las reglas son las de Inversiones. */
export type IsValid = (assetId: string, rows: InvestmentOp[]) => boolean;

const OP_DAYS = 3;
const PAYMENT_DAYS = 5;
const OP_RATIO = 0.01;
const PAYMENT_RATIO = 0.02;
/** Lo que se pierde en redondeos y comisiones cobradas en la propia moneda. */
const HOLDING_RATIO = 0.005;
/** Lo que se separan las unidades de la misma operación contada por el mismo bróker de dos formas. */
const TWIN_RATIO = 0.0001;

const near = (a: number, b: number, ratio: number) => Math.abs(a - b) <= ratio * Math.max(Math.abs(a), Math.abs(b));

/** Unidades en acciones de hoy: las guardadas están en las del día en que se apuntaron. */
export const unitsToday = (op: InvestmentOp, splits: readonly SplitEvent[]): number =>
  op.units * splitFactor(splits, { date: op.date, recordedOn: toISODate(new Date(op.createdAt)) });

const signed = (op: InvestmentOp, splits: readonly SplitEvent[]) => (op.side === "buy" ? 1 : -1) * unitsToday(op, splits);

function sameMoney(a: InvestmentOp, b: InvestmentOp): boolean {
  if (a.currency === b.currency) return near(a.amountCents, b.amountCents, OP_RATIO);
  return a.baseCurrency !== null && a.baseCurrency === b.baseCurrency && a.baseAmountCents !== null && b.baseAmountCents !== null && near(a.baseAmountCents, b.baseAmountCents, OP_RATIO);
}

/** Empareja cada fila nueva con la más cercana en fecha de las que se le parecen. Cada una guardada vale para una sola. */
function pair<T extends { id: string; date: string }>(fresh: readonly T[], stored: readonly T[], alike: (a: T, b: T) => boolean): Map<string, string> {
  const free = new Set(stored);
  const pairs = new Map<string, string>();
  for (const row of fresh) {
    let best: T | null = null;
    for (const other of free) {
      if (alike(row, other) && (!best || Math.abs(daysBetween(row.date, other.date)) < Math.abs(daysBetween(row.date, best.date)))) best = other;
    }
    if (!best) continue;
    free.delete(best);
    pairs.set(row.id, best.id);
  }
  return pairs;
}

export interface PlanInput {
  fresh: Rows;
  /** Las que la persona ha dicho que no son repetidas. */
  confirmed?: ReadonlySet<string>;
  /** Ids que ya se han tratado, aunque la persona borrara después la fila. */
  seen?: ReadonlySet<string>;
  /** Filas de la persona que ya se sabe que son otras de estas. */
  taken?: ReadonlySet<string>;
  /** Filas guardadas que vienen del mismo bróker por otro camino: la conexión o un archivo, que no comparten ids. */
  isTwin?: (id: string) => boolean;
  book: Book;
  splitsOf: SplitsOf;
  isValid: IsValid;
}

export interface Plan extends Rows {
  /** Id de la fila nueva → la misma, ya guardada por el otro camino. No hace falta preguntar. */
  twins: Map<string, string>;
  /** Id de la fila nueva → la guardada a la que se parece. */
  duplicates: Rows & { matches: Map<string, string> };
  /** Ventas de más unidades de las que constan. */
  uncovered: InvestmentOp[];
}

const byTime = (a: InvestmentOp, b: InvestmentOp) => (a.date !== b.date ? (a.date < b.date ? -1 : 1) : a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1));

/** De las ventas de un activo, las que caben: una venta sin sus compras no se puede guardar. */
function covered(assetId: string, stored: InvestmentOp[], fresh: InvestmentOp[], isValid: IsValid): Set<string> {
  if (isValid(assetId, [...stored, ...fresh])) return new Set(fresh.map((o) => o.id));
  const rows = [...stored, ...fresh.filter((o) => o.side === "buy")];
  for (const sale of fresh.filter((o) => o.side === "sell").sort(byTime)) if (isValid(assetId, [...rows, sale])) rows.push(sale);
  return new Set(rows.map((o) => o.id));
}

export function planRows({ fresh, confirmed = new Set(), seen = new Set(), taken = new Set(), isTwin = () => false, book, splitsOf, isValid }: PlanInput): Plan {
  const stored = new Set([...book.ops, ...book.payments].map((r) => r.id));
  /** La misma operación puede venir en dos páginas: cada id entra una vez. */
  const isNew = ({ id }: { id: string }) => !stored.has(id) && !seen.has(id) && Boolean(stored.add(id));
  const read = { ops: fresh.ops.filter(isNew).sort(byTime), payments: fresh.payments.filter(isNew) };
  /** Lo que apuntó la persona o vino de otro sitio: lo ya leído de aquí no puede ser una repetida. */
  const other = (row: { id: string }) => !seen.has(row.id) && !taken.has(row.id);

  const units = new Map<string, number>([...book.ops, ...read.ops].map((o) => [o.id, unitsToday(o, splitsOf(o.assetId))]));
  const twin = (row: { id: string }) => other(row) && isTwin(row.id);
  const twins = new Map([
    ...pair(read.ops, book.ops.filter(twin), (a, b) => a.assetId === b.assetId && a.side === b.side && a.date === b.date && near(units.get(a.id)!, units.get(b.id)!, TWIN_RATIO)),
    ...pair(read.payments, book.payments.filter(twin), (a, b) => a.assetId === b.assetId && a.currency === b.currency && a.date === b.date && near(a.grossCents, b.grossCents, PAYMENT_RATIO)),
  ]);
  const matched = new Set(twins.values());
  const ops = read.ops.filter((o) => !twins.has(o.id));
  const payments = read.payments.filter((p) => !twins.has(p.id));
  const sameOps = pair(
    ops.filter((o) => !confirmed.has(o.id)),
    book.ops.filter((o) => other(o) && !matched.has(o.id)),
    (a, b) => a.assetId === b.assetId && a.side === b.side && Math.abs(daysBetween(a.date, b.date)) <= OP_DAYS && (near(units.get(a.id)!, units.get(b.id)!, OP_RATIO) || sameMoney(a, b)),
  );
  const samePayments = pair(
    payments.filter((p) => !confirmed.has(p.id)),
    book.payments.filter((p) => other(p) && !matched.has(p.id)),
    (a, b) => a.assetId === b.assetId && a.currency === b.currency && Math.abs(daysBetween(a.date, b.date)) <= PAYMENT_DAYS && near(a.grossCents, b.grossCents, PAYMENT_RATIO),
  );

  const accepted = ops.filter((o) => !sameOps.has(o.id));
  const fits = new Set<string>();
  for (const assetId of new Set(accepted.map((o) => o.assetId))) {
    const of = (rows: readonly InvestmentOp[]) => rows.filter((o) => o.assetId === assetId);
    for (const id of covered(assetId, of(book.ops), of(accepted), isValid)) fits.add(id);
  }
  return {
    twins,
    ops: accepted.filter((o) => fits.has(o.id)),
    payments: payments.filter((p) => !samePayments.has(p.id)),
    duplicates: { ops: ops.filter((o) => sameOps.has(o.id)), payments: payments.filter((p) => samePayments.has(p.id)), matches: new Map([...sameOps, ...samePayments]) },
    uncovered: accepted.filter((o) => !fits.has(o.id)),
  };
}

export interface ReconcileInput {
  holdings: readonly ConnectionHolding[];
  /** Todas las operaciones guardadas, con las recién apuntadas. */
  ops: readonly InvestmentOp[];
  uncovered: readonly InvestmentOp[];
  /** Filas que son de esta conexión, o las de la persona que equivalen a una suya. */
  own: ReadonlySet<string>;
  accepted: Record<string, number>;
  isCrypto: (assetId: string) => boolean;
  splitsOf: SplitsOf;
  today: string;
}

/**
 * Compara lo que dice el bróker con lo apuntado. Si faltan unidades (se compraron antes del historial o llegaron de otro
 * sitio), propone apuntarlas. Si sobran, puede que la persona las tenga además en otro lugar o que las apuntara a mano de
 * otra forma: se pregunta. Las criptomonedas se sacan a una wallet propia y siguen siendo suyas: que falten allí es normal.
 */
export function reconcile({ holdings, ops, uncovered, own, accepted, isCrypto, splitsOf, today }: ReconcileInput): ConnectionReview[] {
  const mine = [...ops.filter((o) => own.has(o.id)), ...uncovered];
  const held = new Map(holdings.map((h) => [h.assetId, h]));
  const reviews: ConnectionReview[] = [];
  for (const assetId of new Set([...held.keys(), ...mine.map((o) => o.assetId)])) {
    const splits = splitsOf(assetId);
    const sum = (rows: readonly InvestmentOp[]) => rows.reduce((total, o) => (o.assetId === assetId ? total + signed(o, splits) : total), 0);
    const holding = held.get(assetId);
    const there = holding?.units ?? 0;
    const here = sum(ops) + sum(uncovered);
    const byHand = here - sum(mine);
    const difference = there - here;
    const margin = Math.max(unitsTolerance(Math.max(there, Math.abs(here))), HOLDING_RATIO * Math.max(there, Math.abs(here)));
    const known = accepted[assetId] ?? 0;
    if (difference > margin && difference > Math.max(known, 0) + (known > 0 ? margin : 0)) {
      const first = mine.filter((o) => o.assetId === assetId).reduce((min, o) => (o.date < min ? o.date : min), today);
      const cost = holding?.cost ? { amountCents: toCents(holding.cost * difference, holding.currency), currency: holding.currency } : null;
      reviews.push({ id: `missing:${assetId}`, type: "missing", assetId, units: difference, date: first < today ? addDays(first, -1) : today, cost });
    } else if (-difference > margin) {
      const usual = isCrypto(assetId) && (byHand <= margin || known < 0);
      if (!usual && !(known < 0 && -difference <= -known + margin)) reviews.push({ id: `surplus:${assetId}`, type: "surplus", assetId, units: -difference });
    }
  }
  return reviews;
}

/** Las filas que esperan una decisión: se vuelven a repasar enteras cada vez, porque lo apuntado puede haber cambiado. */
export function pendingRows(reviews: readonly ConnectionReview[]): Rows {
  return {
    ops: reviews.flatMap((r) => (r.type === "duplicate" || r.type === "uncovered" ? [r.op] : [])),
    payments: reviews.flatMap((r) => (r.type === "duplicatePayment" ? [r.payment] : [])),
  };
}

export function rowReviews(plan: Pick<Plan, "duplicates" | "uncovered">): ConnectionReview[] {
  const { duplicates, uncovered } = plan;
  const matchOf = (id: string) => duplicates.matches.get(id) ?? "";
  return [
    ...duplicates.ops.map((op): ConnectionReview => ({ id: op.id, type: "duplicate", op, matchId: matchOf(op.id) })),
    ...duplicates.payments.map((payment): ConnectionReview => ({ id: payment.id, type: "duplicatePayment", payment, matchId: matchOf(payment.id) })),
    ...uncovered.map((op): ConnectionReview => ({ id: op.id, type: "uncovered", op })),
  ];
}

export const emptyState = (id: string): ConnectionState => ({ id, seen: [], matched: {}, links: {}, drafts: [], holdings: null, accepted: {}, reviews: [], staged: null });
