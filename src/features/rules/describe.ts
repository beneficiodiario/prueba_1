import { categoryName, paymentMethodName, type Category } from "@/lib/categories";
import type { MoneyAccount, RuleCondition, RuleTextOperator, TransactionRule } from "@/lib/db/schema";
import type { I18n } from "@/lib/i18n";
import { formatMoney } from "@/lib/money";
import type { TagOption } from "./types";

/** Cuenta con palabras lo que hace una regla. Módulo puro: lo usan la página y el servidor. */

export interface RuleContext {
  categories: readonly Category[];
  tags: readonly TagOption[];
  accounts: readonly Pick<MoneyAccount, "id" | "name">[];
}

export const TEXT_OPERATORS: readonly { id: RuleTextOperator; es: string; en: string }[] = [
  { id: "contains", es: "contiene", en: "contains" },
  { id: "equals", es: "es igual a", en: "is exactly" },
  { id: "startsWith", es: "empieza por", en: "starts with" },
];

const quote = (text: string, { t }: I18n) => t(`«${text}»`, `“${text}”`);

function amountRange({ minCents, maxCents, currency }: Extract<RuleCondition, { field: "amount" }>, { t, locale }: I18n): string {
  const money = (cents: number) => formatMoney(cents, currency, { locale });
  if (minCents === null) return maxCents === null ? "" : t(`hasta ${money(maxCents)}`, `up to ${money(maxCents)}`);
  if (maxCents === null) return t(`desde ${money(minCents)}`, `from ${money(minCents)}`);
  return minCents === maxCents ? money(minCents) : t(`de ${money(minCents)} a ${money(maxCents)}`, `${money(minCents)} to ${money(maxCents)}`);
}

/** La cuenta de una condición, o null si ya no existe (esa condición no se cumple nunca). */
const accountName = (id: string, { accounts }: RuleContext) => accounts.find((a) => a.id === id)?.name ?? null;

/** "el comercio contiene «Mercadona»" */
export function describeCondition(condition: RuleCondition, ctx: RuleContext, i18n: I18n): string {
  const { t, lang } = i18n;
  switch (condition.field) {
    case "merchant":
    case "note": {
      const operator = TEXT_OPERATORS.find((o) => o.id === condition.operator) ?? TEXT_OPERATORS[0];
      const field = condition.field === "merchant" ? t("el comercio", "the merchant") : t("la nota", "the note");
      return `${field} ${t(operator.es, operator.en)} ${quote(condition.value, i18n)}`;
    }
    case "amount":
      return t(`el importe es ${amountRange(condition, i18n)}`, `the amount is ${amountRange(condition, i18n)}`);
    case "kind":
      return condition.value === "expense" ? t("es un gasto", "it's an expense") : t("es un ingreso", "it's income");
    case "account": {
      const name = accountName(condition.value, ctx);
      return name ? t(`la cuenta es ${name}`, `the account is ${name}`) : t("la cuenta es una que ya no existe", "the account is one that no longer exists");
    }
    case "paymentMethod":
      return t(`se paga con ${paymentMethodName(condition.value, lang)?.toLowerCase()}`, `it's paid by ${paymentMethodName(condition.value, lang)?.toLowerCase()}`);
  }
}

/** "Si el comercio contiene «Mercadona» y es un gasto" */
export function describeConditions(rule: Pick<TransactionRule, "conditions" | "match">, ctx: RuleContext, i18n: I18n): string {
  const { t } = i18n;
  const glue = rule.match === "all" ? t(" y ", " and ") : t(" o ", " or ");
  return `${t("Si", "If")} ${rule.conditions.map((c) => describeCondition(c, ctx, i18n)).join(glue)}`;
}

function shortCondition(condition: RuleCondition, ctx: RuleContext, i18n: I18n): string {
  const { t, lang } = i18n;
  switch (condition.field) {
    case "merchant":
    case "note":
      return condition.value;
    case "amount": {
      const range = amountRange(condition, i18n);
      return range.charAt(0).toUpperCase() + range.slice(1);
    }
    case "kind":
      return condition.value === "expense" ? t("Gastos", "Expenses") : t("Ingresos", "Income");
    case "account":
      return accountName(condition.value, ctx) ?? t("Cuenta eliminada", "Deleted account");
    case "paymentMethod":
      return paymentMethodName(condition.value, lang) ?? condition.value;
  }
}

/** Lo que pone, en corto: ["Supermercado", "Casa", "«Mercadona»"]. */
export function describeActions(rule: Pick<TransactionRule, "actions">, ctx: RuleContext, i18n: I18n): string[] {
  const { categoryId, tagIds, merchant } = rule.actions;
  const category = categoryId ? ctx.categories.find((c) => c.id === categoryId) : undefined;
  return [
    ...(category ? [categoryName(category, i18n.lang)] : []),
    ...ctx.tags.filter((tag) => tagIds.includes(tag.id)).map((tag) => tag.name),
    ...(merchant ? [quote(merchant, i18n)] : []),
  ];
}

/** Nombre de la regla o, si no se le ha puesto, su resumen: "Mercadona → Supermercado". */
export function ruleTitle(rule: Pick<TransactionRule, "name" | "conditions" | "match" | "actions">, ctx: RuleContext, i18n: I18n): string {
  if (rule.name) return rule.name;
  const when = rule.conditions.map((c) => shortCondition(c, ctx, i18n)).join(rule.match === "all" ? " + " : " / ");
  const then = describeActions(rule, ctx, i18n).join(", ");
  return then ? `${when} → ${then}` : when;
}

/** Por qué la regla no está haciendo nada, o null si está bien. */
export function ruleProblem(rule: Pick<TransactionRule, "conditions" | "match" | "actions">, ctx: RuleContext, i18n: I18n): string | null {
  const { t } = i18n;
  if (describeActions(rule, ctx, i18n).length === 0) return t("Lo que ponía ya no existe. Edítala para volver a usarla.", "What it used to set no longer exists. Edit it to use it again.");
  const broken = rule.conditions.filter((c) => c.field === "account" && accountName(c.value, ctx) === null).length;
  if (broken > 0 && (rule.match === "all" || broken === rule.conditions.length)) {
    return t("La cuenta que mira ya no existe, así que no se cumple nunca.", "The account it checks no longer exists, so it never applies.");
  }
  return null;
}
