import { describe, expect, it } from "vitest";
import type { RuleActions, RuleCondition, TransactionRule } from "@/lib/db/schema";
import { applyRules, changesByRule, createRuleEngine, ruleText, type RuleDraft } from "./apply";
import { MAX_TAGS_PER_TRANSACTION } from "./limits";

let position = 0;
function rule(conditions: RuleCondition[], actions: Partial<RuleActions>, extra: Partial<TransactionRule> = {}): TransactionRule {
  position += 1;
  const { categoryId = null } = actions;
  return {
    id: `r${position}`,
    userId: "u",
    name: "",
    enabled: true,
    position,
    match: "all",
    conditions,
    actions: { categoryId, categoryKind: categoryId ? "expense" : null, tagIds: [], merchant: null, ...actions },
    createdAt: position,
    updatedAt: position,
    ...extra,
  };
}

const draft = (extra: Partial<RuleDraft> = {}): RuleDraft => ({ kind: "expense", amountCents: 4_590, currency: "EUR", merchant: "MERCADONA, S.A. Málaga", ...extra });
const merchant = (value: string, operator: "contains" | "equals" | "startsWith" = "contains"): RuleCondition => ({ field: "merchant", operator, value });
/** ¿Se cumple una regla con estas condiciones? */
const matches = (conditions: RuleCondition[], extra: Partial<RuleDraft> = {}, match: "all" | "any" = "all") =>
  applyRules([rule(conditions, { tagIds: ["x"] }, { match })], draft(extra)).by.matched.length === 1;

describe("condiciones", () => {
  it("compara texto sin mayúsculas, tildes ni signos", () => {
    expect(ruleText("MERCADONA, S.A. Málaga")).toBe("mercadona s a malaga");
    expect(matches([merchant("mercadona")])).toBe(true);
    expect(matches([merchant("malaga")])).toBe(true);
    expect(matches([merchant("Mercadona S.A.", "startsWith")])).toBe(true);
    expect(matches([merchant("malaga", "startsWith")])).toBe(false);
    expect(matches([merchant("mercadona", "equals")])).toBe(false);
    expect(matches([merchant("mercadona s a málaga", "equals")])).toBe(true);
    expect(matches([merchant("lidl")])).toBe(false);
  });

  it("mira la nota por separado y no falla si falta el texto", () => {
    const note: RuleCondition = { field: "note", operator: "contains", value: "cumple" };
    expect(matches([note], { note: "Regalo cumpleaños" })).toBe(true);
    expect(matches([note], { note: null, merchant: "Cumple" })).toBe(false);
    expect(matches([merchant("a")], { merchant: null })).toBe(false);
    expect(matches([merchant("a")], { merchant: undefined })).toBe(false);
  });

  it("un texto sin letras ni números no se cumple con todo", () => {
    for (const operator of ["contains", "startsWith", "equals"] as const) {
      expect(matches([merchant(" *- ", operator)])).toBe(false);
      expect(matches([merchant("", operator)], { merchant: null })).toBe(false);
    }
  });

  it("importe: rango con los extremos dentro, abierto por un lado y solo en su moneda", () => {
    const amount = (minCents: number | null, maxCents: number | null, currency = "EUR"): RuleCondition => ({ field: "amount", minCents, maxCents, currency });
    expect(matches([amount(4_590, 4_590)])).toBe(true);
    expect(matches([amount(4_591, null)])).toBe(false);
    expect(matches([amount(null, 4_589)])).toBe(false);
    expect(matches([amount(1_000, null)])).toBe(true);
    expect(matches([amount(null, 5_000)])).toBe(true);
    expect(matches([amount(null, null)])).toBe(false);
    expect(matches([amount(1_000, 5_000, "USD")])).toBe(false);
  });

  it("tipo, cuenta y forma de pago", () => {
    expect(matches([{ field: "kind", value: "expense" }])).toBe(true);
    expect(matches([{ field: "kind", value: "income" }])).toBe(false);
    expect(matches([{ field: "account", value: "a1" }], { accountId: "a1" })).toBe(true);
    expect(matches([{ field: "account", value: "a1" }], { accountId: null })).toBe(false);
    expect(matches([{ field: "paymentMethod", value: "card" }], { paymentMethod: "card" })).toBe(true);
    expect(matches([{ field: "paymentMethod", value: "card" }])).toBe(false);
  });

  it("«todas» exige cada condición y «cualquiera», una", () => {
    const both: RuleCondition[] = [merchant("mercadona"), { field: "kind", value: "income" }];
    expect(matches(both)).toBe(false);
    expect(matches(both, {}, "any")).toBe(true);
    expect(matches([merchant("lidl"), { field: "kind", value: "income" }], {}, "any")).toBe(false);
  });

  it("sin condiciones o en pausa no se aplica nunca", () => {
    expect(matches([])).toBe(false);
    expect(matches([], {}, "any")).toBe(false);
    expect(applyRules([rule([merchant("mercadona")], { categoryId: "supermercado" }, { enabled: false })], draft())).toEqual({
      changes: {},
      by: { category: null, merchant: null, matched: [] },
    });
  });
});

