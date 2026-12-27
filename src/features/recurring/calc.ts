import type { RecurringEntry, RecurringExpense, RecurringKind, TransactionKind } from "@/lib/db/schema";
import { addDays, endOfMonth, startOfMonth, type ISODate } from "@/lib/dates";
import type { Lang } from "@/lib/i18n";
import { datesFrom, frequencyOf, isMonthly, maxDate, nextMonth, periodsPerYear, sameFrequency, type Schedule } from "./schedule";

/**
 * Cálculos puros de los recurrentes (sin servidor: se usan en página y tests).
 *
 * Cada vez se reconoce por su fecha prevista. Está sin decidir hasta que se apunta o se salta, y eso
 * queda en `log`; lo previsto antes de `since` se da por resuelto.
 */

export { chargeDateIn } from "./schedule";

export const RECURRING_KINDS: { id: RecurringKind; flow: TransactionKind; label: Record<Lang, string>; categoryId: string; hasBalance: boolean }[] = [
  { id: "mortgage", flow: "expense", label: { es: "Hipoteca", en: "Mortgage" }, categoryId: "vivienda", hasBalance: true },
  { id: "loan", flow: "expense", label: { es: "Préstamo", en: "Loan" }, categoryId: "otros-gastos", hasBalance: true },
  { id: "insurance", flow: "expense", label: { es: "Seguro", en: "Insurance" }, categoryId: "seguros", hasBalance: false },
  { id: "rent", flow: "expense", label: { es: "Alquiler", en: "Rent" }, categoryId: "vivienda", hasBalance: false },
  { id: "subscription", flow: "expense", label: { es: "Suscripción", en: "Subscription" }, categoryId: "suscripciones", hasBalance: false },
  { id: "utility", flow: "expense", label: { es: "Suministro", en: "Utility bill" }, categoryId: "suministros", hasBalance: false },
  { id: "other", flow: "expense", label: { es: "Otro", en: "Other" }, categoryId: "otros-gastos", hasBalance: false },
  { id: "salary", flow: "income", label: { es: "Nómina", en: "Salary" }, categoryId: "nomina", hasBalance: false },
  { id: "rental-income", flow: "income", label: { es: "Alquiler cobrado", en: "Rental income" }, categoryId: "alquileres", hasBalance: false },
  { id: "pension", flow: "income", label: { es: "Pensión o prestación", en: "Pension or benefit" }, categoryId: "otros-ingresos", hasBalance: false },
  { id: "other-income", flow: "income", label: { es: "Otro ingreso", en: "Other income" }, categoryId: "otros-ingresos", hasBalance: false },
];

export function recurringKind(id: RecurringKind) {
  return RECURRING_KINDS.find((k) => k.id === id) ?? RECURRING_KINDS[6];
}

type Row = Schedule &
  Pick<RecurringExpense, "monthlyCents" | "pendingCents" | "annualRate" | "lastPaidMonth"> &
  Partial<Pick<RecurringExpense, "kind" | "amountCents" | "mode" | "autoFrom" | "pausedOn" | "log">>;

export const isIncome = (row: Partial<Pick<RecurringExpense, "kind">>): boolean => row.kind !== undefined && recurringKind(row.kind).flow === "income";

/** Id del movimiento de cada vez. Siempre el mismo: apuntarla dos veces no puede crear dos. */
export const occurrenceTxId = (recurringId: string, date: ISODate): string => `rec-${recurringId}-${date}`;

// ───────────────────────── Importes ─────────────────────────

/** Importe de cada vez. */
export function chargeAmount(row: Pick<Row, "monthlyCents" | "amountCents" | "frequency">): number {
  return isMonthly(frequencyOf(row)) ? row.monthlyCents : (row.amountCents ?? row.monthlyCents);
}

/** Lo que un importe que se repite así supone al mes. */
export const monthlyEquivalent = (amountCents: number, frequency: RecurringExpense["frequency"]): number =>
  Math.round((amountCents * periodsPerYear(frequencyOf({ frequency }))) / 12);

/** Número de cuotas fijas para amortizar `pending` con interés nominal anual `rate`. Infinity si la cuota no cubre ni los intereses. */
export function paymentsToAmortize(pendingCents: number, paymentCents: number, rate: number, perYear = 12): number {
  if (pendingCents <= 0) return 0;
  const i = rate / perYear;
  if (i <= 0) return Math.ceil(pendingCents / paymentCents);
  if (paymentCents <= pendingCents * i) return Number.POSITIVE_INFINITY;
  return Math.ceil(-Math.log(1 - (i * pendingCents) / paymentCents) / Math.log(1 + i));
}

