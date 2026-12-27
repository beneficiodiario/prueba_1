import type { HistoryPoint } from "@/features/dashboard/net-worth";
import { chargeDateIn, isFinished, nextCharge, paymentsToAmortize, splitPayment } from "@/features/recurring/calc";
import type { Property, PropertyKind, PropertyLoan, PropertyRental, RecurringExpense } from "@/lib/db/schema";
import { addMonths, dateInTimeZone, daysBetween, endOfMonth, monthKey, type ISODate } from "@/lib/dates";
import type { Lang } from "@/lib/i18n";
import { findRegion, type RegionId } from "./regions";

/** Cálculos puros de los inmuebles y sus deudas (sin servidor: se usan en páginas y tests). */

export const PROPERTY_KINDS: { id: PropertyKind; label: Record<Lang, string>; dwelling: boolean }[] = [
  { id: "home", label: { es: "Vivienda habitual", en: "Main home" }, dwelling: true },
  { id: "rental", label: { es: "Vivienda alquilada", en: "Rented-out home" }, dwelling: true },
  { id: "second", label: { es: "Segunda vivienda", en: "Second home" }, dwelling: true },
  { id: "commercial", label: { es: "Local", en: "Commercial unit" }, dwelling: false },
  { id: "garage", label: { es: "Garaje", en: "Garage" }, dwelling: false },
  { id: "land", label: { es: "Terreno", en: "Land" }, dwelling: false },
];

export function propertyKind(id: PropertyKind) {
  return PROPERTY_KINDS.find((k) => k.id === id) ?? PROPERTY_KINDS[0];
}

/** La parte de la persona de un importe del inmueble entero. */
export function ownShare(cents: number, ownershipPercent: number): number {
  return Math.round((cents * ownershipPercent) / 100);
}

// ───────────── Valor ─────────────

/** Valor del índice en un trimestre ("2026Q3"). */
export interface IndexPoint {
  quarter: string;
  value: number;
}

export function quarterOf(date: ISODate): string {
  return `${date.slice(0, 4)}Q${Math.ceil(Number(date.slice(5, 7)) / 3)}`;
}

export function quarterEnd(quarter: string): ISODate {
  return endOfMonth(`${quarter.slice(0, 4)}-${String(Number(quarter.slice(5)) * 3).padStart(2, "0")}-01`);
}

type Priced = Pick<Property, "kind" | "region" | "currency" | "autoValue" | "purchaseCents" | "purchaseDate" | "valuations">;

/** Comunidad cuyo índice sirve para este inmueble. El IPV mide viviendas de España, en euros. */
export function indexRegion({ kind, region, currency }: Pick<Property, "kind" | "region" | "currency">): RegionId | null {
  return propertyKind(kind).dwelling && currency === "EUR" ? (findRegion(region)?.id ?? null) : null;
}

/** Lo que ha dicho la persona: la compra y sus valoraciones, por fecha. */
export function ownValues({ purchaseDate, purchaseCents, valuations }: Pick<Property, "purchaseDate" | "purchaseCents" | "valuations">): HistoryPoint[] {
  const later = valuations.map((v) => ({ date: v.date, valueCents: v.cents }));
  const purchase = later.some((v) => v.date === purchaseDate) ? [] : [{ date: purchaseDate, valueCents: purchaseCents }];
  return [...purchase, ...later].sort((a, b) => a.date.localeCompare(b.date));
}

/** Una estimación no llega a los céntimos: se redondea a la centena de euros. */
const roundEstimate = (cents: number) => Math.round(cents / 100_00) * 100_00;

export interface ValueHistory {
  /** Compra, valoraciones propias y, detrás, los trimestres estimados con el índice. */
  points: HistoryPoint[];
  /** Último valor puesto por la persona, del que parte la estimación. */
  anchor: HistoryPoint;
  /** Último trimestre aplicado. null = el valor es el de la persona, tal cual. */
  estimatedTo: string | null;
}

export function valueHistory(property: Priced, index: readonly IndexPoint[] | null): ValueHistory {
  const own = ownValues(property);
  const anchor = own[own.length - 1];
  const base = property.autoValue && indexRegion(property) ? index?.find((p) => p.quarter === quarterOf(anchor.date)) : undefined;
  const newer = base && index ? index.filter((p) => p.quarter > base.quarter) : [];
  const estimated = newer.map((p) => ({ date: quarterEnd(p.quarter), valueCents: roundEstimate((anchor.valueCents * p.value) / base!.value) }));
  return { points: [...own, ...estimated], anchor, estimatedTo: newer.at(-1)?.quarter ?? null };
}

