import { sampleDates } from "@/features/investments/calc";
import { addDays, startOfMonth, type ISODate } from "@/lib/dates";

/** Evolución del patrimonio a partir de lo apuntado (cálculos puros: se usan en servidor, cliente y tests). */

export interface HistoryPoint {
  date: ISODate;
  valueCents: number;
}

const MAX_DAYS = 365;
/** Con todo apuntado hace dos días, la gráfica sería un punto suelto: se enseña al menos un mes. */
const MIN_DAYS = 30;
const MAX_POINTS = 53;

const lastMonthEnd = (today: ISODate): ISODate => addDays(startOfMonth(today), -1);

/** Fechas de la gráfica: desde el primer dato (un mes como mínimo, un año como máximo) hasta hoy. */
export function historyDates(firstDates: readonly (string | null)[], today: ISODate): ISODate[] {
  const recent = addDays(today, -MIN_DAYS);
  const oldest = addDays(today, -MAX_DAYS);
  const first = firstDates.reduce<string>((min, d) => (d && d < min ? d : min), recent);
  const dates = sampleDates(first < oldest ? oldest : first, today, MAX_POINTS);
  // El cierre del mes pasado siempre está: es la referencia de "este mes".
  return [...new Set([...dates, lastMonthEnd(today)])].sort();
}

function valueOn(points: readonly HistoryPoint[], date: ISODate): number {
  let value = 0;
  for (const p of points) {
    if (p.date > date) break;
    value = p.valueCents;
  }
  return value;
}

/**
 * Cuentas + inversiones + carteras + (inmuebles − deudas) en cada fecha. De las carteras solo se conoce
 * el saldo de hoy, así que suman lo mismo en todas. El último punto es el total en vivo, para que cuadre
 * con la cifra grande.
 */
export function netWorthSeries(input: {
  accounts: readonly HistoryPoint[];
  /** Ordenados por fecha. */
  investments: readonly HistoryPoint[];
  /** Inmuebles menos deudas, por fecha. Sin ellos no cambia nada. */
  estate?: readonly HistoryPoint[];
  walletsCents: number;
  totalCents: number;
}): HistoryPoint[] {
  return input.accounts.map(({ date, valueCents }, i, all) => ({
    date,
    valueCents: i === all.length - 1 ? input.totalCents : valueCents + valueOn(input.investments, date) + valueOn(input.estate ?? [], date) + input.walletsCents,
  }));
}

/** Lo que ha cambiado desde el cierre del mes pasado. Sin base positiva no hay porcentaje que dar. */
export function monthChange(series: readonly HistoryPoint[], today: ISODate): { cents: number; ratio: number | null } {
  const base = valueOn(series, lastMonthEnd(today));
  const cents = (series.at(-1)?.valueCents ?? 0) - base;
  return { cents, ratio: base > 0 ? cents / base : null };
}
