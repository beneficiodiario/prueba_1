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

/**
 * Estimación para los próximos 12 meses: que se repitan los pagos del último año, un año después y
 * con las unidades de hoy. Quien dejó de pagar hace más de un año no aparece. Las fechas se mueven unos
 * días: el pago que este año ya ha llegado no se espera otra vez, y el que se retrasa sigue contando.
 */
export function expectedDividends(ops: readonly CalcOp[], events: readonly DividendEvent[], today: ISODate): RawEntry[] {
  const units = unitsAt(ops, today);
  if (units <= 0) return [];
  const since = addDays(addMonths(today, -12), -DATE_SHIFT);
  const past = events.filter((e) => e.date <= today);
  return past.flatMap((e) => {
    const next = addMonths(e.date, 12);
    if (e.date <= since || past.some((p) => Math.abs(daysBetween(p.date, next)) <= DATE_SHIFT)) return [];
    return [{ date: next > today ? next : addDays(today, 1), units, perUnit: e.amount }];
  });
}

export const sumBase = (entries: readonly Pick<DividendEntry, "baseCents">[]): number => entries.reduce((n, e) => n + (e.baseCents ?? 0), 0);