/**
 * Valor en una fecha: entre dos datos se reparte la diferencia día a día, para que poner un valor
 * nuevo no parezca una ganancia de un día para otro. Antes del primer dato y después del último,
 * se mantiene.
 */
export function valueAt(points: readonly HistoryPoint[], date: ISODate): number {
  const next = points.findIndex((p) => p.date > date);
  if (next === 0) return points[0].valueCents;
  if (next === -1) return points[points.length - 1]?.valueCents ?? 0;
  const [from, to] = [points[next - 1], points[next]];
  const ratio = daysBetween(from.date, date) / daysBetween(from.date, to.date);
  return Math.round(from.valueCents + (to.valueCents - from.valueCents) * ratio);
}

// ───────────── Deudas ─────────────

/** Lo que queda de una hipoteca apuntada en el inmueble: baja cada mes con su cuota. Antes de apuntarla, lo mismo. */
export function loanBalance(loan: PropertyLoan, date: ISODate): number {
  if (loan.endDate !== null && loan.endDate < date) return 0;
  let pending = loan.pendingCents;
  if (loan.monthlyCents === null) return pending;
  for (let i = 1; pending > 0 && addMonths(loan.asOf, i) <= date; i++) {
    pending = splitPayment(pending, loan.monthlyCents, loan.annualRate).pendingAfterCents;
  }
  return pending;
}

type RecurringDebt = Pick<RecurringExpense, "monthlyCents" | "chargeDay" | "pendingCents" | "annualRate" | "lastPaidMonth" | "createdAt"> & {
  /** Cargos apuntados uno a uno, si el gasto los guarda: cada uno sabe cuánto capital quitó. */
  log?: readonly { date: ISODate; status: string; principalCents?: number | null }[];
};

/** ¿Tiene saldo pendiente que cuente como deuda? El mismo criterio que la pantalla de Recurrentes. */
export function isDebt(row: RecurringExpense, today: ISODate): boolean {
  return row.pendingCents !== null && !isFinished(row, today);
}

/**
 * Lo que se debía en una fecha de un gasto recurrente: el saldo de ahora más el capital de los cargos
 * apuntados después. De antes de darlo de alta no se sabe nada: cuenta lo que se debía entonces.
 */
export function recurringBalance(row: RecurringDebt, date: ISODate): number {
  let pending = row.pendingCents ?? 0;
  for (const paid of row.log ?? []) if (paid.status === "posted" && paid.date > date) pending += paid.principalCents ?? 0;
  const created = monthKey(dateInTimeZone(new Date(row.createdAt)));
  for (let month = row.lastPaidMonth; month !== null && month >= created && chargeDateIn(month, row.chargeDay) > date; month = monthKey(addMonths(`${month}-01`, -1))) {
    // Al revés que `splitPayment`: con la cuota pagada, lo que había antes era (saldo + cuota) sin sus intereses.
    pending = Math.round((pending + row.monthlyCents) / (1 + (row.annualRate ?? 0) / 12));
  }
  return pending;
}

export interface DebtView {
  source: "recurring" | "loan";
  /** Nombre del gasto recurrente. null si está apuntada en el inmueble. */
  name: string | null;
  /** Lo que queda, tal como se apuntó. */
  pendingCents: number;
  /** Lo que le toca a la persona. */
  ownCents: number;
  monthlyCents: number | null;
  /** Reparto de la próxima cuota. null si falta la cuota o el interés. */
  nextPayment: { interestCents: number; principalCents: number } | null;
  endDate: ISODate | null;
  /** La fecha de fin sale de la cuota y el interés, no la ha puesto la persona. */
  endEstimated: boolean;
  /** La cuota no llega a pagar ni los intereses: así no se termina nunca. */
  neverEnds: boolean;
  /** El gasto recurrente vinculado no dice cuánto queda: no se puede restar nada. */
  unknown: boolean;
}

function describeDebt(
  debt: { source: DebtView["source"]; name: string | null; pendingCents: number; monthlyCents: number | null; annualRate: number | null; endDate: ISODate | null },
  /** Fecha de la próxima cuota, para calcular la última. */
  nextDate: ISODate,
  share: number,
): DebtView {
  const { pendingCents, monthlyCents, annualRate, endDate } = debt;
  const left = monthlyCents ? paymentsToAmortize(pendingCents, monthlyCents, annualRate ?? 0) : null;
  const computable = left !== null && left > 0 && Number.isFinite(left);
  const split = monthlyCents && annualRate !== null && pendingCents > 0 ? splitPayment(pendingCents, monthlyCents, annualRate) : null;
  return {
    source: debt.source,
    name: debt.name,
    pendingCents,
    ownCents: ownShare(pendingCents, share),
    monthlyCents,
    nextPayment: split && { interestCents: split.interestCents, principalCents: split.principalCents },
    endDate: endDate ?? (computable ? addMonths(nextDate, left - 1) : null),
    endEstimated: endDate === null && computable,
    neverEnds: left === Number.POSITIVE_INFINITY,
    unknown: false,
  };
}

