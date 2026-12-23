import { describe, expect, it } from "vitest";
import { breakingPurchase, countsForGoals, evaluate, goalUnit, liveState, purchaseToFix, purchasesMissingTime, toMinutes, windowIsOver, type DayFacts, type GoalRule, type Purchase } from "./rules";

let next = 0;
/** Compra de `euros` a esa hora (null: sin hora), apuntada al momento salvo que se diga otra cosa. */
function buy(euros: number, time: string | null, extra: Partial<Purchase> = {}): Purchase {
  const minutes = time === null ? null : toMinutes(time);
  return {
    id: `c${next++}`,
    categoryId: "compras",
    cents: euros * 100,
    minutes,
    place: null,
    method: "card",
    receipt: false,
    note: false,
    account: false,
    loggedAt: minutes ?? toMinutes("23:00"),
    ...extra,
  };
}

const day = (purchases: Purchase[], extra: Partial<DayFacts> = {}): DayFacts => ({
  purchases,
  unitCents: 100,
  savedCents: 0,
  yesterdayCents: 0,
  yesterdayCount: 0,
  yesterdayMaxCents: 0,
  weekAgoCents: 0,
  averageCents: 0,
  onPace: false,
  ...extra,
});

const beforeNoon: GoalRule = { type: "sum", max: 0, to: "12:00" };

describe("cuenta la hora de la compra, no la de apuntarla", () => {
  it("un ticket de las 11:20 escaneado a las 13:00 rompe «nada antes de las 12:00»", () => {
    const facts = day([buy(3, "11:20", { loggedAt: toMinutes("13:00") })]);
    expect(evaluate(beforeNoon, facts)).toBe("failed");
    expect(breakingPurchase(beforeNoon, facts)?.minutes).toBe(toMinutes("11:20"));
  });

  it("los límites: a las 12:00 en punto ya no es antes; a las 20:00 en punto ya es después", () => {
    expect(evaluate(beforeNoon, day([buy(3, "12:00")]))).toBe("met");
    expect(evaluate({ type: "sum", max: 0, from: "20:00" }, day([buy(3, "20:00")]))).toBe("failed");
    expect(evaluate({ type: "sum", max: 0, from: "20:00" }, day([buy(3, "19:59")]))).toBe("met");
  });

  it("sin hora no se da por buena si podría romperla", () => {
    const unknown = buy(3, null);
    const facts = day([unknown, buy(8, "18:00")]);
    expect(evaluate(beforeNoon, facts)).toBe("time");
    expect(purchasesMissingTime(beforeNoon, facts)).toEqual([unknown]);
    expect(purchaseToFix(beforeNoon, facts)).toBe(unknown);
    expect(liveState(beforeNoon, facts, toMinutes("19:00"))).toBe("time");
  });

  it("no se pide la hora si no cambia nada", () => {
    // Aunque fuera de antes de las 12, no pasa de 10.
    expect(evaluate({ type: "sum", max: 10, to: "12:00" }, day([buy(3, null)]))).toBe("met");
    // De otra categoría.
    expect(evaluate({ type: "sum", max: 0, to: "12:00", in: ["restaurantes"] }, day([buy(3, null)]))).toBe("met");
    // Ya está rota por otra: se sabe el resultado.
    expect(evaluate(beforeNoon, day([buy(3, null), buy(2, "09:00")]))).toBe("failed");
    // Se apuntó ese mismo día a las 16:00: no puede ser de después de las 20:00.
    expect(evaluate({ type: "sum", max: 0, from: "20:00" }, day([buy(3, null, { loggedAt: toMinutes("16:00") })]))).toBe("met");
    // Apuntada al día siguiente, sí.
    expect(evaluate({ type: "sum", max: 0, from: "20:00" }, day([buy(3, null, { loggedAt: 1440 + toMinutes("09:00") })]))).toBe("time");
    // O apuntada antes de tiempo, con la fecha de ese día.
    expect(evaluate({ type: "sum", max: 0, from: "20:00" }, day([buy(3, null, { loggedAt: -60 })]))).toBe("time");
  });

  it("los ratos entre compras también la necesitan", () => {
    const gap: GoalRule = { type: "gap", minutes: 60 };
    expect(evaluate(gap, day([buy(1, "10:00"), buy(1, "10:30")]))).toBe("failed");
    expect(evaluate(gap, day([buy(1, "10:00"), buy(1, "11:00")]))).toBe("met");
    expect(evaluate(gap, day([buy(1, "10:00"), buy(1, null)]))).toBe("time");
    expect(evaluate(gap, day([buy(1, null)]))).toBe("met");
    const span: GoalRule = { type: "span", minutes: 120 };
    expect(evaluate(span, day([buy(1, "10:00"), buy(1, "12:01")]))).toBe("failed");
    expect(evaluate(span, day([buy(1, "10:00"), buy(1, "12:00")]))).toBe("met");
  });
});

describe("lo que no se elige no cuenta", () => {
  it("vivienda, suministros, salud, seguros, impuestos, estudios, suscripciones y lo domiciliado", () => {
    for (const categoryId of ["vivienda", "suministros", "salud", "seguros", "impuestos", "educacion", "suscripciones"]) {
      expect(countsForGoals({ categoryId, paymentMethod: "card" })).toBe(false);
    }
    expect(countsForGoals({ categoryId: "ocio", paymentMethod: "direct_debit" })).toBe(false);
    expect(countsForGoals({ categoryId: "ocio", paymentMethod: null })).toBe(true);
    expect(countsForGoals({ categoryId: "una-propia", paymentMethod: "cash" })).toBe(true);
  });
});

