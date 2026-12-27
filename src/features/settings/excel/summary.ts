import type { CashflowSummary } from "@/features/transactions/queries";
import type { Transaction } from "@/lib/db/schema";
import { formatDate } from "@/lib/dates";
import { date, instant, integer, money, text, type Cell } from "./cells";
import type { BookContext, Period, SheetDef } from "./sheet";
import type { SheetData } from "./workbook";

/** La primera hoja: qué cubre el archivo, cuánto suma y qué hay en cada hoja. Módulo puro. */

export interface SummaryInput {
  title: string;
  generatedAt: Date;
  /** Movimientos que salen en el archivo. */
  transactions: readonly Transaction[];
  /** Lo que suman en la moneda base, como en la app. */
  total: CashflowSummary;
  sheets: readonly { def: SheetDef; data: SheetData }[];
  /** Filtros puestos al exportar solo lo que se ve: nombre y valor. */
  filters?: readonly (readonly [string, string])[];
}

export function periodLabel(period: Period | null, { i18n: { t, locale } }: Pick<BookContext, "i18n">): string {
  if (!period) return t("Todo el historial", "All time");
  const { from, to } = period;
  const year = from.slice(0, 4);
  if (from === `${year}-01-01` && to === `${year}-12-31`) return t(`Año ${year}`, `Year ${year}`);
  const [start, end] = [from, to].map((d) => formatDate(d, "medium", locale));
  return from === to ? start : t(`Del ${start} al ${end}`, `${start} to ${end}`);
}

function totalsByCurrency(transactions: readonly Transaction[]) {
  const totals = new Map<string, { income: number; expense: number; count: number }>();
  for (const { currency, kind, amountCents } of transactions) {
    const total = totals.get(currency) ?? { income: 0, expense: 0, count: 0 };
    total[kind] += amountCents;
    total.count += 1;
    totals.set(currency, total);
  }
  return [...totals].sort(([, a], [, b]) => b.count - a.count);
}

export function buildSummary(ctx: BookContext, { title, generatedAt, transactions, total, sheets, filters }: SummaryInput): SheetData {
  const { period, data, i18n } = ctx;
  const { t } = i18n;
  const base = data.baseCurrency;
  const rows: Cell[][] = [];
  const bold: number[] = [];
  const loose: number[] = [];
  const add = (...cells: Cell[]) => void rows.push(cells);
  const heading = (...titles: string[]) => {
    if (rows.length > 0) add();
    bold.push(rows.length);
    add(...titles.map((title) => text(title)));
  };

  loose.push(0);
  heading(title);
  add(text(t("Periodo", "Period")), text(periodLabel(period, ctx)));
  if (period) {
    add(text(t("Desde", "From")), date(period.from));
    add(text(t("Hasta", "To")), date(period.to));
  }
  add(text(t("Generado", "Created")), instant(generatedAt.getTime()));
  for (const [name, value] of filters ?? []) add(text(name), text(value));

  if (transactions.length > 0) {
    heading(t("Movimientos", "Transactions"), t("Ingresos", "Income"), t("Gastos", "Expenses"), t("Balance", "Balance"), t("Moneda", "Currency"), t("Cuántos", "How many"));
    const totals = totalsByCurrency(transactions);
    for (const [currency, { income, expense, count }] of totals) {
      add(text(currency), money(income, currency), money(expense, currency), money(income - expense, currency), text(currency), integer(count));
    }
    if (totals.length > 1 || totals[0]?.[0] !== base) {
      const label = total.approximate ? t("Todo junto, aproximado", "All together, approximate") : t("Todo junto, al cambio de hoy", "All together, at today's rate");
      add(text(label), money(total.incomeCents, base), money(total.expenseCents, base), money(total.netCents, base), text(base), integer(total.count));
    }
  }

  heading(t("Hoja", "Sheet"), t("Filas", "Rows"), t("Qué incluye", "What it covers"));
  for (const { def, data: sheet } of sheets) {
    add(text(sheet.name), integer(sheet.rows.length - 1), text(def.dated && period ? t("Lo del periodo", "The chosen period") : t("Todo", "Everything")));
  }

  const notes = [t("Los gastos van en negativo.", "Expenses are shown as negative amounts.")];
  if (!filters) {
    if (period) notes.push(t("Lo que no tiene fecha sale siempre entero, con su valor de hoy.", "Anything without a date is always included in full, as it stands today."));
    if (data.holdings.some((h) => h.investedCents === null)) {
      notes.push(t(`Falta lo invertido en algún activo: no hemos podido pasarlo a ${base}.`, `The amount invested is missing for some assets: we couldn't convert it to ${base}.`));
    }
    notes.push(
      t(
        "Tu perfil, tus preferencias y lo leído en cada ticket están en la copia en JSON, en Ajustes.",
        "Your profile, your preferences and what we read from each receipt are in the JSON copy, in Settings.",
      ),
    );
  }
  add();
  for (const note of notes) {
    loose.push(rows.length);
    add(text(note));
  }
  return { name: t("Resumen", "Summary"), rows, table: false, bold, loose };
}
