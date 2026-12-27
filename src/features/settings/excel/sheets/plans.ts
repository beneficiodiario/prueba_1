import { buildGoalViews, type GoalView } from "@/features/goals/calc";
import { ownShare, ownValues, propertyKind, rentalSummary, type PropertyView } from "@/features/property/calc";
import { findRegion } from "@/features/property/regions";
import { chargeAmount, isFinished, isIncome, nextCharge, recurringKind } from "@/features/recurring/calc";
import { everyLabel } from "@/features/recurring/labels";
import { frequencyOf } from "@/features/recurring/schedule";
import type { PropertyRental } from "@/lib/db/schema";
import { date, instant, money, percent, text, yes, yesNo } from "../cells";
import { defineSheet, type Column } from "../sheet";
import { signed } from "./money";

/** Recurrentes, objetivos e inmuebles con sus deudas. */

export const recurring = defineSheet({
  id: "recurring",
  name: { es: "Recurrentes", en: "Recurring" },
  tables: ["recurring"],
  rows: ({ data }) => data.recurring.map((row) => ({ ...row, flow: isIncome(row) ? ("income" as const) : ("expense" as const) })),
  columns: [
    { title: { es: "Nombre", en: "Name" }, cell: (r) => text(r.name) },
    { title: { es: "Tipo", en: "Type" }, cell: (r, { i18n }) => text(recurringKind(r.kind).label[i18n.lang]) },
    { title: { es: "Importe", en: "Amount" }, cell: (r) => money(signed(chargeAmount(r), r.flow), r.currency) },
    { title: { es: "Cada cuánto", en: "How often" }, cell: (r, { i18n }) => text(everyLabel(frequencyOf(r), i18n.t)) },
    { title: { es: "Al mes", en: "Per month" }, cell: (r) => money(signed(r.monthlyCents, r.flow), r.currency) },
    { title: { es: "Queda por pagar", en: "Left to pay" }, optional: true, cell: (r) => money(r.pendingCents, r.currency) },
    { title: { es: "Moneda", en: "Currency" }, cell: (r) => text(r.currency) },
    { title: { es: "Interés anual", en: "Annual interest" }, optional: true, cell: (r) => percent(r.annualRate) },
    {
      title: { es: "Estado", en: "Status" },
      cell: (r, { today, i18n: { t } }) => text(isFinished(r, today) ? t("Terminado", "Finished") : r.pausedOn ? t("En pausa", "Paused") : t("Activo", "Active")),
    },
    { title: { es: "Próxima vez", en: "Next one" }, cell: (r, { today }) => (r.pausedOn ? null : date(nextCharge(r, today))) },
    { title: { es: "Desde", en: "From" }, cell: (r) => date(r.startDate) },
    { title: { es: "Hasta", en: "Until" }, cell: (r) => date(r.endDate) },
    { title: { es: "Categoría", en: "Category" }, cell: (r, ctx) => ctx.category(r.categoryId, r.flow) },
    { title: { es: "Cuenta", en: "Account" }, optional: true, cell: (r, ctx) => ctx.account(r.accountId) },
    { title: { es: "Se apunta solo", en: "Added automatically" }, cell: (r, { i18n }) => yesNo(r.mode === "auto", i18n.t) },
    { title: { es: "Nota", en: "Note" }, optional: true, cell: (r) => text(r.note) },
  ],
});

export const goals = defineSheet<GoalView>({
  id: "goals",
  name: { es: "Objetivos", en: "Goals" },
  tables: ["goals"],
  rows: ({ data, today }) => buildGoalViews(data.goals, data, today),
  columns: [
    { title: { es: "Objetivo", en: "Goal" }, cell: (g) => text(g.name) },
    { title: { es: "Quieres juntar", en: "Target" }, cell: (g) => money(g.targetCents, g.currency) },
    { title: { es: "Ahorrado hoy", en: "Saved today" }, cell: (g) => money(g.progress?.savedCents, g.currency) },
    { title: { es: "Falta", en: "Still to go" }, cell: (g) => money(g.progress?.missingCents, g.currency) },
    { title: { es: "Moneda", en: "Currency" }, cell: (g) => text(g.currency) },
    { title: { es: "Conseguido", en: "Progress" }, cell: (g) => percent(g.progress && g.progress.percent / 100) },
    { title: { es: "Fecha límite", en: "Deadline" }, cell: (g) => date(g.deadline) },
    {
      title: { es: "De dónde sale", en: "Where it comes from" },
      cell: ({ source }, { i18n: { t } }) =>
        text(source.kind === "account" ? source.account.name : source.kind === "manual" ? t("Aportaciones a mano", "Contributions by hand") : t("Cuenta eliminada", "Deleted account")),
    },
    {
      title: { es: "Estado", en: "Status" },
      cell: (g, { i18n: { t } }) => text(g.archivedAt !== null ? t("Archivado", "Archived") : g.progress?.reached ? t("Conseguido", "Reached") : t("En marcha", "In progress")),
    },
    { title: { es: "Creado", en: "Created" }, cell: (g) => instant(g.createdAt) },
  ],
});

