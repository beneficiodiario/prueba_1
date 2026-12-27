/** Dividendos cobrados y estimación de los próximos, a partir de las operaciones apuntadas. Puro. */

import type { CalcOp } from "@/features/investments/calc";
import { roundUnits, unitsTolerance } from "@/features/investments/calc";
import { addDays, addMonths, daysBetween, type ISODate } from "@/lib/dates";
import type { DividendEvent } from "@/server/market/types";

export interface DividendEntry {
  assetId: string;
  /** Fecha ex-dividendo. En los próximos, la del último año más 12 meses. */
  date: ISODate;
  units: number;
  /** Importe bruto por acción, en `currency`. */
  perUnit: number;
  currency: string;
  /** Bruto en la moneda base, o null si falta el cambio. */
  baseCents: number | null;
}

type RawEntry = Omit<DividendEntry, "assetId" | "currency" | "baseCents">;

/** Unidades en cartera al acabar un día. */
export function unitsAt(ops: readonly CalcOp[], date: ISODate): number {
  let bought = 0;
  let units = 0;
  for (const op of ops) {
    if (op.date > date) continue;
    units += op.side === "buy" ? op.units : -op.units;
    if (op.side === "buy") bought += op.units;
  }
  return units <= unitsTolerance(bought) ? 0 : roundUnits(units);
}

/** Lo cobra quien tenía la acción antes de la fecha ex-dividendo: comprar ese mismo día no da derecho. */
export function receivedDividends(ops: readonly CalcOp[], events: readonly DividendEvent[], today: ISODate): RawEntry[] {
  return events.flatMap((e) => {
    if (e.date > today) return [];
    const units = unitsAt(ops, addDays(e.date, -1));
    return units > 0 ? [{ date: e.date, units, perUnit: e.amount }] : [];
  });
}

/** Días que puede moverse la fecha de un mismo pago de un año a otro. */
const DATE_SHIFT = 10;

/** Días que pueden pasar entre la fecha ex-dividendo y el cobro. */
const PAY_DELAY = 60;

/**
 * Fechas previstas que ya se han cobrado. Cada cobro apuntado vale por un solo pago, el último anterior a él,
 * y los que ya se conocen también cuentan: así el de noviembre no tacha el que se espera en diciembre.
 */
function alreadyPaid(expected: readonly ISODate[], known: readonly ISODate[], paidOn: readonly ISODate[]): Set<ISODate> {
  const dates = [...new Set([...known, ...expected])].sort().reverse();
  const used = new Set<ISODate>();
  for (const paid of [...paidOn].sort().reverse()) {
    const free = dates.filter((d) => !used.has(d) && d >= addDays(paid, -PAY_DELAY));
    const match = free.find((d) => d <= paid) ?? free.findLast((d) => d <= addDays(paid, DATE_SHIFT));
    if (match) used.add(match);
  }
  return new Set(expected.filter((d) => used.has(d)));
}

/**
 * Estimación para los próximos 12 meses: que se repitan los pagos del último año, un año después y
 * con las unidades de hoy. Quien dejó de pagar hace más de un año no aparece. Las fechas se mueven unos
 * días: el pago que este año ya ha llegado no se espera otra vez, y el que se retrasa sigue contando.
 * `paidOn`: fechas de los dividendos que la persona ya ha apuntado como cobrados, que tampoco se esperan.
 */
export function expectedDividends(ops: readonly CalcOp[], events: readonly DividendEvent[], today: ISODate, paidOn: readonly ISODate[] = []): RawEntry[] {
  const units = unitsAt(ops, today);
  if (units <= 0) return [];
  const since = addDays(addMonths(today, -12), -DATE_SHIFT);
  const past = events.filter((e) => e.date <= today);
  const expected = past.flatMap((e) => {
    const next = addMonths(e.date, 12);
    if (e.date <= since || past.some((p) => Math.abs(daysBetween(p.date, next)) <= DATE_SHIFT)) return [];
    return [{ next, perUnit: e.amount }];
  });
  const paid = alreadyPaid(expected.map((e) => e.next), past.map((e) => e.date), paidOn);
  return expected.filter((e) => !paid.has(e.next)).map(({ next, perUnit }) => ({ date: next > today ? next : addDays(today, 1), units, perUnit }));
}

export const sumBase = (entries: readonly Pick<DividendEntry, "baseCents">[]): number => entries.reduce((n, e) => n + (e.baseCents ?? 0), 0);
