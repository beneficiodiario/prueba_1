import { toAccountOption } from "@/features/accounts/calc";
import { SAMPLE_CURRENCY } from "@/features/onboarding/sample-book";
import { cashflow, categoryTotals, sum } from "@/features/onboarding/sample-totals";
import { NO_TAG, toTagOption } from "@/features/rules/types";
import { MovementsView, type InitialSheet, type KindFilter, type MovementsViewProps } from "@/features/transactions/components/movements-view";
import { filterTransactions, type TransactionFilter } from "@/features/transactions/filter";
import { monthRange, resolvePeriod } from "@/features/transactions/period";
import type { DateRange, TagTotal } from "@/features/transactions/queries";
import { toTransactionDTO, type DayTotal } from "@/features/transactions/types";
import { mergeCategories } from "@/lib/categories";
import { monthKey } from "@/lib/dates";
import type { Budget, Transaction } from "@/lib/db/schema";
import type { DemoState } from "../state";
import type { ScreenProps, View } from "./types";

/** Igual que `app/movimientos/page.tsx` y `transactions/page-data.ts`. */

const PAGE_SIZE = 50;
const MAX_PAGES = 20;
const NO_ACCOUNT = "ninguna";
const CATEGORIES = mergeCategories();

function tagTotalsOf(transactions: readonly Transaction[], { from, to }: DateRange): TagTotal[] {
  const totals = new Map<string, TagTotal>();
  for (const tx of filterTransactions(transactions, { from, to })) {
    for (const tagId of tx.tagIds ?? []) {
      const total = totals.get(tagId) ?? { tagId, expenseCents: 0, incomeCents: 0, count: 0 };
      totals.set(tagId, { ...total, count: total.count + 1, [`${tx.kind}Cents`]: total[`${tx.kind}Cents`] + tx.amountCents });
    }
  }
  return [...totals.values()].sort((a, b) => b.expenseCents - a.expenseCents || b.incomeCents - a.incomeCents || (a.tagId < b.tagId ? -1 : 1));
}

function dayTotalsOf(filtered: readonly Transaction[], shown: readonly Transaction[]): DayTotal[] {
  return [...new Set(shown.map((tx) => tx.date))].map((date) => {
    const { incomeCents, expenseCents } = cashflow(filtered, { from: date, to: date });
    return { date, incomeCents, expenseCents };
  });
}

function budgetTotals(budgets: readonly Budget[], transactions: readonly Transaction[], month: string): MovementsViewProps["budgets"] {
  const spent = new Map(categoryTotals(transactions, monthRange(month), "expense").map((c) => [c.categoryId, c.totalCents]));
  const spentOf = ({ categoryId }: Budget) => spent.get(categoryId) ?? 0;
  return {
    count: budgets.length,
    spentCents: sum(budgets, spentOf),
    limitCents: sum(budgets, (b) => b.monthlyLimitCents),
    overCount: budgets.filter((b) => spentOf(b) > b.monthlyLimitCents).length,
  };
}

function sheetOf(transactions: readonly Transaction[], params: URLSearchParams): { initialSheet: InitialSheet; sheetKey: string | null } {
  const editing = transactions.find((tx) => tx.id === params.get("editar"));
  if (editing) return { initialSheet: { mode: "edit", transaction: toTransactionDTO(editing) }, sheetKey: `editar:${editing.id}` };
  const nuevo = params.get("nuevo");
  if (nuevo !== "gasto" && nuevo !== "ingreso") return { initialSheet: null, sheetKey: null };
  return { initialSheet: { mode: "new", kind: nuevo === "ingreso" ? "income" : "expense" }, sheetKey: `nuevo:${nuevo}` };
}

export function movementsProps(state: DemoState, { today, lang }: View, params: URLSearchParams): MovementsViewProps {
  const { transactions: all, accounts, tags } = state;
  const period = resolvePeriod({ periodo: params.get("periodo") ?? undefined, mes: params.get("mes") ?? undefined }, today, lang);
  const tipo = params.get("tipo");
  const kindFilter: KindFilter = tipo === "gastos" || tipo === "ingresos" ? tipo : "todos";
  const kind = kindFilter === "gastos" ? "expense" : kindFilter === "ingresos" ? "income" : undefined;
  const q = (params.get("q") ?? "").trim().slice(0, 80);
  const pageParam = Number.parseInt(params.get("pagina") ?? "1", 10);
  const page = Number.isFinite(pageParam) ? Math.min(Math.max(pageParam, 1), MAX_PAGES) : 1;

  const known = (id: string | null, none: string, rows: readonly { id: string }[]) => (id === none || rows.some((r) => r.id === id) ? id : null);
  const accountId = known(params.get("cuenta"), NO_ACCOUNT, accounts);
  const tagId = known(params.get("etiqueta"), NO_TAG, tags);
  // Con una cuenta o una etiqueta elegida, toda la pantalla habla de ella (menos los presupuestos).
  const inAccount = accountId ? all.filter((tx) => (tx.accountId ?? NO_ACCOUNT) === accountId) : all;
  const transactions = tagId ? inAccount.filter((tx) => (tagId === NO_TAG ? !tx.tagIds?.length : tx.tagIds?.includes(tagId))) : inAccount;

  const category = CATEGORIES.find((c) => c.id === params.get("categoria") && (!kind || c.kind === kind));
  const filter: TransactionFilter = { from: period.from, to: period.to, kind, categoryId: category?.id, search: q || undefined };
  const filtered = filterTransactions(transactions, filter);
  const shown = filtered.slice(0, PAGE_SIZE * page);

  return {
    baseCurrency: SAMPLE_CURRENCY,
    categories: CATEGORIES,
    accounts: accounts.map(toAccountOption),
    tags: tags.map(toTagOption),
    tagTotals: tagTotalsOf(inAccount, period),
    rules: [],
    today,
    currentMonth: monthKey(today),
    period,
    summary: cashflow(transactions, period),
    breakdown: categoryTotals(transactions, period, "expense"),
    budgets: budgetTotals(state.budgets, all, monthKey(today)),
    transactions: shown.map(toTransactionDTO),
    dayTotals: dayTotalsOf(filtered, shown),
    total: filtered.length,
    hasAny: all.length > 0,
    latestDate: transactions.reduce<string | null>((max, tx) => (max === null || tx.date > max ? tx.date : max), null),
    filters: { kind: kindFilter, categoryId: category?.id ?? null, accountId, tagId, q },
    page,
    pageSize: PAGE_SIZE,
    maxPages: MAX_PAGES,
    ...sheetOf(all, params),
  };
}

export default function TransactionsScreen({ state, view, params }: ScreenProps) {
  return <MovementsView {...movementsProps(state, view, params)} />;
}
