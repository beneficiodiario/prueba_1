import { addDays, endOfMonth, parseISODate, type ISODate } from "@/lib/dates";

/** Semanas de un mes ("YYYY-MM"), de lunes a domingo. Los huecos de otros meses van a null. */
export function monthWeeks(month: string): (ISODate | null)[][] {
  const first = `${month}-01`;
  const last = endOfMonth(first);
  const offset = (parseISODate(first).getDay() + 6) % 7;
  const weeks: (ISODate | null)[][] = [];
  for (let monday = addDays(first, -offset); monday <= last; monday = addDays(monday, 7)) {
    weeks.push(Array.from({ length: 7 }, (_, i) => addDays(monday, i)).map((date) => (date < first || date > last ? null : date)));
  }
  return weeks;
}

/** Día al que lleva una tecla en el mes, sin salir de él. null si la tecla no mueve. */
export function dayAfterKey(date: ISODate, key: string): ISODate | null {
  const first = `${date.slice(0, 7)}-01`;
  const last = endOfMonth(date);
  const weekday = (parseISODate(date).getDay() + 6) % 7;
  const moves: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7, Home: -weekday, End: 6 - weekday };
  if (!(key in moves)) return null;
  const target = addDays(date, moves[key]);
  if (key === "Home" || key === "End") return target < first ? first : target > last ? last : target;
  return target < first || target > last ? date : target;
}
