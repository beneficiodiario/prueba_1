import { describe, expect, it } from "vitest";
import type { DailyRecord, PersonalPlan } from "@/lib/db/schema";
import { addDays, type ISODate } from "@/lib/dates";
import { framesBetween, levelOf, xpForLevel } from "./levels";
import { personalGoalOn, pickVelora, planOn, withPlan, type PickContext } from "./pick";
import type { DayFacts, GoalNeed } from "./rules";
import { liveStreak, mondayOf, nextStreak, weekdayOf } from "./streak";
import { PIECES, veloraGoal } from "./velora-goals";
import { PAIRS } from "./velora-pairs";

describe("niveles", () => {
  it("cada nivel cuesta algo más que el anterior", () => {
    expect([1, 2, 3, 4, 5, 10, 20].map(xpForLevel)).toEqual([0, 60, 150, 270, 420, 1620, 6270]);
    expect([0, 59, 60, 419, 420].map(levelOf)).toEqual([1, 1, 2, 4, 5]);
  });

  it("los marcos salen al pasar por su nivel, y solo entonces", () => {
    expect(framesBetween(4, 5)).toEqual(["marea"]);
    expect(framesBetween(5, 9)).toEqual([]);
    expect(framesBetween(4, 20)).toEqual(["marea", "oleaje", "caudal"]);
    expect(framesBetween(5, 5)).toEqual([]);
  });
});

describe("racha", () => {
  // 2026-12-14 es lunes.
  const entered = (...dates: ISODate[]): DailyRecord[] => dates.map((date) => ({ date, entered: true, velora: null }));
  const streakOf = (dates: ISODate[], streak = dates.length) => ({ lastDay: dates[dates.length - 1], streak, days: entered(...dates) });

  it("semana de lunes a domingo", () => {
    expect(weekdayOf("2026-12-14")).toBe(1);
    expect(weekdayOf("2026-12-20")).toBe(7);
    expect(mondayOf("2026-12-20")).toBe("2026-12-14");
  });

  it("suma un día seguido y no cambia si se repite", () => {
    const state = streakOf(["2026-12-14", "2026-12-15"]);
    expect(nextStreak(state, "2026-12-16")).toBe(3);
    expect(nextStreak(state, "2026-12-15")).toBe(2);
  });

  it("perdona un día por semana, no dos", () => {
    expect(nextStreak(streakOf(["2026-12-14"]), "2026-12-16")).toBe(2);
    expect(nextStreak(streakOf(["2026-12-14"]), "2026-12-17")).toBe(1);
    // Ya se perdonó el martes: el jueves de la misma semana, no.
    expect(nextStreak(streakOf(["2026-12-14", "2026-12-16"]), "2026-12-18")).toBe(1);
    // Domingo y lunes son de semanas distintas.
    expect(nextStreak(streakOf(["2026-12-18", "2026-12-19"]), "2026-12-22")).toBe(3);
  });

  it("antes de pulsar enseña la que se puede salvar, o cero", () => {
    expect(liveStreak(streakOf(["2026-12-14", "2026-12-15"]), "2026-12-16")).toBe(2);
    expect(liveStreak(streakOf(["2026-12-14"]), "2026-12-20")).toBe(0);
    expect(liveStreak(streakOf(["2026-12-14"]), "2026-12-14")).toBe(1);
  });
});

const quiet: DayFacts = { purchases: [], unitCents: 100, savedCents: 0, yesterdayCents: 0, yesterdayCount: 0, yesterdayMaxCents: 0, weekAgoCents: 0, averageCents: 0, onPace: false };
const context = (extra: Partial<PickContext> = {}): PickContext => ({ facts: quiet, has: new Set<GoalNeed>(), now: 8 * 60, personal: null, ...extra });