/** Deuda de un inmueble a día de hoy. null si no tiene o si el gasto recurrente vinculado ya no existe. */
export function propertyDebt(property: Property, recurring: readonly RecurringExpense[], today: ISODate): DebtView | null {
  const { debt } = property;
  if (!debt) return null;
  const share = debt.shared ? property.ownershipPercent : 100;
  if (debt.type === "loan") {
    let months = 1;
    while (addMonths(debt.asOf, months) <= today) months++;
    return describeDebt({ ...debt, source: "loan", name: null, pendingCents: loanBalance(debt, today) }, addMonths(debt.asOf, months), share);
  }
  const row = recurring.find((r) => r.id === debt.recurringId);
  if (!row) return null;
  const pendingCents = isDebt(row, today) ? (row.pendingCents ?? 0) : 0;
  return { ...describeDebt({ ...row, source: "recurring", pendingCents }, nextCharge(row, today) ?? today, share), unknown: row.pendingCents === null };
}

/** Gastos recurrentes que se pueden vincular: hipotecas y préstamos vivos. */
export function isLinkable(row: RecurringExpense, today: ISODate): boolean {
  return (row.kind === "mortgage" || row.kind === "loan") && !isFinished(row, today);
}

// ───────────── Alquiler ─────────────

export interface RentalSummary {
  yearlyIncomeCents: number;
  yearlyExpensesCents: number;
  yearlyNetCents: number;
  /** Alquiler de un año ÷ precio de compra. */
  grossRatio: number;
  /** (Alquiler − gastos de un año) ÷ (precio + gastos de compra). */
  netRatio: number;
}

export function rentalSummary(rental: PropertyRental, { purchaseCents, purchaseCostsCents }: Pick<Property, "purchaseCents" | "purchaseCostsCents">): RentalSummary {
  const yearlyIncomeCents = rental.monthlyRentCents * 12;
  const yearlyExpensesCents = rental.communityMonthlyCents * 12 + rental.ibiYearlyCents + rental.insuranceYearlyCents + rental.repairsYearlyCents;
  const yearlyNetCents = yearlyIncomeCents - yearlyExpensesCents;
  return {
    yearlyIncomeCents,
    yearlyExpensesCents,
    yearlyNetCents,
    grossRatio: yearlyIncomeCents / purchaseCents,
    netRatio: yearlyNetCents / (purchaseCents + purchaseCostsCents),
  };
}

// ───────────── Todo junto ─────────────

export interface PropertyView {
  property: Property;
  value: ValueHistory;
  /** Lo que vale hoy el inmueble entero, y la parte de la persona. */
  valueCents: number;
  ownValueCents: number;
  /** Comunidad con la que se puede estimar. null = solo vale lo que ponga la persona. */
  region: RegionId | null;
  /** Se quería estimar y el INE no ha respondido nunca. */
  indexMissing: boolean;
  /** Cuándo se leyó el índice, en milisegundos. */
  indexFetchedAt: number | null;
  debt: DebtView | null;
  /** Estaba vinculado a un gasto recurrente que ya no existe. */
  debtMissing: boolean;
  /** Lo que ya es suyo: su parte del valor menos su parte de la deuda. Negativo si debe más de lo que vale. */
  equityCents: number;
}

export function buildPropertyView(
  property: Property,
  { recurring, index, today }: { recurring: readonly RecurringExpense[]; index: { points: readonly IndexPoint[]; fetchedAt: number } | null; today: ISODate },
): PropertyView {
  const region = indexRegion(property);
  const value = valueHistory(property, index?.points ?? null);
  const valueCents = value.points[value.points.length - 1].valueCents;
  const ownValueCents = ownShare(valueCents, property.ownershipPercent);
  const debt = propertyDebt(property, recurring, today);
  return {
    property,
    value,
    valueCents,
    ownValueCents,
    region,
    indexMissing: property.autoValue && region !== null && index === null,
    indexFetchedAt: index?.fetchedAt ?? null,
    debt,
    debtMissing: property.debt !== null && debt === null,
    equityCents: ownValueCents - (debt?.ownCents ?? 0),
  };
}
