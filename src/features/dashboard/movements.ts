import "server-only";
import { getAccountsHistory, getAccountsOverview, type AccountsOverview } from "@/features/accounts/service";
import type { Transaction } from "@/lib/db/schema";
import type { Category } from "@/lib/categories";
import { monthKey, periodRange } from "@/lib/dates";
import { listTransactions } from "@/server/transactions";
import {
  getBudgetsWithProgress,
  getCashflowSummary,
  getCategoryBreakdown,
  getMonthlySeries,
  getUserCategories,
  loadMovementsData,
  type BudgetWithProgress,
  type CashflowSummary,
  type CategoryBreakdownItem,
  type MonthlyPoint,
  type MovementsData,
} from "@/features/transactions/queries";
import { getDailyView } from "@/features/daily/server/service";
import type { DailyView } from "@/features/daily/types";
import type { GoalView } from "@/features/goals/calc";
import { getNearestGoal } from "@/features/goals/service";
import { historyDates, type HistoryPoint } from "./net-worth";

export interface DashboardMovementBlocks {
  cashflow: Promise<CashflowSummary>;
  breakdown: Promise<CategoryBreakdownItem[]>;
  monthly: Promise<MonthlyPoint[]>;
  categories: Promise<Category[]>;
  recent: Promise<Transaction[]>;
  totalCount: Promise<number>;
  hasExpense: Promise<boolean>;
  budgets: Promise<BudgetWithProgress[]>;
  accounts: Promise<AccountsOverview>;
  /** Objetivo de ahorro más cercano, o null si no hay ninguno en marcha. Es una lectura más. */
  nearestGoal: () => Promise<GoalView | null>;
  /** La tarjeta «Tu día». `timeZone`: huso de quien mira. */
  daily: (timeZone: string) => Promise<DailyView>;
  /** Saldo total de las cuentas en el tiempo. `firstDates`: inicio de lo que no son cuentas (inversiones). */
  accountsHistory: (overview: AccountsOverview, firstDates: readonly (string | null)[]) => Promise<HistoryPoint[]>;
}

/**
 * Empieza a cargar los movimientos, categorías y presupuestos del usuario (3 órdenes a
 * Redis, una sola vez) y devuelve una función que, con la moneda base, reparte esos datos
 * en los bloques del panel. Cada bloque es una promesa propia para que el panel pueda
 * envolverla en su respaldo: si la carga falla, fallan todos y cada uno cae en el suyo.
 */
export function startDashboardMovements(userId: string): (currency: string, today: string) => DashboardMovementBlocks {
  const loaded = loadMovementsData(userId);
  // La página puede fallar antes de pedir los bloques (p. ej. al leer los ajustes): sin esto
  // el rechazo quedaría sin atender.
  loaded.catch(() => undefined);
  const withData = <T>(fn: (data: MovementsData) => Promise<T> | T): Promise<T> => loaded.then(fn);

  return (currency, today) => {
    const month = periodRange("this-month", today);
    const accounts = withData((d) => getAccountsOverview(userId, currency, d.transactions));
    accounts.catch(() => undefined);
    return {
      cashflow: withData((d) => getCashflowSummary(userId, month, currency, d)),
      breakdown: withData((d) => getCategoryBreakdown(userId, month, "expense", currency, d)),
      monthly: withData((d) => getMonthlySeries(userId, 6, currency, today, d)),
      categories: withData((d) => getUserCategories(userId, d)),
      recent: withData((d) => listTransactions(userId, { limit: 5 }, d.transactions)),
      totalCount: withData((d) => d.transactions.length),
      hasExpense: withData((d) => d.transactions.some((tx) => tx.kind === "expense")),
      budgets: withData((d) => getBudgetsWithProgress(userId, monthKey(today), currency, d)),
      accounts,
      nearestGoal: () =>
        getNearestGoal(userId, async () => {
          const [{ accounts: own, transfers }, { transactions }] = await Promise.all([accounts, loaded]);
          return { accounts: own, transfers, transactions };
        }),
      daily: (timeZone) =>
        withData(async (d) => {
          const { accounts: own, transfers } = await accounts;
          return getDailyView(userId, { ...d, accounts: own, transfers, currency, timeZone });
        }),
      accountsHistory: (overview, firstDates) =>
        withData((d) => {
          const ids = new Set(overview.accounts.map((a) => a.id));
          const linked = d.transactions.filter((tx) => tx.accountId && ids.has(tx.accountId));
          const dates = historyDates(
            [...firstDates, ...linked.map((tx) => tx.date), ...overview.transfers.map((x) => x.date), ...overview.joined.map((j) => j.firstDate)],
            today,
          );
          return getAccountsHistory(overview, linked, currency, dates);
        }),
    };
  };
}