describe("meta de Velora de cada día", () => {
  it("no se repite ninguna en más de mil días, y luego vuelve a empezar", () => {
    let seen: number[] = [];
    for (let i = 0; i < 1000; i++) {
      const picked = pickVelora({ seed: 7, seen }, context());
      expect(picked.goal).not.toBeNull();
      seen = picked.seen;
    }
    expect(new Set(seen).size).toBe(1000);
    // Sin ahorro, cuentas ni presupuestos ya no le queda ninguna nueva.
    const again = pickVelora({ seed: 7, seen }, context());
    expect(again.goal).not.toBeNull();
    expect(seen.slice(-10)).not.toContain(again.goal);
  });

  it("a cada persona le toca una distinta", () => {
    const today = Array.from({ length: 200 }, (_, seed) => pickVelora({ seed, seen: [] }, context()).goal);
    expect(new Set(today).size).toBeGreaterThan(150);
  });

  it("no da la que ya no se puede cumplir ni la que pisa la propia", () => {
    for (let seed = 0; seed < 150; seed++) {
      const { goal } = pickVelora({ seed, seen: [] }, context({ now: 21 * 60, personal: "nada-antes-12" }));
      for (const piece of veloraGoal(goal!)!) {
        expect(piece.topic).not.toBe("hours");
        expect(piece.needs).toBeUndefined();
        if ("to" in piece.rule && typeof piece.rule.to === "string" && piece.rule.type === "sum") expect(piece.rule.to > "21:00").toBe(true);
      }
    }
  });

  it("deja descansar cada reto: no vuelve hasta pasadas diez metas", () => {
    let seen: number[] = [];
    for (let i = 0; i < 60; i++) seen = pickVelora({ seed: 3, seen }, context()).seen;
    seen.forEach((goal, i) => {
      const recent = seen.slice(Math.max(0, i - 10), i).flatMap((g) => PAIRS[g]);
      for (const piece of PAIRS[goal]) expect(recent, PIECES[piece].text.es).not.toContain(piece);
    });
  });
});

describe("meta propia", () => {
  const every = [1, 2, 3, 4, 5, 6, 7];
  const today = "2026-12-16"; // miércoles
  const plan = (goal: string | null, from: ISODate, weekdays = every): PersonalPlan => ({ goal, from, weekdays });

  it("cuenta los días marcados y descansa los demás", () => {
    const plans = [plan("cafe-uno", "2026-12-14", [1, 3])];
    expect(personalGoalOn(plans, "2026-12-13")).toBeNull();
    expect(personalGoalOn(plans, "2026-12-14")?.id).toBe("cafe-uno");
    expect(personalGoalOn(plans, "2026-12-15")).toBeNull();
    expect(planOn(plans, "2026-12-15")?.goal).toBe("cafe-uno");
  });

  it("la primera empieza hoy si aún se puede; si hoy ya cuenta una, la nueva espera a mañana", () => {
    expect(withPlan([], { goal: "cafe-uno", weekdays: every }, today, true)).toEqual([plan("cafe-uno", today)]);
    expect(withPlan([], { goal: "cafe-uno", weekdays: every }, today, false)).toEqual([plan("cafe-uno", addDays(today, 1))]);
    const before = [plan("cafe-uno", "2026-12-10")];
    const after = withPlan(before, { goal: "nada-antes-12", weekdays: every }, today, true);
    expect(personalGoalOn(after, today)?.id).toBe("cafe-uno");
    expect(personalGoalOn(after, addDays(today, 1))?.id).toBe("nada-antes-12");
    // Cambiar de idea el mismo día no deja restos.
    expect(withPlan(after, { goal: null, weekdays: [] }, today, false)).toEqual([...before, plan(null, addDays(today, 1), [])]);
  });

  it("no guarda más de diez", () => {
    let plans: PersonalPlan[] = [];
    for (let i = 0; i < 30; i++) plans = withPlan(plans, { goal: "cafe-uno", weekdays: every }, addDays(today, i), true);
    expect(plans.length).toBeLessThanOrEqual(10);
    expect(personalGoalOn(plans, addDays(today, 29))?.id).toBe("cafe-uno");
  });
});
