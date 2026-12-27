import { describe, expect, it } from "vitest";
import type { TransactionRule } from "@/lib/db/schema";
import { DEFAULT_CATEGORIES } from "@/lib/categories";
import { i18nFor } from "@/lib/i18n";
import { applyRules } from "./apply";
import { describeConditions, ruleProblem, ruleTitle } from "./describe";
import { merchantCondition, ruleFromTransaction, shouldOfferRule } from "./suggest";

const asRule = (input: Pick<TransactionRule, "name" | "match" | "conditions" | "actions">): TransactionRule => ({
  ...input,
  id: "r",
  userId: "u",
  enabled: true,
  position: 0,
  createdAt: 0,
  updatedAt: 0,
});
const tx = { kind: "expense" as const, amountCents: 1_000, currency: "EUR", merchant: "Mercadona", categoryId: "supermercado" };

describe("regla a partir de un movimiento", () => {
  it("deja el nombre como está si es limpio y quita los números de un apunte del banco", () => {
    expect(merchantCondition("Mercadona")).toEqual({ field: "merchant", operator: "contains", value: "Mercadona" });
    expect(merchantCondition("COMPRA TARJ. 5402XXXXXXXX1234 MERCADONA VALENCIA")).toEqual({ field: "merchant", operator: "contains", value: "mercadona valencia" });
  });

  it("con nombres muy cortos pide que sea igual: «Dia» no es «Mediamarkt»", () => {
    expect(merchantCondition("Dia")).toEqual({ field: "merchant", operator: "equals", value: "Dia" });
  });

  it.each(["Mercadona", "Dia", "COMPRA TARJ. 5402XXXXXXXX1234 MERCADONA VALENCIA", "Bar 42 de Pepe 7", "H&M", "Café Ñandú 2", "O2", "24/7"])(
    "la regla que sale de «%s» se cumple con ese mismo movimiento",
    (merchant) => {
      const input = ruleFromTransaction({ ...tx, merchant });
      expect(input).not.toBeNull();
      expect(applyRules([asRule(input!)], { ...tx, merchant, categoryId: null }).changes).toEqual({ categoryId: "supermercado" });
    },
  );

  it("sin comercio no hay regla que proponer", () => {
    expect(ruleFromTransaction({ ...tx, merchant: null })).toBeNull();
    expect(ruleFromTransaction({ ...tx, merchant: "***" })).toBeNull();
  });

  it("se ofrece al cambiar la categoría, salvo que no aporte nada", () => {
    const before = { categoryId: "otros-gastos" };
    expect(shouldOfferRule(before, tx)).toBe(true);
    expect(shouldOfferRule({ categoryId: "supermercado" }, tx)).toBe(false);
    expect(shouldOfferRule(before, { ...tx, merchant: null })).toBe(false);
    expect(shouldOfferRule({ categoryId: "ocio" }, { ...tx, categoryId: "otros-gastos" })).toBe(false);
    const same = asRule(ruleFromTransaction(tx)!);
    expect(shouldOfferRule(before, tx, [same])).toBe(false);
    // Ya hay una, pero pone otra categoría: la nueva irá antes.
    expect(shouldOfferRule(before, { ...tx, categoryId: "ocio" }, [same])).toBe(true);
  });
});

describe("resumen de una regla", () => {
  const ctx = { categories: DEFAULT_CATEGORIES, tags: [{ id: "t", name: "Casa", color: "#0ea5e9" }], accounts: [{ id: "a", name: "Nómina" }] };

  it("cuenta lo que hace en los dos idiomas", () => {
    const rule = asRule({
      name: "",
      match: "all",
      conditions: [
        { field: "merchant", operator: "contains", value: "Mercadona" },
        { field: "account", value: "a" },
      ],
      actions: { categoryId: "supermercado", categoryKind: "expense", tagIds: ["t"], merchant: null },
    });
    expect(ruleTitle(rule, ctx, i18nFor("es"))).toBe("Mercadona + Nómina → Supermercado, Casa");
    expect(describeConditions(rule, ctx, i18nFor("es"))).toBe("Si el comercio contiene «Mercadona» y la cuenta es Nómina");
    expect(describeConditions({ ...rule, match: "any" }, ctx, i18nFor("en"))).toBe("If the merchant contains “Mercadona” or the account is Nómina");
    expect(ruleTitle({ ...rule, name: "La compra" }, ctx, i18nFor("es"))).toBe("La compra");
  });

  it("avisa si ya no hace nada", () => {
    const base = asRule(ruleFromTransaction(tx)!);
    const es = i18nFor("es");
    expect(ruleProblem(base, ctx, es)).toBeNull();
    expect(ruleProblem({ ...base, actions: { ...base.actions, categoryId: null } }, ctx, es)).toContain("ya no existe");
    const gone = { ...base, conditions: [...base.conditions, { field: "account" as const, value: "borrada" }] };
    expect(ruleProblem(gone, ctx, es)).toContain("cuenta");
    expect(ruleProblem({ ...gone, match: "any" }, ctx, es)).toBeNull();
  });
});
