import "server-only";
import { getAccountsOverview, type AccountsOverview } from "@/features/accounts/service";
import { requestToday } from "@/features/recurring/state";
import { computeCashflowSummary, computeMonthlySeries, createFxConverter, mergeUserCategories, type CashflowSummary } from "@/features/transactions/queries";
import { monthRange, shiftMonth } from "@/features/transactions/period";
import type { Category } from "@/lib/categories";
import { tables } from "@/lib/db";
import type { Property, RecurringExpense, SavingsGoal, SplitExpense, Transaction } from "@/lib/db/schema";
import { monthKey, todayISO, type ISODate } from "@/lib/dates";
import { loadTransactions } from "@/server/transactions";
import { categoryChanges, type Changes } from "./changes";
import { AVERAGE_MONTHS, firstDateOf, monthsToCompare, reviewMonth, type Comparison, type ReviewMonth } from "./months";
import { pendingIn, type Pending } from "./pending";
import { goalSteps, wealthStep, type GoalStep, type WealthStep } from "./progress";
import { subscriptionChanges, type SubscriptionChanges } from "./subscriptions";

/** El cierre de un mes. No guarda nada: se calcula entero con lo que la persona ya tiene apuntado. */

export type Totals = Pick<CashflowSummary, "incomeCents" | "expenseCents" | "netCents">;

export interface MonthReview extends ReviewMonth {
  currency: string;
  /** Los mismos que en el inicio y en Movimientos: sin traspasos, con las devoluciones como ingreso. */
  totals: CashflowSummary;
  /** Devoluciones que hay dentro de los ingresos. */
  refundsCents: number;
  /** Movimientos con fecha posterior a hoy. Solo en el mes en curso. */
  futureCount: number;
  /** Hay movimientos en cuentas repartidas por porcentajes, que cuentan enteros. */
  hasShared: boolean;
  comparison: Comparison;
  previous: Totals | null;
  /** Media de los meses anteriores completos y cuántos son. null con menos de dos: sería repetir el mes anterior. */
  average: (Totals & { months: number }) | null;
  /** Primer día apuntado de todo el historial. */
  firstDate: ISODate | null;
  /** null si no hay un mes anterior completo con el que comparar. */
  changes: Changes | null;
  subscriptions: SubscriptionChanges;
  pending: Pending;
  goals: GoalStep[];
  wealth: WealthStep | null;
  categories: Category[];
  /** Faltaba algún tipo de cambio. */
  approximate: boolean;
}

export interface ReviewData {
  transactions: readonly Transaction[];
  categories: Category[];
  recurring: readonly RecurringExpense[];
  splits: readonly SplitExpense[];
  goals: readonly SavingsGoal[];
  properties: readonly Property[];
  overview: AccountsOverview;
  currency: string;
  /** Hoy en la app: decide qué meses han terminado, como en el inicio y en Movimientos. */
  today: ISODate;
  /** Hoy para la persona: decide qué recurrentes ya tocaban, como en la agenda. */
  personToday: ISODate;
}

const REFUNDS = "reembolsos";
/** Con uno solo, la media sería el mes anterior otra vez. */
const MIN_AVERAGE_MONTHS = 2;

export async function buildMonthReview(data: ReviewData, requested: string | null | undefined): Promise<MonthReview> {
  const { transactions, recurring, splits, currency, today } = data;
  const firstDate = firstDateOf(transactions);
  const review = reviewMonth(requested, firstDate, today);
  const range = { from: review.from, to: review.to };
  const fx = createFxConverter(currency);
  const compare = monthsToCompare(transactions, review);

  const totals = await computeCashflowSummary(transactions, range, fx);
  const series = new Map((await computeMonthlySeries(transactions, AVERAGE_MONTHS + 1, fx, review.from)).map((p) => [p.month, p]));
  const totalsOf = (month: string): Totals => {
    const { incomeCents = 0, expenseCents = 0 } = series.get(month) ?? {};
    return { incomeCents, expenseCents, netCents: incomeCents - expenseCents };
  };
  const mean = (pick: (t: Totals) => number) => Math.round(compare.average.reduce((sum, month) => sum + pick(totalsOf(month)), 0) / compare.average.length);
  const average =
    compare.average.length >= MIN_AVERAGE_MONTHS
      ? { months: compare.average.length, incomeCents: mean((t) => t.incomeCents), expenseCents: mean((t) => t.expenseCents), netCents: mean((t) => t.netCents) }
      : null;

  let refundsCents = 0;
  let futureCount = 0;
  let hasShared = false;
  const shared = new Set(data.overview.accounts.filter((a) => a.shares).map((a) => a.id));
  for (const tx of transactions) {
    if (monthKey(tx.date) !== review.month) continue;
    if (tx.date > today) futureCount++;
    if (tx.accountId && shared.has(tx.accountId)) hasShared = true;
    if (tx.kind === "income" && tx.categoryId === REFUNDS) refundsCents += await fx.convert(tx.amountCents, tx.currency);
  }

  const ready = compare.previous.kind === "ready" && totals.count > 0;
  const [changes, pending, wealth] = await Promise.all([
    ready ? categoryChanges(transactions, range, monthRange(shiftMonth(review.month, -1)), fx) : null,
    pendingIn({ transactions, recurring, splits }, range, data.personToday, fx),
    wealthStep({ overview: data.overview, transactions, recurring, properties: data.properties, baseCurrency: currency }, range, today, fx),
  ]);
  return {
    ...review,
    currency,
    totals,
    refundsCents,
    futureCount,
    hasShared,
    comparison: compare.previous,
    previous: ready ? totalsOf(shiftMonth(review.month, -1)) : null,
    average: totals.count > 0 ? average : null,
    firstDate,
    changes,
    subscriptions: subscriptionChanges({ transactions, recurring, month: range, today }),
    pending,
    goals: goalSteps(data.goals, data.overview, transactions, range, today),
    wealth,
    categories: data.categories,
    approximate: fx.approximate || data.overview.approximate,
  };
}

/** Lee solo lo que es de la persona de la sesión: cada tabla una vez (una orden a Redis por tabla). */
export async function getMonthReview(userId: string, currency: string, requested: string | null | undefined): Promise<MonthReview> {
  const today = todayISO();
  const transactions = loadTransactions(userId);
  const recurring = tables.recurring.all(userId);
  const [txs, customCategories, rows, splits, goals, properties, overview, personToday] = await Promise.all([
    transactions,
    tables.categories.all(userId),
    recurring,
    tables.splits.all(userId),
    tables.goals.all(userId),
    // Solo dicen qué parte de una deuda es suya: sin deudas no hacen falta.
    recurring.then((list) => (list.some((row) => row.pendingCents !== null) ? tables.properties.all(userId) : [])),
    transactions.then((list) => getAccountsOverview(userId, currency, list)),
    requestToday(userId),
  ]);
  return buildMonthReview({ transactions: txs, categories: mergeUserCategories(customCategories), recurring: rows, splits, goals, properties, overview, currency, today, personToday }, requested);
}