describe("los demás tipos de regla", () => {
  const check = (rule: GoalRule, facts: DayFacts) => evaluate(rule, facts);

  it("importes: «no pases de» admite la cifra justa y «menos de» no", () => {
    expect(check({ type: "sum", max: 10 }, day([buy(10, null)]))).toBe("met");
    expect(check({ type: "sum", max: 10, under: true }, day([buy(10, null)]))).toBe("failed");
    expect(check({ type: "count", max: 1, above: 25 }, day([buy(26, null), buy(25, null)]))).toBe("met");
    expect(check({ type: "count", max: 0, below: 3 }, day([buy(2.99, null)]))).toBe("failed");
  });

  it("categorías y comercios", () => {
    const mixed = day([buy(1, null, { categoryId: "ocio", place: "cine" }), buy(1, null, { categoryId: "compras", place: "cine" })]);
    expect(check({ type: "distinctCategories", max: 1 }, mixed)).toBe("failed");
    expect(check({ type: "unique", of: "category" }, mixed)).toBe("met");
    expect(check({ type: "unique", of: "place" }, mixed)).toBe("failed");
    expect(check({ type: "cap", max: 1 }, mixed)).toBe("met");
    expect(check({ type: "less", x: ["ocio"], y: ["compras"] }, mixed)).toBe("failed");
    expect(check({ type: "less", x: ["ocio"], y: ["compras"] }, day([buy(3, null)]))).toBe("met");
  });

  it("mejor que antes: gastar cero siempre vale", () => {
    const facts = day([buy(20, null)], { yesterdayCents: 2500, averageCents: 1500 });
    expect(check({ type: "reference", to: "yesterday" }, facts)).toBe("met");
    expect(check({ type: "reference", to: "average" }, facts)).toBe("failed");
    expect(check({ type: "reference", to: "yesterday" }, day([]))).toBe("met");
  });

  it("apuntar: se puede arreglar mientras dure el día", () => {
    const facts = day([buy(5, "10:00", { note: true }), buy(9, "11:00")]);
    const rule: GoalRule = { type: "biggest", has: "note" };
    expect(check(rule, facts)).toBe("failed");
    expect(liveState(rule, facts, 700)).toBe("todo");
    expect(purchaseToFix(rule, facts)).toBe(facts.purchases[1]);
    expect(check({ type: "every", has: "note", above: 8 }, facts)).toBe("failed");
    expect(check({ type: "every", has: "note", above: 9 }, facts)).toBe("met");
    expect(check({ type: "sameMethod" }, day([buy(1, null), buy(1, null, { method: null })]))).toBe("failed");
    expect(check({ type: "soon", minutes: 60 }, day([buy(1, "10:00", { loggedAt: toMinutes("11:01") })]))).toBe("failed");
    expect(check({ type: "loggedBy", at: "22:00" }, day([buy(1, "21:00", { loggedAt: 1440 + 60 })]))).toBe("failed");
  });

  it("ahorro", () => {
    expect(check({ type: "save", amount: 5 }, day([], { savedCents: 499 }))).toBe("failed");
    expect(check({ type: "save", amount: 5 }, day([], { savedCents: 500 }))).toBe("met");
    expect(check({ type: "save", perPurchase: 1 }, day([buy(3, null), buy(4, null)], { savedCents: 200 }))).toBe("met");
    expect(check({ type: "save", cheapest: true }, day([buy(3, null), buy(4, null)], { savedCents: 299 }))).toBe("failed");
  });
});

describe("cómo va durante el día", () => {
  it("un límite va bien hasta que se rompe, y una vez roto no vuelve", () => {
    const rule: GoalRule = { type: "sum", max: 10 };
    expect(liveState(rule, day([]), 600)).toBe("idle");
    expect(liveState(rule, day([buy(4, "10:00")]), 660)).toBe("holding");
    expect(liveState(rule, day([buy(4, "10:00"), buy(7, "11:20")]), 720)).toBe("broken");
  });

  it("dice qué compra la rompió, y calla si no se sabe", () => {
    const facts = day([buy(7, "11:20"), buy(4, "10:00"), buy(1, "13:00")]);
    expect(breakingPurchase({ type: "sum", max: 10 }, facts)?.minutes).toBe(toMinutes("11:20"));
    expect(breakingPurchase({ type: "sum", max: 10 }, day([buy(20, null)]))).toBeNull();
    expect(breakingPurchase({ type: "pace" }, facts)).toBeNull();
  });

  it("sabe cuándo se ha pasado el rato", () => {
    expect(windowIsOver(beforeNoon, toMinutes("12:00"))).toBe(true);
    expect(windowIsOver(beforeNoon, toMinutes("11:59"))).toBe(false);
    expect(windowIsOver({ type: "loggedBy", at: "22:00" }, toMinutes("22:30"))).toBe(true);
    expect(windowIsOver({ type: "sum", max: 5 }, 1439)).toBe(false);
  });
});

it("los importes se adaptan a la moneda", () => {
  expect([goalUnit("EUR"), goalUnit("usd"), goalUnit("MXN"), goalUnit("JPY")]).toEqual([1, 1, 20, 150]);
});