/** Reparto de una cuota entre intereses y capital, y saldo que queda tras pagarla. */
export function splitPayment(pendingCents: number, paymentCents: number, rate: number | null, perYear = 12) {
  const interestCents = Math.max(0, Math.round(pendingCents * ((rate ?? 0) / perYear)));
  const principalCents = Math.min(pendingCents, Math.max(0, paymentCents - interestCents));
  return { interestCents, principalCents, pendingAfterCents: pendingCents - principalCents };
}

/** Reparto de una cuota de este recurrente, o null si no es una deuda. */
export function splitCharge(row: Row, amountCents: number) {
  return row.pendingCents === null ? null : splitPayment(row.pendingCents, amountCents, row.annualRate, periodsPerYear(frequencyOf(row)));
}

/** Lo que toca pagar la próxima vez: la cuota o, en la última de una deuda, solo lo que falta. */
export function dueAmount(row: Row): number {
  const amount = chargeAmount(row);
  const split = splitCharge(row, amount);
  return split && row.pendingCents !== null ? Math.min(amount, row.pendingCents + split.interestCents) : amount;
}

// ───────────────────────── Qué falta por decidir ─────────────────────────

/** Atrasos que se llegan a apuntar o a pedir: lo más antiguo ya no se recupera. */
export const MAX_OVERDUE_DAYS = 92;

const isPaidOff = (row: Row): boolean => row.pendingCents !== null && row.pendingCents <= 0;

/** Primer día que cuenta: lo previsto antes está resuelto o es demasiado antiguo. */
function openFrom(row: Row, today: ISODate): ISODate {
  const since = row.since ?? startOfMonth(today);
  return maxDate(addDays(today, -MAX_OVERDUE_DAYS), since, ...(row.lastPaidMonth ? [`${nextMonth(row.lastPaidMonth)}-01`] : []));
}

/**
 * Fechas sin decidir, en orden: las atrasadas y todas las que vienen. En pausa o con la deuda pagada,
 * solo quedan las deshechas, que siguen pendientes pase lo que pase.
 */
export function* openDates(row: Row, today: ISODate): Generator<ISODate> {
  const log = row.log ?? [];
  const reopened = log.filter((e) => e.status === "reopened").map((e) => e.date);
  if (!row.pausedOn && !isPaidOff(row)) {
    const decided = new Set(log.map((e) => e.date));
    for (const date of datesFrom(row, openFrom(row, today))) {
      while (reopened.length > 0 && reopened[0] < date) yield reopened.shift()!;
      if (!decided.has(date)) yield date;
    }
  }
  yield* reopened;
}

export interface Charge {
  date: ISODate;
  amountCents: number;
}

/** Veces sin decidir hasta `to`. En una deuda, el capital baja cuota a cuota y se para al pagarla. */
export function upcomingCharges(row: Row, today: ISODate, to: ISODate): Charge[] {
  const out: Charge[] = [];
  let state = row;
  for (const date of openDates(row, today)) {
    if (date > to || isPaidOff(state)) break;
    const amountCents = dueAmount(state);
    out.push({ date, amountCents });
    const split = splitCharge(state, amountCents);
    if (split) state = { ...state, pendingCents: split.pendingAfterCents };
  }
  return out;
}

/** ¿Se apunta sola la vez de ese día? */
export function isAutomatic(row: Row, date: ISODate): boolean {
  if (row.mode !== "auto" || !row.autoFrom || date < row.autoFrom) return false;
  return !row.log?.some((e) => e.date === date && e.status === "reopened");
}

/** Veces que ya tocaban y siguen sin decidir. */
export const overdueCharges = (row: Row, today: ISODate): Charge[] => upcomingCharges(row, today, today);

/** ¿Ha terminado? (pagó la deuda, o pasó su último cargo y no queda nada por decidir). */
export function isFinished(row: Row, today: ISODate): boolean {
  if (nextCharge(row, today) !== null) return false;
  return isPaidOff(row) || (row.endDate !== null && row.endDate < today);
}

/** Próxima vez sin decidir, que puede ser una atrasada. null si no queda ninguna. */
export function nextCharge(row: Row, today: ISODate): ISODate | null {
  for (const date of openDates(row, today)) return date;
  return null;
}

/** ¿Es una fecha suya y sigue sin decidir? */
export function isOpen(row: Row, date: ISODate, today: ISODate): boolean {
  for (const open of openDates(row, today)) if (open >= date) return open === date;
  return false;
}

