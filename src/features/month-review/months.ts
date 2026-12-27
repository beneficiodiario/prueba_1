import type { Transaction } from "@/lib/db/schema";
import { endOfMonth, monthKey, type ISODate } from "@/lib/dates";
import { isMonthKey, shiftMonth } from "@/features/transactions/period";

/** Qué mes se repasa y con cuáles se puede comparar. Módulo puro. */

export interface ReviewMonth {
  /** "YYYY-MM". */
  month: string;
  from: ISODate;
  to: ISODate;
  /** Es el mes en curso: aún no ha terminado. */
  open: boolean;
  /** Primer y último mes que se pueden elegir. */
  min: string;
  max: string;
}

/** Mes con el que se abre el cierre: el último que ya ha terminado. */
export const lastFinishedMonth = (today: ISODate): string => shiftMonth(monthKey(today), -1);

/** El mes pedido o, si falta, no vale o queda fuera de lo que hay apuntado, el último terminado. */
export function reviewMonth(requested: string | null | undefined, firstDate: ISODate | null, today: ISODate): ReviewMonth {
  const last = lastFinishedMonth(today);
  const max = monthKey(today);
  const first = firstDate ? monthKey(firstDate) : last;
  const min = first < last ? first : last;
  const month = isMonthKey(requested) && requested >= min && requested <= max ? requested : last;
  return { month, from: `${month}-01`, to: endOfMonth(`${month}-01`), open: month === max, min, max };
}

/** Si lo primero apuntado es de después de este día, ese mes está a medias. */
const FIRST_MONTH_MAX_DAY = 7;
/** Meses anteriores que entran en la media, como mucho. */
export const AVERAGE_MONTHS = 12;

export const firstDateOf = (transactions: readonly Pick<Transaction, "date">[]): ISODate | null =>
  transactions.reduce<ISODate | null>((first, { date }) => (first === null || date < first ? date : first), null);

export type Comparison =
  /** Se compara con el mes anterior. */
  | { kind: "ready"; month: string }
  /** El mes no ha terminado: compararlo con uno entero engañaría. */
  | { kind: "open" }
  /** No hay nada apuntado antes. */
  | { kind: "first" }
  /** El mes anterior es el primero y empieza a medias (`from`: el primer día apuntado). */
  | { kind: "partial"; month: string; from: ISODate }
  /** Hay meses anteriores, pero no el de justo antes. */
  | { kind: "gap"; month: string };

export interface MonthsToCompare {
  previous: Comparison;
  /** Meses completos con movimientos que entran en la media, del más antiguo al más reciente. */
  average: string[];
}

export function monthsToCompare(transactions: readonly Pick<Transaction, "date">[], { month, open }: Pick<ReviewMonth, "month" | "open">): MonthsToCompare {
  const firstDate = firstDateOf(transactions);
  const oldest = shiftMonth(month, -AVERAGE_MONTHS);
  // Quien empieza el día 20, o importa un extracto de 90 días, tiene un primer mes que no dice cuánto gasta en un mes.
  const partial = firstDate && Number(firstDate.slice(8)) > FIRST_MONTH_MAX_DAY ? monthKey(firstDate) : null;
  const before = [...new Set(transactions.map((tx) => monthKey(tx.date)))].filter((m) => m < month).sort();
  const average = before.filter((m) => m >= oldest && m !== partial);
  const last = shiftMonth(month, -1);

  if (open) return { previous: { kind: "open" }, average: [] };
  if (!firstDate || before.length === 0) return { previous: { kind: "first" }, average };
  if (last === partial) return { previous: { kind: "partial", month: last, from: firstDate }, average };
  return { previous: before.includes(last) ? { kind: "ready", month: last } : { kind: "gap", month: last }, average };
}

/** Por encima de esto (el cuádruple), un porcentaje no aclara nada: se enseña solo el importe. */
const MAX_RATIO = 3;

/** Cuánto cambia, en tanto por uno. null si no hay base de la que partir o si el porcentaje sería disparatado. */
export function changeRatio(now: number, before: number): number | null {
  if (before <= 0) return null;
  const ratio = (now - before) / before;
  return Math.abs(ratio) <= MAX_RATIO ? ratio : null;
}

// ───────────────────────── Desde otras pantallas ─────────────────────────

/** Días del mes en los que el inicio invita a repasar el anterior. */
const INVITE_DAYS = 7;

/** Mes que se invita a repasar desde el inicio, si acaba de terminar y hubo movimientos. */
export function monthToInvite(series: readonly { month: string; incomeCents: number; expenseCents: number }[], today: ISODate): string | null {
  if (Number(today.slice(8)) > INVITE_DAYS) return null;
  const month = lastFinishedMonth(today);
  return series.some((p) => p.month === month && (p.incomeCents > 0 || p.expenseCents > 0)) ? month : null;
}

/** Mes cuyo cierre se enlaza desde Movimientos: el que se está viendo o, si no ha terminado, el último que sí. null si no hay nada que repasar. */
export function monthToReview(transactions: readonly Pick<Transaction, "date">[], viewed: string, today: ISODate): string | null {
  const last = lastFinishedMonth(today);
  const month = viewed < last ? viewed : last;
  return transactions.some((tx) => monthKey(tx.date) === month) ? month : null;
}
