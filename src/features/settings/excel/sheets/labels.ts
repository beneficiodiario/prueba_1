import { describeActions, describeConditions, ruleTitle, type RuleContext } from "@/features/rules/describe";
import { balance } from "@/features/splits/calc";
import type { TransactionKind } from "@/lib/db/schema";
import { date, instant, integer, money, text, yesNo } from "../cells";
import { defineSheet, type BookContext } from "../sheet";

/** Gastos divididos, categorías, presupuestos, etiquetas y reglas. */

export const splits = defineSheet({
  id: "splits",
  name: { es: "Gastos divididos", en: "Split expenses" },
  tables: ["splits"],
  rows: ({ data }) => data.splits.map((split) => ({ ...split, ...balance(split) })),
  date: (split) => split.date,
  columns: [
    { title: { es: "Fecha", en: "Date" }, cell: (s) => date(s.date) },
    { title: { es: "Gasto", en: "Expense" }, cell: (s) => text(s.title) },
    { title: { es: "Total", en: "Total" }, cell: (s) => money(s.totalCents, s.currency) },
    { title: { es: "Tu parte", en: "Your share" }, cell: (s) => money(s.myShareCents, s.currency) },
    { title: { es: "Te han pagado", en: "Paid back" }, cell: (s) => money(s.collectedCents, s.currency) },
    { title: { es: "Te deben", en: "Owed to you" }, cell: (s) => money(s.owedCents, s.currency) },
    { title: { es: "Moneda", en: "Currency" }, cell: (s) => text(s.currency) },
    { title: { es: "Categoría", en: "Category" }, optional: true, cell: (s, ctx) => (s.categoryId ? ctx.category(s.categoryId) : null) },
    { title: { es: "Cuenta", en: "Account" }, optional: true, cell: (s, ctx) => ctx.account(s.accountId) },
    { title: { es: "Nota", en: "Note" }, optional: true, cell: (s) => text(s.note) },
  ],
});

export const splitShares = defineSheet({
  id: "splitShares",
  name: { es: "Partes de cada persona", en: "Each person's share" },
  tables: ["splits"],
  rows: ({ data }) => data.splits.flatMap((split) => split.participants.map((person) => ({ split, person }))),
  date: ({ split }) => split.date,
  columns: [
    { title: { es: "Fecha", en: "Date" }, cell: ({ split }) => date(split.date) },
    { title: { es: "Gasto", en: "Expense" }, cell: ({ split }) => text(split.title) },
    { title: { es: "Persona", en: "Person" }, cell: ({ person }, { i18n: { t } }) => text(person.isMe ? t("Tú", "You") : person.name) },
    { title: { es: "Su parte", en: "Share" }, cell: ({ split, person }) => money(person.shareCents, split.currency) },
    { title: { es: "Moneda", en: "Currency" }, cell: ({ split }) => text(split.currency) },
    { title: { es: "Pagado", en: "Paid" }, cell: ({ person }, { i18n }) => yesNo(person.paid, i18n.t) },
    { title: { es: "Pagado el", en: "Paid on" }, optional: true, cell: ({ person }) => instant(person.paidAt) },
  ],
});

const kindName = (kind: TransactionKind, { i18n: { t } }: BookContext) => text(kind === "income" ? t("Ingreso", "Income") : t("Gasto", "Expense"));

export const categories = defineSheet({
  id: "categories",
  name: { es: "Categorías propias", en: "Your categories" },
  tables: ["categories"],
  rows: ({ data }) => data.categories,
  columns: [
    { title: { es: "Categoría", en: "Category" }, cell: (c) => text(c.name) },
    { title: { es: "Tipo", en: "Type" }, cell: (c, ctx) => kindName(c.kind, ctx) },
    { title: { es: "Movimientos", en: "Transactions" }, cell: (c, { data }) => integer(data.transactions.filter((tx) => tx.categoryId === c.id).length) },
    { title: { es: "Creada", en: "Created" }, cell: (c) => instant(c.createdAt) },
  ],
});

export const budgets = defineSheet({
  id: "budgets",
  name: { es: "Presupuestos", en: "Budgets" },
  tables: ["budgets"],
  rows: ({ data }) => data.budgets,
  columns: [
    { title: { es: "Categoría", en: "Category" }, cell: (b, ctx) => ctx.category(b.categoryId) },
    { title: { es: "Límite al mes", en: "Monthly limit" }, cell: (b) => money(b.monthlyLimitCents, b.currency) },
    { title: { es: "Moneda", en: "Currency" }, cell: (b) => text(b.currency) },
  ],
});

export const tags = defineSheet({
  id: "tags",
  name: { es: "Etiquetas", en: "Tags" },
  tables: ["tags"],
  rows: ({ data }) => data.tags,
  columns: [
    { title: { es: "Etiqueta", en: "Tag" }, cell: (tag) => text(tag.name) },
    { title: { es: "Movimientos", en: "Transactions" }, cell: (tag, { data }) => integer(data.transactions.filter((tx) => tx.tagIds?.includes(tag.id)).length) },
    { title: { es: "Creada", en: "Created" }, cell: (tag) => instant(tag.createdAt) },
  ],
});

const ruleContext = ({ data, categories }: BookContext): RuleContext => ({ categories, tags: data.tags, accounts: data.accounts });

export const rules = defineSheet({
  id: "rules",
  name: { es: "Reglas", en: "Rules" },
  tables: ["rules"],
  rows: ({ data }) => data.rules.map((rule, i) => ({ ...rule, order: i + 1 })),
  columns: [
    { title: { es: "Orden", en: "Order" }, cell: (rule) => integer(rule.order) },
    { title: { es: "Regla", en: "Rule" }, cell: (rule, ctx) => text(ruleTitle(rule, ruleContext(ctx), ctx.i18n)) },
    { title: { es: "Encendida", en: "On" }, cell: (rule, { i18n }) => yesNo(rule.enabled, i18n.t) },
    { title: { es: "Cuándo", en: "When" }, cell: (rule, ctx) => text(describeConditions(rule, ruleContext(ctx), ctx.i18n)) },
    { title: { es: "Qué pone", en: "What it sets" }, cell: (rule, ctx) => text(describeActions(rule, ruleContext(ctx), ctx.i18n).join(", ")) },
  ],
});
