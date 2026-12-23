import { describe, expect, it } from "vitest";
import { DEFAULT_CATEGORIES } from "@/lib/categories";
import { EXEMPT_CATEGORIES, type GoalRule } from "./rules";
import { PERSONAL_GROUPS, findPersonalGoal } from "./personal-goals";
import { goalText } from "./text";
import { PIECES, veloraGoal } from "./velora-goals";
import { PAIRS } from "./velora-pairs";

const personal = PERSONAL_GROUPS.flatMap((g) => g.goals);

/** Categorías que nombra una regla. */
const categoriesOf = (rule: GoalRule): readonly string[] => ("in" in rule && rule.in ? rule.in : rule.type === "less" ? [...rule.x, ...rule.y] : []);

/** Horas de una regla y de su texto, sin ceros a la izquierda. */
const hoursOf = (rule: GoalRule) => [("from" in rule && rule.from) || null, ("to" in rule && rule.to) || null, rule.type === "loggedBy" ? rule.at : null].filter((h) => h !== null).map((h) => h.replace(/^0/, ""));
const clocksIn = (text: string) => text.match(/\d{1,2}:\d{2}/g) ?? [];
const amountsOf = (text: string) => [...text.matchAll(/\{(\d+)\}/g)].map((m) => m[1]).sort();

describe("metas de Velora", () => {
  it("hay más de mil, todas distintas y de dos retos de temas distintos", () => {
    expect(PAIRS.length).toBeGreaterThanOrEqual(1000);
    const keys = PAIRS.map(([a, b]) => [a, b].sort((x, y) => x - y).join("."));
    expect(new Set(keys).size).toBe(PAIRS.length);
    for (const [a, b] of PAIRS) expect(PIECES[a].topic).not.toBe(PIECES[b].topic);
  });

  it("las 1.000 primeras le sirven a cualquiera", () => {
    for (const pair of PAIRS.slice(0, 1000)) for (const i of pair) expect(PIECES[i].needs).toBeUndefined();
  });

  it("no se han movido: su posición está guardada en los datos de cada persona", () => {
    expect(PIECES).toHaveLength(69);
    expect(PAIRS).toHaveLength(1240);
    expect(PAIRS[0]).toEqual([7, 11]);
    expect(PAIRS[999].concat(PAIRS[1239])).toMatchInlineSnapshot(`
      [
        21,
        37,
        46,
        61,
      ]
    `);
    expect(PIECES[0].text.es).toBe("no gastes nada antes de las 11:00");
  });

  it("una posición que no existe no da error", () => {
    expect(veloraGoal(0)).toHaveLength(2);
    expect(veloraGoal(99_999)).toBeNull();
    expect(veloraGoal(-1)).toBeNull();
  });
});

describe("metas propias", () => {
  it("decenas, en grupos, con ids que no se repiten", () => {
    expect(personal.length).toBeGreaterThanOrEqual(90);
    expect(new Set(personal.map((g) => g.id)).size).toBe(personal.length);
    expect(new Set(PERSONAL_GROUPS.map((g) => g.id)).size).toBe(PERSONAL_GROUPS.length);
    expect(findPersonalGoal("nada-antes-12")?.text.es).toBe("No gastar nada antes de las 12:00");
    expect(findPersonalGoal("no-existe")).toBeNull();
  });
});

describe("los dos catálogos", () => {
  const all = [...PIECES, ...personal];
  const known = new Set(DEFAULT_CATEGORIES.map((c) => c.id));

  it("usan categorías que existen y que cuentan para las metas", () => {
    for (const { rule } of all) {
      for (const id of categoriesOf(rule)) {
        expect(known, id).toContain(id);
        expect(EXEMPT_CATEGORIES).not.toContain(id);
      }
    }
  });

  it("dicen lo mismo en los dos idiomas y que la regla: mismas horas e importes", () => {
    for (const { text, rule } of all) {
      expect(text.en.trim(), text.es).not.toBe("");
      expect(text.en).not.toBe(text.es);
      expect(amountsOf(text.en), text.es).toEqual(amountsOf(text.es));
      const hours = clocksIn(text.es);
      expect(clocksIn(text.en), text.es).toEqual(hours);
      // Hay retos que la dan por sabida («Desayuna en casa»); si la dicen, es la de la regla.
      if (hours.length > 0) expect(hoursOf(rule), text.es).toEqual(hours);
    }
  });

  it("los importes salen en la moneda de cada persona", () => {
    const goal = findPersonalGoal("menos-10-antes-12")!;
    expect(goalText(goal.text, "es", "EUR")).toMatch(/^Menos de 10\s€ antes de las 12:00$/);
    expect(goalText(goal.text, "en", "MXN")).toContain("200");
    expect(goalText(goal.text, "es", "JPY")).toMatch(/1\.?500/);
  });
});
