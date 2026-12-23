import type { DailyState, PersonalPlan } from "@/lib/db/schema";
import { addDays, type ISODate } from "@/lib/dates";
import { findPersonalGoal, overlapsOf, type PersonalGoal } from "./personal-goals";
import { liveState, windowIsOver, type DayFacts, type GoalNeed } from "./rules";
import { weekdayOf } from "./streak";
import { PIECES, type GoalPiece } from "./velora-goals";
import { PAIRS } from "./velora-pairs";

/** Un reto no vuelve hasta pasadas estas metas, aunque sea con otra pareja. */
const REST = 10;

/** Generador con semilla (mulberry32): la misma semilla da siempre el mismo orden. */
function random(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled(seed: number, length: number): number[] {
  const next = random(seed);
  const order = Array.from({ length }, (_, i) => i);
  for (let i = length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

export interface PickContext {
  facts: DayFacts;
  has: ReadonlySet<GoalNeed>;
  /** Minutos desde las 00:00. */
  now: number;
  /** Meta propia que cuenta ese día. */
  personal: string | null;
}

/** ¿Se puede cumplir todavía, y le queda algo por hacer? */
function isPossible(piece: GoalPiece, { facts, has, now }: PickContext): boolean {
  const { rule, needs, retired } = piece;
  if (retired || (needs && !has.has(needs)) || windowIsOver(rule, now)) return false;
  if (rule.type === "reference" && rule.to === "weekAgo" && facts.weekAgoCents === 0) return false;
  // «Menos compras que ayer» con una sola ayer sería pedir un día a cero.
  if (rule.type === "reference" && rule.to === "yesterdayCount" && facts.yesterdayCount < 2) return false;
  const state = liveState(rule, facts, now);
  return state !== "broken" && state !== "time";
}

/**
 * Siguiente meta de Velora de una persona. Recorre todas en su propio orden y no repite ninguna hasta
 * acabarlas; se salta las que hoy no tienen sentido, que quedan para otro día.
 */
export function pickVelora(state: Pick<DailyState, "seed" | "seen">, context: PickContext): { goal: number | null; seen: number[] } {
  const order = shuffled(state.seed, PAIRS.length);
  const recent = new Set(state.seen.slice(-REST).flatMap((i) => PAIRS[i] ?? []));
  const overlaps = overlapsOf(context.personal);
  const possible = PIECES.map((piece) => isPossible(piece, context));
  const fits = (i: number, rested: boolean) =>
    PAIRS[i].every((p) => possible[p] && !overlaps.includes(PIECES[p].topic) && !(rested && recent.has(p)));

  // Si ya las ha visto todas, vuelve a empezar (sin repetir las últimas).
  for (const seen of [state.seen, state.seen.slice(-REST)]) {
    const used = new Set(seen);
    for (const rested of [true, false]) {
      const goal = order.find((i) => !used.has(i) && fits(i, rested));
      if (goal !== undefined) return { goal, seen: [...seen, goal] };
    }
  }
  return { goal: null, seen: state.seen };
}

/** Lo que tenía elegido ese día, cuente o no en ese día de la semana. */
export const planOn = (plans: readonly PersonalPlan[], date: ISODate): PersonalPlan | null => plans.filter((p) => p.from <= date).at(-1) ?? null;

/** Meta propia que cuenta ese día; null si descansa o no tiene. */
export function personalGoalOn(plans: readonly PersonalPlan[], date: ISODate): PersonalGoal | null {
  const plan = planOn(plans, date);
  return plan?.goal && plan.weekdays.includes(weekdayOf(date)) ? findPersonalGoal(plan.goal) : null;
}

/**
 * Cambia la meta propia. Si hoy ya cuenta una, la nueva empieza mañana: si no, bastaría con esperar a la
 * noche y elegir la que haya salido.
 */
export function withPlan(plans: readonly PersonalPlan[], next: Omit<PersonalPlan, "from">, today: ISODate, startToday: boolean): PersonalPlan[] {
  const from = startToday && !personalGoalOn(plans, today) ? today : addDays(today, 1);
  const kept = plans.filter((p) => p.from < from);
  // Solo hacen falta la que vale hoy y las que valieron en los días que se pueden revisar.
  return [...kept.slice(-MAX_PLANS + 1), { ...next, from }];
}

const MAX_PLANS = 10;
