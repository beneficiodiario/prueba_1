import type { DailyState } from "@/lib/db/schema";
import type { Lang } from "@/lib/i18n";
import { translator } from "@/lib/i18n";
import { levelOf } from "./levels";
import { findPersonalGoal } from "./personal-goals";
import { capitalize, goalText } from "./text";
import { veloraGoal } from "./velora-goals";

/** «Tu día» para la descarga de datos: con el texto de cada meta, que su posición en la lista no dice nada. */
export function exportDaily(state: DailyState, lang: Lang, currency: string) {
  const iso = (ms: number | undefined) => (ms === undefined ? null : new Date(ms).toISOString());
  const personalText = (id: string | null) => {
    const goal = id === null ? null : findPersonalGoal(id);
    return goal ? goalText(goal.text, lang, currency) : null;
  };
  const veloraText = (index: number | null) => {
    const parts = index === null ? null : veloraGoal(index)?.map((piece) => goalText(piece.text, lang, currency));
    return parts ? capitalize(parts.join(translator(lang)(" y ", " and "))) : null;
  };
  return {
    experience: state.xp,
    level: levelOf(state.xp),
    streak: state.streak,
    lastDay: state.lastDay,
    personalGoals: state.personal.map((plan) => ({ id: plan.goal, text: personalText(plan.goal), weekdays: plan.weekdays, from: plan.from })),
    days: state.days.map((day) => ({
      date: day.date,
      entered: day.entered,
      veloraGoal: veloraText(day.velora),
      veloraGoalMet: day.veloraMet ?? null,
      veloraGoalSwapped: day.swapped ?? false,
      personalGoal: day.personal ? personalText(day.personal.goal) : null,
      personalGoalMet: day.personal?.met ?? null,
      closedAt: iso(day.closedAt),
    })),
    /** Metas de Velora que ya han salido, y el número del que sale su orden. */
    pastVeloraGoals: state.seen.map(veloraText),
    orderSeed: state.seed,
    createdAt: iso(state.createdAt),
    updatedAt: iso(state.updatedAt),
  };
}
