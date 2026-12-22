import type { RecurringExpense, RecurringKind } from "@/lib/db/schema";
import { endOfMonth, monthKey, type ISODate } from "@/lib/dates";
import type { Lang } from "@/lib/i18n";

/** Cálculos puros de los gastos recurrentes (sin servidor: se usan en página y tests). */

export const RECURRING_KINDS: { id: RecurringKind; label: Record<Lang, string>; categoryId: string; hasBalance: boolean }[] = [
  { id: "mortgage", label: { es: "Hipoteca", en: "Mortgage" }, categoryId: "vivienda", hasBalance: true },
  { id: "loan", label: { es: "Préstamo", en: "Loan" }, categoryId: "otros-gastos", hasBalance: true },
  { id: "insurance", label: { es: "Seguro", en: "Insurance" }, categoryId: "seguros", hasBalance: false },
  { id: "rent", label: { es: "Alquiler", en: "Rent" }, categoryId: "vivienda", hasBalance: false },
  { id: "subscription", label: { es: "Suscripción", en: "Subscription" }, categoryId: "suscripciones", hasBalance: false },
  { id: "utility", label: { es: "Suministro", en: "Utility bill" }, categoryId: "suministros", hasBalance: false },
  { id: "other", label: { es: "Otro", en: "Other" }, categoryId: "otros-gastos", hasBalance: false },
];

export function recurringKind(id: RecurringKind) {
  return RECURRING_KINDS.find((k) => k.id === id) ?? RECURRING_KINDS[RECURRING_KINDS.length - 1];
}

/** Fecha del cargo de un mes ("YYYY-MM"), ajustando el día a la longitud del mes. */
export function chargeDateIn(month: string, chargeDay: number): ISODate {
  const last = Number(endOfMonth(`${month}-01`).slice(8));
  return `${month}-${String(Math.min(chargeDay, last)).padStart(2, "0")}`;
}

function nextMonth(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
}

/** Meses entre dos "YYYY-MM", ambos incluidos (0 si `to` es anterior). */
export function monthsInclusive(from: string, to: string): number {
  const [fy, fm] = from.split("-").map(Number);
  const [ty, tm] = to.split("-").map(Number);
  return Math.max(0, (ty - fy) * 12 + (tm - fm) + 1);
}

type Row = Pick<
  RecurringExpense,
  "monthlyCents" | "chargeDay" | "startDate" | "endDate" | "pendingCents" | "annualRate" | "lastPaidMonth"
>;

/** ¿Ha terminado? (su último cargo ya pasó). */
export function isFinished(row: Row, today: ISODate): boolean {
  if (row.pendingCents !== null && row.pendingCents <= 0) return true;
  return row.endDate !== null && row.endDate < today;
}

/**
 * Próximo cargo pendiente de apuntar: el de este mes si aún no se ha marcado, si no el del mes siguiente.
 * null si ya terminó.
 */
export function nextCharge(row: Row, today: ISODate): ISODate | null {
  if (isFinished(row, today)) return null;
  let month = monthKey(today) < monthKey(row.startDate) ? monthKey(row.startDate) : monthKey(today);
  if (row.lastPaidMonth && row.lastPaidMonth >= month) month = nextMonth(row.lastPaidMonth);
  const date = chargeDateIn(month, row.chargeDay);
  if (row.endDate && date > row.endDate) return null;
  return date;
}

/** ¿Se carga ese día? No si ya terminó o si el cargo de ese mes ya se ha apuntado. */
export function isChargedOn(row: Row, date: ISODate): boolean {
  const month = monthKey(date);
  if (isFinished(row, date) || month < monthKey(row.startDate)) return false;
  if (row.lastPaidMonth && row.lastPaidMonth >= month) return false;
  return chargeDateIn(month, row.chargeDay) === date;
}

/** Cuotas que quedan (incluida la próxima). null = sin fecha de fin ni saldo que lo acote. */
export function remainingPayments(row: Row, today: ISODate): number | null {
  const next = nextCharge(row, today);
  if (!next) return 0;
  if (row.endDate) return monthsInclusive(monthKey(next), monthKey(row.endDate));
  if (row.pendingCents !== null && row.monthlyCents > 0) {
    // Sin fecha de fin pero con saldo: cuotas hasta amortizarlo (con interés si se conoce).
    return paymentsToAmortize(row.pendingCents, row.monthlyCents, row.annualRate ?? 0);
  }
  return null;
}

/** Número de cuotas fijas para amortizar `pending` con interés nominal anual `rate`. Infinity si la cuota no cubre ni los intereses. */
export function paymentsToAmortize(pendingCents: number, monthlyCents: number, rate: number): number {
  if (pendingCents <= 0) return 0;
  const i = rate / 12;
  if (i <= 0) return Math.ceil(pendingCents / monthlyCents);
  if (monthlyCents <= pendingCents * i) return Number.POSITIVE_INFINITY;
  return Math.ceil(-Math.log(1 - (i * pendingCents) / monthlyCents) / Math.log(1 + i));
}

/** Reparto de una cuota entre intereses y capital, y saldo que queda tras pagarla. */
export function splitPayment(pendingCents: number, monthlyCents: number, rate: number | null) {
  const interestCents = Math.max(0, Math.round(pendingCents * ((rate ?? 0) / 12)));
  const principalCents = Math.min(pendingCents, Math.max(0, monthlyCents - interestCents));
  return { interestCents, principalCents, pendingAfterCents: pendingCents - principalCents };
}

/** Lo que queda por pagar en total: el saldo si se conoce; si no, cuotas × importe. null = indefinido. */
export function remainingTotal(row: Row, today: ISODate): number | null {
  if (row.pendingCents !== null) return Math.max(0, row.pendingCents);
  const n = remainingPayments(row, today);
  return n === null || !Number.isFinite(n) ? null : n * row.monthlyCents;
}

/** Resumen para la cabecera: carga mensual y anual de lo que sigue activo. */
export function summarize(rows: Row[], today: ISODate) {
  const active = rows.filter((r) => !isFinished(r, today));
  const monthlyCents = active.reduce((sum, r) => sum + r.monthlyCents, 0);
  const debtCents = active.reduce((sum, r) => sum + (r.pendingCents ?? 0), 0);
  const thisMonth = monthKey(today);
  const dueThisMonth = active.filter((r) => {
    const next = nextCharge(r, today);
    return next !== null && monthKey(next) === thisMonth;
  });
  return {
    activeCount: active.length,
    monthlyCents,
    yearlyCents: monthlyCents * 12,
    debtCents,
    pendingThisMonthCents: dueThisMonth.reduce((sum, r) => sum + r.monthlyCents, 0),
    pendingThisMonthCount: dueThisMonth.length,
  };
}