/** ¿Toca ese día? Visto desde ese mismo día. */
export const isChargedOn = (row: Row, date: ISODate): boolean => isOpen(row, date, date);

/** Cuotas que quedan (incluida la próxima). null = sin fecha de fin ni saldo que lo acote. */
export function remainingPayments(row: Row, today: ISODate): number | null {
  if (!nextCharge(row, today)) return 0;
  if (row.endDate) return [...openDates(row, today)].length;
  const amount = chargeAmount(row);
  if (row.pendingCents !== null && amount > 0) {
    // Sin fecha de fin pero con saldo: cuotas hasta amortizarlo (con interés si se conoce).
    return paymentsToAmortize(row.pendingCents, amount, row.annualRate ?? 0, periodsPerYear(frequencyOf(row)));
  }
  return null;
}

/** Cuotas que tiene de principio a fin. null si no tiene fin. */
export const totalPayments = (row: Row): number | null => (row.endDate ? [...datesFrom(row, startOfMonth(row.startDate))].length : null);

/** Lo que queda por pagar en total: el saldo si se conoce; si no, cuotas × importe. null = indefinido. */
export function remainingTotal(row: Row, today: ISODate): number | null {
  if (row.pendingCents !== null) return Math.max(0, row.pendingCents);
  const n = remainingPayments(row, today);
  return n === null || !Number.isFinite(n) ? null : n * chargeAmount(row);
}

/** Resumen para la cabecera. `monthlyCents` y `yearlyCents` son solo gastos: lo que entra va aparte. */
export function summarize(rows: Row[], today: ISODate) {
  const unfinished = rows.filter((r) => !isFinished(r, today));
  const active = unfinished.filter((r) => !r.pausedOn);
  const expenses = active.filter((r) => !isIncome(r));
  const monthly = (list: Row[]) => list.reduce((sum, r) => sum + r.monthlyCents, 0);
  const monthEnd = endOfMonth(today);
  const due = expenses.flatMap((r) => upcomingCharges(r, today, monthEnd));
  return {
    activeCount: active.length,
    monthlyCents: monthly(expenses),
    yearlyCents: expenses.reduce((sum, r) => sum + Math.round(chargeAmount(r) * periodsPerYear(frequencyOf(r))), 0),
    incomeMonthlyCents: monthly(active.filter(isIncome)),
    debtCents: unfinished.reduce((sum, r) => sum + (r.pendingCents ?? 0), 0),
    pendingThisMonthCents: due.reduce((sum, c) => sum + c.amountCents, 0),
    pendingThisMonthCount: due.length,
  };
}

// ───────────────────────── Registro ─────────────────────────

/** Veces antiguas que se conservan para verlas y deshacerlas. */
const MAX_LOG = 40;

/** Sustituye lo decidido en una fecha (con `null`, lo olvida) y recorta lo más antiguo. */
export function withEntry(log: RecurringEntry[] | undefined, date: ISODate, entry: RecurringEntry | null, today: ISODate): RecurringEntry[] {
  const next = [...(log ?? []).filter((e) => e.date !== date), ...(entry ? [entry] : [])].sort((a, b) => a.date.localeCompare(b.date));
  // Lo que aún puede tocar no se recorta nunca: sin su anotación, volvería a salir como pendiente.
  const recent = next.filter((e) => e.date >= addDays(today, -MAX_OVERDUE_DAYS) || e.status === "reopened");
  const old = next.filter((e) => !recent.includes(e));
  return [...old.slice(-MAX_LOG), ...recent].sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Desde qué día cuenta un recurrente tras cambiarle el calendario. Lo ya apuntado cubre su semana o su
 * mes: pasar el cargo del día 5 al 10 no puede pedir otra vez el de este mes.
 */
export function sinceAfterReschedule(before: Row, after: Row, today: ISODate): ISODate {
  const since = before.since ?? startOfMonth(today);
  const sameRhythm = sameFrequency(frequencyOf(before), frequencyOf(after));
  if (sameRhythm && before.chargeDay === after.chargeDay && before.startDate === after.startDate) return since;
  const last = (before.log ?? []).filter((e) => e.status === "posted" || (e.status === "skipped" && e.date <= today)).at(-1)?.date;
  const frequency = frequencyOf(after);
  const covered = last ? (frequency.unit === "month" ? `${nextMonth(last.slice(0, 7))}-01` : addDays(last, 1)) : since;
  return maxDate(since, covered, ...(sameRhythm ? [] : [today]));
}
