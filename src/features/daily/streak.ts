import type { DailyState } from "@/lib/db/schema";
import { addDays, parseISODate, type ISODate } from "@/lib/dates";

/** 1 = lunes … 7 = domingo. */
export const weekdayOf = (date: ISODate): number => parseISODate(date).getDay() || 7;

export const mondayOf = (date: ISODate): ISODate => addDays(date, 1 - weekdayOf(date));

/** La racha perdona un día sin entrar por semana (de lunes a domingo). */
const FREE_DAYS_PER_WEEK = 1;

/** Racha con la que se queda quien pulsa el botón en `today`. */
export function nextStreak(state: Pick<DailyState, "lastDay" | "streak" | "days">, today: ISODate): number {
  if (state.lastDay >= today) return state.streak;
  const entered = new Set(state.days.filter((d) => d.entered).map((d) => d.date));
  // Los días perdidos se cuentan por semanas, también los que ya se perdonaron en la misma.
  for (let monday = mondayOf(state.lastDay); monday <= today; monday = addDays(monday, 7)) {
    let missed = 0;
    for (let i = 0; i < 7; i++) {
      const day = addDays(monday, i);
      // Antes de empezar la racha no había nada que perder.
      if (day > addDays(state.lastDay, -state.streak) && day < today && !entered.has(day)) missed++;
    }
    if (missed > FREE_DAYS_PER_WEEK) return 1;
  }
  return state.streak + 1;
}

/** Racha que se enseña antes de pulsar: 0 si ya no se puede salvar. */
export function liveStreak(state: Pick<DailyState, "lastDay" | "streak" | "days">, today: ISODate): number {
  return nextStreak(state, today) === 1 && state.lastDay < today ? 0 : state.streak;
}
