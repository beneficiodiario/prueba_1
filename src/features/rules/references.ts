import type { RuleActions, TransactionRule } from "@/lib/db/schema";

/** Qué pasa con una regla cuando desaparece algo que ponía (una categoría o una etiqueta). Módulo puro. */

export function hasActions({ categoryId, tagIds, merchant }: RuleActions): boolean {
  return Boolean(categoryId || merchant || tagIds.length > 0);
}

/** Sin nada que poner, la regla se queda en pausa hasta que se edite. */
function withActions(rule: TransactionRule, actions: RuleActions, now: number): TransactionRule {
  return { ...rule, actions, enabled: rule.enabled && hasActions(actions), updatedAt: now };
}

/** Reglas que ponían esa categoría, ya sin ella. Las demás no salen. */
export function rulesWithoutCategory(rules: readonly TransactionRule[], categoryId: string, now: number): TransactionRule[] {
  return rules
    .filter((rule) => rule.actions.categoryId === categoryId)
    .map((rule) => withActions(rule, { ...rule.actions, categoryId: null, categoryKind: null }, now));
}

/** Reglas que ponían esa etiqueta, ya sin ella (o con `into` en su lugar). Las demás no salen. */
export function rulesWithoutTag(rules: readonly TransactionRule[], tagId: string, now: number, into?: string): TransactionRule[] {
  return rules
    .filter((rule) => rule.actions.tagIds.includes(tagId))
    .map((rule) => withActions(rule, { ...rule.actions, tagIds: replaceTag(rule.actions.tagIds, tagId, into) }, now));
}

/** Quita una etiqueta de la lista, o la cambia por otra sin repetirla. */
export function replaceTag(tagIds: readonly string[], tagId: string, into?: string): string[] {
  return [...new Set(tagIds.flatMap((id) => (id !== tagId ? [id] : into ? [into] : [])))];
}
