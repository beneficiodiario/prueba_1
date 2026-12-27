import type { PaymentMethod, RuleCondition, TransactionKind, TransactionRule } from "@/lib/db/schema";
import { foldText } from "@/lib/fold";
import { MAX_TAGS_PER_TRANSACTION } from "./limits";

/**
 * Motor de reglas: recibe las reglas de una persona y un borrador de movimiento, y devuelve lo que
 * cambian. Módulo puro (sin servidor ni navegador): lo usan el alta de movimientos, el formulario,
 * la aplicación a lo ya apuntado y la importación.
 *
 *   const label = createRuleEngine(rules);
 *   const { changes } = label(row, { category: true }); // la categoría la eligió la persona
 *   const labelled = { ...row, ...changes };
 *
 *  - Solo cuentan las reglas activas, por orden de prioridad (`position`).
 *  - Categoría y comercio: los pone la primera regla que se cumple y los tiene. Una categoría de
 *    gasto nunca se pone a un ingreso, ni al revés.
 *  - Etiquetas: se suman las de todas las reglas que se cumplen a las que ya llevara.
 *  - Todas las condiciones miran el movimiento original: que una regla cambie el nombre del
 *    comercio no hace que otra deje de cumplirse.
 *  - Lo que la persona ha elegido a mano (`chosen`) no se toca.
 */

/** Lo que las reglas miran de un movimiento. */
export interface RuleDraft {
  kind: TransactionKind;
  amountCents: number;
  currency: string;
  merchant?: string | null;
  note?: string | null;
  accountId?: string | null;
  paymentMethod?: PaymentMethod | null;
  categoryId?: string | null;
  tagIds?: readonly string[];
}

/** Lo que la persona ha elegido a mano y ninguna regla puede cambiar. */
export interface ChosenByHand {
  category?: boolean;
  merchant?: boolean;
  tags?: boolean;
}

/** Solo lo que cambia: se puede repartir sobre el borrador (`{ ...draft, ...changes }`). */
export interface RuleChanges {
  categoryId?: string;
  merchant?: string;
  /** La lista completa: las que llevaba y las que se añaden. */
  tagIds?: string[];
}

export interface RuleOutcome {
  changes: RuleChanges;
  /** Reglas que mandan en cada cosa, cambie o no el movimiento. */
  by: {
    category: string | null;
    merchant: string | null;
    /** Todas las reglas que se cumplen, por prioridad. */
    matched: string[];
  };
}

export type RuleEngine = (draft: RuleDraft, chosen?: ChosenByHand) => RuleOutcome;

/** Texto para comparar: sin mayúsculas, tildes ni signos ("MERCADONA, S.A." → "mercadona s a"). */
export function ruleText(value: string | null | undefined): string {
  return foldText(value ?? "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

type Texts = Record<"merchant" | "note", string>;
type Test = (draft: RuleDraft, texts: Texts) => boolean;

function testFor(condition: RuleCondition): Test {
  switch (condition.field) {
    case "merchant":
    case "note": {
      const { field, operator } = condition;
      const wanted = ruleText(condition.value);
      // Sin letras ni números no hay nada que buscar: no puede cumplirse con todo.
      if (!wanted) return () => false;
      if (operator === "equals") return (_, texts) => texts[field] === wanted;
      if (operator === "startsWith") return (_, texts) => texts[field].startsWith(wanted);
      return (_, texts) => texts[field].includes(wanted);
    }
    case "amount": {
      const { minCents, maxCents, currency } = condition;
      if (minCents === null && maxCents === null) return () => false;
      return (draft) =>
        draft.currency === currency &&
        (minCents === null || draft.amountCents >= minCents) &&
        (maxCents === null || draft.amountCents <= maxCents);
    }
    case "kind":
      return (draft) => draft.kind === condition.value;
    case "account":
      return (draft) => draft.accountId === condition.value;
    case "paymentMethod":
      return (draft) => draft.paymentMethod === condition.value;
  }
}

/** Reglas por prioridad: la primera de la lista es la que manda. */
export function byPriority<T extends Pick<TransactionRule, "id" | "position" | "createdAt">>(rules: readonly T[]): T[] {
  return [...rules].sort((a, b) => a.position - b.position || b.createdAt - a.createdAt || (a.id < b.id ? -1 : 1));
}

/** Prepara las reglas una vez para pasarlas por muchos movimientos. */
export function createRuleEngine(rules: readonly TransactionRule[]): RuleEngine {
  const ready = byPriority(rules.filter((rule) => rule.enabled && rule.conditions.length > 0)).map((rule) => ({
    rule,
    tests: rule.conditions.map(testFor),
  }));

  return (draft, chosen = {}) => {
    const texts: Texts = { merchant: ruleText(draft.merchant), note: ruleText(draft.note) };
    const matched = ready
      .filter(({ rule, tests }) => (rule.match === "all" ? tests.every((test) => test(draft, texts)) : tests.some((test) => test(draft, texts))))
      .map(({ rule }) => rule);

    const changes: RuleChanges = {};
    const category = chosen.category ? undefined : matched.find((r) => r.actions.categoryId && r.actions.categoryKind === draft.kind);
    if (category?.actions.categoryId && category.actions.categoryId !== draft.categoryId) changes.categoryId = category.actions.categoryId;

    const merchant = chosen.merchant ? undefined : matched.find((r) => r.actions.merchant);
    if (merchant?.actions.merchant && merchant.actions.merchant !== draft.merchant) changes.merchant = merchant.actions.merchant;

    if (!chosen.tags) {
      const had = draft.tagIds ?? [];
      const tagIds = addTags(had, matched.flatMap((r) => r.actions.tagIds));
      if (tagIds.length > had.length) changes.tagIds = tagIds;
    }
    return { changes, by: { category: category?.id ?? null, merchant: merchant?.id ?? null, matched: matched.map((r) => r.id) } };
  };
}

/** Un solo movimiento. Para varios, `createRuleEngine` prepara las reglas una sola vez. */
export function applyRules(rules: readonly TransactionRule[], draft: RuleDraft, chosen?: ChosenByHand): RuleOutcome {
  return createRuleEngine(rules)(draft, chosen);
}

/** Suma etiquetas sin repetir y sin pasar del máximo por movimiento: antes las que ya tenía. */
export function addTags(current: readonly string[], added: readonly string[]): string[] {
  const out = new Set(current);
  for (const id of added) {
    if (out.size >= MAX_TAGS_PER_TRANSACTION) break;
    out.add(id);
  }
  return [...out];
}

/**
 * Lo que UNA regla cambia en un movimiento que ya existe, respetando la prioridad: si en él manda
 * otra regla que va antes, esa categoría o ese comercio no se tocan. Null si no cambia nada.
 */
export function changesByRule(engine: RuleEngine, rule: Pick<TransactionRule, "id" | "actions">, draft: RuleDraft): RuleChanges | null {
  const { changes, by } = engine(draft);
  if (!by.matched.includes(rule.id)) return null;
  const mine: RuleChanges = {};
  if (changes.categoryId && by.category === rule.id) mine.categoryId = changes.categoryId;
  if (changes.merchant && by.merchant === rule.id) mine.merchant = changes.merchant;
  const had = draft.tagIds ?? [];
  const tagIds = addTags(had, rule.actions.tagIds);
  if (tagIds.length > had.length) mine.tagIds = tagIds;
  return Object.keys(mine).length > 0 ? mine : null;
}