export const contributions = defineSheet({
  id: "contributions",
  name: { es: "Aportaciones", en: "Contributions" },
  tables: ["goals"],
  rows: ({ data }) => data.goals.flatMap((goal) => goal.contributions.map((c) => ({ ...c, goal }))).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt),
  date: (row) => row.date,
  columns: [
    { title: { es: "Fecha", en: "Date" }, cell: (row) => date(row.date) },
    { title: { es: "Objetivo", en: "Goal" }, cell: (row) => text(row.goal.name) },
    { title: { es: "Importe", en: "Amount" }, cell: (row) => money(row.amountCents, row.goal.currency) },
    { title: { es: "Moneda", en: "Currency" }, cell: (row) => text(row.goal.currency) },
    { title: { es: "Nota", en: "Note" }, optional: true, cell: (row) => text(row.note) },
  ],
});

const rentalColumn = (es: string, en: string, field: keyof PropertyRental): Column<PropertyView> => ({
  title: { es, en },
  optional: true,
  cell: ({ property }) => (property.rental ? money(property.rental[field], property.currency) : null),
});

export const properties = defineSheet<PropertyView>({
  id: "properties",
  name: { es: "Inmuebles y deudas", en: "Property and debts" },
  tables: ["properties"],
  rows: ({ data }) => data.properties,
  columns: [
    { title: { es: "Inmueble", en: "Property" }, cell: ({ property }) => text(property.name) },
    { title: { es: "Tipo", en: "Type" }, cell: ({ property }, { i18n }) => text(propertyKind(property.kind).label[i18n.lang]) },
    { title: { es: "Comunidad", en: "Region" }, optional: true, cell: ({ property }, { i18n }) => text(findRegion(property.region)?.label[i18n.lang]) },
    { title: { es: "Comprado el", en: "Bought on" }, cell: ({ property }) => date(property.purchaseDate) },
    { title: { es: "Precio de compra", en: "Purchase price" }, cell: ({ property }) => money(property.purchaseCents, property.currency) },
    { title: { es: "Gastos de compra", en: "Purchase costs" }, cell: ({ property }) => money(property.purchaseCostsCents, property.currency) },
    { title: { es: "Valor hoy", en: "Value today" }, cell: ({ property, valueCents }) => money(valueCents, property.currency) },
    { title: { es: "Tu porcentaje", en: "Your percentage" }, cell: ({ property }) => percent(property.ownershipPercent / 100) },
    { title: { es: "Tu parte del valor", en: "Your share of the value" }, cell: ({ property, ownValueCents }) => money(ownValueCents, property.currency) },
    { title: { es: "Deuda pendiente", en: "Debt left" }, optional: true, cell: ({ property, debt }) => (debt && !debt.unknown ? money(debt.pendingCents, property.currency) : null) },
    { title: { es: "Tu parte de la deuda", en: "Your share of the debt" }, optional: true, cell: ({ property, debt }) => (debt && !debt.unknown ? money(debt.ownCents, property.currency) : null) },
    { title: { es: "Tuyo ya", en: "Your equity" }, cell: ({ property, equityCents }) => money(equityCents, property.currency) },
    { title: { es: "Moneda", en: "Currency" }, cell: ({ property }) => text(property.currency) },
    { title: { es: "Hipoteca", en: "Mortgage" }, optional: true, cell: ({ debt }, { i18n: { t } }) => (debt ? text(debt.name ?? t("Apuntada en el inmueble", "Added on the property")) : null) },
    { title: { es: "Cuota al mes", en: "Monthly payment" }, optional: true, cell: ({ property, debt }) => money(debt?.monthlyCents, property.currency) },
    { title: { es: "Termina", en: "Ends" }, optional: true, cell: ({ debt }) => date(debt?.endDate) },
    { title: { es: "Valor estimado con el INE", en: "Estimated with the INE index" }, optional: true, cell: ({ value }, { i18n }) => yes(value.estimatedTo !== null, i18n.t) },
    rentalColumn("Alquiler al mes", "Monthly rent", "monthlyRentCents"),
    rentalColumn("Gastos de comunidad al mes", "Monthly community fees", "communityMonthlyCents"),
    rentalColumn("IBI al año", "Yearly property tax", "ibiYearlyCents"),
    rentalColumn("Seguro al año", "Yearly insurance", "insuranceYearlyCents"),
    rentalColumn("Reparaciones al año", "Yearly repairs", "repairsYearlyCents"),
    {
      title: { es: "Alquiler neto al año", en: "Yearly net rent" },
      optional: true,
      cell: ({ property }) => (property.rental ? money(rentalSummary(property.rental, property).yearlyNetCents, property.currency) : null),
    },
  ],
});

export const valuations = defineSheet({
  id: "valuations",
  name: { es: "Valor de los inmuebles", en: "Property values" },
  tables: ["properties"],
  // Solo lo que ha puesto la persona. Con la compra por único dato, ya lo dice la hoja de inmuebles.
  rows: ({ data }) => data.properties.flatMap(({ property }) => (property.valuations.length > 0 ? ownValues(property).map((point) => ({ ...point, property })) : [])),
  date: (row) => row.date,
  columns: [
    { title: { es: "Fecha", en: "Date" }, cell: (row) => date(row.date) },
    { title: { es: "Inmueble", en: "Property" }, cell: (row) => text(row.property.name) },
    { title: { es: "Valor", en: "Value" }, cell: (row) => money(row.valueCents, row.property.currency) },
    { title: { es: "Tu parte", en: "Your share" }, cell: (row) => money(ownShare(row.valueCents, row.property.ownershipPercent), row.property.currency) },
    { title: { es: "Moneda", en: "Currency" }, cell: (row) => text(row.property.currency) },
  ],
});
