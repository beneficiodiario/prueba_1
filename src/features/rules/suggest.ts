import { merchantKey } from "@/features/transactions/import/match";
import type { Transaction, TransactionKind, TransactionRule } from "@/lib/db/schema";
import { FALLBACK_CATEGORY } from "@/lib/categories";
import { applyRules, ruleText } from "./apply";

/** Regla que se ofrece a partir de un movimiento: «los de este comercio, a esta categoría». Módulo puro. */

/** Con nombres muy cortos ("Dia", "BP"), «contiene» se cumpliría con media lista ("Mediamarkt"). */
const MIN_CONTAINS = 4;

export type RuleDraftInput = Pick<TransactionRule, "name" | "match" | "conditions" | "actions">;

/**
 * Condición para reconocer ese comercio la próxima vez. De un apunte del banco se quita lo que
 * cambia de una compra a otra: "COMPRA TARJ. 5402XXXXXXXX1234 MERCADONA VALENCIA" → «mercadona valencia».
 */
export function merchantCondition(merchant: string): TransactionRule["conditions"][number] {
  const text = ruleText(merchant);
  const key = merchantKey(merchant);
  const value = /\d/.test(text) && key && text.includes(key) ? key : merchant.trim();
  return { field: "merchant", operator: ruleText(value).length < MIN_CONTAINS ? "equals" : "contains", value };
}

export function ruleFromTransaction(tx: Pick<Transaction, "kind" | "merchant" | "categoryId">): RuleDraftInput | null {
  if (!tx.merchant || !ruleText(tx.merchant)) return null;
  return {
    name: "",
    match: "all",
    conditions: [merchantCondition(tx.merchant)],
    actions: { categoryId: tx.categoryId, categoryKind: tx.kind, tagIds: [], merchant: null },
  };
}

/** ¿Merece la pena ofrecer la regla al cambiar la categoría de este movimiento? */
export function shouldOfferRule(
  before: Pick<Transaction, "categoryId">,
  after: { kind: TransactionKind; categoryId: string; merchant: string | null; amountCents: number; currency: string },
  rules: readonly TransactionRule[] = [],
): boolean {
  if (before.categoryId === after.categoryId || after.categoryId === FALLBACK_CATEGORY[after.kind]) return false;
  if (!ruleText(after.merchant)) return false;
  // Si ya hay una regla que se la pone, no hace falta otra.
  const { by, changes } = applyRules(rules, after);
  return by.category === null || changes.categoryId !== undefined;
}
