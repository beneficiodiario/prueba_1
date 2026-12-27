import type { RecurringExpense, RecurringFrequency } from "@/lib/db/schema";
import { addDays, daysBetween, endOfMonth, startOfMonth, type ISODate } from "@/lib/dates";

/** Fechas en las que cae un recurrente. Puro y sin estado: qué se ha apuntado ya lo sabe `calc.ts`. */

export const MONTHLY: RecurringFrequency = { unit: "month", every: 1 };
/** Tope de cada unidad: un año de semanas o cinco de meses. */
export const MAX_EVERY: Record<RecurringFrequency["unit"], number> = { week: 52, month: 60 };
/** Hasta aquí se cuenta como mucho: una fecha de fin disparatada no puede hacer trabajar de más. */
const LAST_DATE = "2199-12-31";

export type Schedule = Pick<RecurringExpense, "chargeDay" | "startDate" | "endDate"> & Partial<Pick<RecurringExpense, "frequency" | "since">>;

export const frequencyOf = (row: Partial<Pick<RecurringExpense, "frequency">>): RecurringFrequency => row.frequency ?? MONTHLY;
export const isMonthly = ({ unit, every }: RecurringFrequency): boolean => unit === "month" && every === 1;
export const sameFrequency = (a: RecurringFrequency, b: RecurringFrequency): boolean => a.unit === b.unit && a.every === b.every;
/** Veces al año, de media. */
export const periodsPerYear = ({ unit, every }: RecurringFrequency): number => (unit === "month" ? 12 : 365.25 / 7) / every;

export const maxDate = (...dates: ISODate[]): ISODate => dates.reduce((a, b) => (a > b ? a : b));

/** Fecha del cargo de un mes ("YYYY-MM"), ajustando el día a la longitud del mes. */
export function chargeDateIn(month: string, chargeDay: number): ISODate {
  const last = Number(endOfMonth(`${month}-01`).slice(8));
  return `${month}-${String(Math.min(chargeDay, last)).padStart(2, "0")}`;
}

/** Meses desde el año 0, para contarlos sin fechas de por medio. */
const monthIndex = (date: ISODate): number => Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1;
const monthAt = (index: number): string => `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;

export function nextMonth(month: string): string {
  return monthAt(monthIndex(`${month}-01`) + 1);
}

function* everyDate({ chargeDay, startDate, ...row }: Schedule, from: ISODate): Generator<ISODate> {
  const { unit, every } = frequencyOf(row);
  if (unit === "week") {
    const gap = every * 7;
    const behind = Math.max(0, daysBetween(startDate, from));
    for (let date = addDays(startDate, Math.ceil(behind / gap) * gap); ; date = addDays(date, gap)) yield date;
  }
  const first = monthIndex(startDate);
  const skipped = Math.max(0, Math.ceil((monthIndex(from) - first) / every));
  // El día se recalcula en cada mes: así el 31 vuelve a ser 31 después de un febrero.
  for (let index = first + skipped * every; ; index += every) yield chargeDateIn(monthAt(index), chargeDay);
}

/** Fechas previstas desde `from` (incluido), en orden, hasta su fecha de fin. */
export function* datesFrom(row: Schedule, from: ISODate): Generator<ISODate> {
  // Los anteriores a `since` contaban meses enteros: su primer cargo podía caer antes del día de inicio.
  const start = row.since || frequencyOf(row).unit === "week" ? row.startDate : startOfMonth(row.startDate);
  const first = maxDate(from, start);
  const last = row.endDate && row.endDate < LAST_DATE ? row.endDate : LAST_DATE;
  for (const date of everyDate(row, first)) {
    if (date > last) return;
    if (date >= first) yield date;
  }
}