describe("prioridad y acciones", () => {
  it("categoría y comercio los pone la primera que los tiene; las etiquetas se suman", () => {
    const low = rule([merchant("mercadona")], { categoryId: "ocio", merchant: "Mercadona", tagIds: ["b", "c"] }, { id: "low", position: 9 });
    const high = rule([merchant("mercadona")], { categoryId: "supermercado", tagIds: ["a", "b"] }, { id: "high", position: 1 });
    expect(applyRules([low, high], draft())).toEqual({
      changes: { categoryId: "supermercado", merchant: "Mercadona", tagIds: ["a", "b", "c"] },
      by: { category: "high", merchant: "low", matched: ["high", "low"] },
    });
  });

  it("con la misma posición manda la más nueva", () => {
    const old = rule([merchant("mercadona")], { categoryId: "ocio" }, { position: 0, createdAt: 1 });
    const recent = rule([merchant("mercadona")], { categoryId: "supermercado" }, { position: 0, createdAt: 2 });
    expect(applyRules([old, recent], draft()).changes.categoryId).toBe("supermercado");
  });

  it("no pone una categoría de gasto a un ingreso, pero sí el resto", () => {
    const r = rule([merchant("mercadona")], { categoryId: "supermercado", tagIds: ["a"] });
    expect(applyRules([r], draft({ kind: "income" })).changes).toEqual({ tagIds: ["a"] });
  });

  it("que una regla limpie el comercio no hace que otra deje de cumplirse", () => {
    const clean = rule([merchant("mercadona")], { merchant: "Súper" });
    const category = rule([merchant("mercadona")], { categoryId: "supermercado" });
    expect(applyRules([clean, category], draft()).changes).toEqual({ merchant: "Súper", categoryId: "supermercado" });
  });

  it("solo devuelve lo que cambia", () => {
    const r = rule([merchant("mercadona")], { categoryId: "supermercado", merchant: "MERCADONA, S.A. Málaga", tagIds: ["a"] });
    expect(applyRules([r], draft({ categoryId: "supermercado", tagIds: ["a", "z"] })).changes).toEqual({});
  });

  it("no toca lo elegido a mano", () => {
    const r = rule([merchant("mercadona")], { categoryId: "supermercado", merchant: "Mercadona", tagIds: ["a"] });
    expect(applyRules([r], draft({ categoryId: "ocio" }), { category: true }).changes).toEqual({ merchant: "Mercadona", tagIds: ["a"] });
    expect(applyRules([r], draft(), { merchant: true, tags: true }).changes).toEqual({ categoryId: "supermercado" });
    expect(applyRules([r], draft(), { category: true, merchant: true, tags: true }).changes).toEqual({});
  });

  it("respeta el tope de etiquetas conservando las que ya había", () => {
    const had = Array.from({ length: MAX_TAGS_PER_TRANSACTION - 1 }, (_, i) => `h${i}`);
    const r = rule([merchant("mercadona")], { tagIds: ["a", "b"] });
    expect(applyRules([r], draft({ tagIds: had })).changes.tagIds).toEqual([...had, "a"]);
  });

  it("no modifica ni las reglas ni el borrador", () => {
    const rules = Object.freeze([rule([merchant("mercadona")], { tagIds: ["b"] }), rule([merchant("mercadona")], { tagIds: ["a"] }, { position: -1 })]);
    const input = Object.freeze(draft({ tagIds: Object.freeze(["z"]) }));
    expect(applyRules(rules, input).changes.tagIds).toEqual(["z", "a", "b"]);
    expect(input.tagIds).toEqual(["z"]);
  });
});

describe("changesByRule", () => {
  const first = rule([merchant("mercadona")], { categoryId: "supermercado" }, { id: "first", position: 1 });
  const second = rule([{ field: "kind", value: "expense" }], { categoryId: "ocio", merchant: "X", tagIds: ["a"] }, { id: "second", position: 2 });
  const engine = createRuleEngine([second, first]);

  it("solo cuenta lo de esa regla y no pisa lo que pone otra que va antes", () => {
    expect(changesByRule(engine, first, draft({ categoryId: "otros-gastos" }))).toEqual({ categoryId: "supermercado" });
    expect(changesByRule(engine, second, draft({ categoryId: "otros-gastos" }))).toEqual({ merchant: "X", tagIds: ["a"] });
    expect(changesByRule(engine, second, draft({ categoryId: "otros-gastos", merchant: "Lidl" }))).toEqual({ categoryId: "ocio", merchant: "X", tagIds: ["a"] });
  });

  it("null si no se cumple o si ya está todo como dice la regla", () => {
    expect(changesByRule(engine, first, draft({ merchant: "Lidl" }))).toBeNull();
    expect(changesByRule(engine, first, draft({ categoryId: "supermercado" }))).toBeNull();
  });
});
