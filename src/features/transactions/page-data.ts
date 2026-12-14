import "server-only";
import { listAccounts } from "@/features/accounts/service";
import type { MoneyAccount, Transaction } from "@/lib/db/schema";
import type { Category, CategoryKind } from "@/lib/categories";
import { monthKey } from "@/lib/dates";
import { getUserSettings } from "@/server/settings";
import { countTransactions, listTransactions } from "@/server/transactions";
import type { ResolvedPeriod } from "./period";
import {
  getBudgetsWithProgress,
  getCashflowSummary,
  getCategoryBreakdown,
  getDayTotals,
  getUserCategories,
  loadMovementsData,
  type BudgetWithProgress,
  type CashflowSummary,
  type CategoryBreakdownItem,
  type ListFilter,
} from "./queries";
import type { DayTotal } from "./types";

export interface MovementsPageQuery {
  today: string;
  period: Pick<ResolvedPeriod, "from" | "to">;
  kind?: CategoryKind;
  /** Categoría pedida en la URL (se descarta si no existe o no encaja con el tipo). */
  rawCategory: string | null;
  /** Cuenta pedida en la URL: un id, `NO_ACCOUNT` o nada (se descarta si no existe). */
  rawAccount?: string | null;
  q: string;
  /** Filas a mostrar (tamaño de página × página). */
  limit: number;
  /** Id del movimiento a editar, si la URL lo pide. */
  editar?: string;
}

/** Valor de `?cuenta=` para ver solo los movimientos sin cuenta. */
export const NO_ACCOUNT = "ninguna";

export interface MovementsPageData {
  baseCurrency: string;
  accounts: MoneyAccount[];
  /** Cuenta por la que se filtra (id o `NO_ACCOUNT`). Afecta también al resumen y a las categorías. */
  accountFilter: string | null;
  categories: Category[];
  category: Category | undefined;
  filter: ListFilter;
  summary: CashflowSummary;
  breakdown: CategoryBreakdownItem[];
  rows: Transaction[];
  total: number;
  budgets: BudgetWithProgress[];
  editing: Transaction | null;
  dayTotals: DayTotal[];
  hasAny: boolean;
  /** Fecha del movimiento más reciente de cualquier periodo (null si no hay ninguno). */
  latestDate: string | null;
}

/**
 * Todo lo que necesita /app/movimientos. Cuesta 5 órdenes a Redis (ajustes + cuentas, movimientos,
 * categorías propias y presupuestos, en paralelo) más los tipos de cambio que falten,
 * y lo demás se calcula en memoria.
 */
export async function loadMovementsPage(userId: string, query: MovementsPageQuery): Promise<MovementsPageData> {
  const { today, period, kind, rawCategory, rawAccount, q, limit, editar } = query;
  const [settings, accounts, all] = await Promise.all([getUserSettings(userId), listAccounts(userId), loadMovementsData(userId)]);
  const accountFilter = rawAccount === NO_ACCOUNT || accounts.some((a) => a.id === rawAccount) ? (rawAccount ?? null) : null;
  // Con una cuenta elegida, toda la pantalla habla de esa cuenta (menos los presupuestos, que son globales).
  const data = accountFilter
    ? { ...all, transactions: all.transactions.filter((t) => (t.accountId ?? NO_ACCOUNT) === accountFilter) }
    : all;
  const baseCurrency = settings.baseCurrency;
  const categories = await getUserCategories(userId, data);

  const category = rawCategory ? categories.find((c) => c.id === rawCategory && (!kind || c.kind === kind)) : undefined;
  const filter: ListFilter = { from: period.from, to: period.to, kind, categoryId: category?.id, search: q || undefined };

  const [summary, breakdown, rows, total, budgets] = await Promise.all([
    getCashflowSummary(userId, period, baseCurrency, data),
    getCategoryBreakdown(userId, period, "expense", baseCurrency, data),
    listTransactions(userId, { ...filter, limit }, data.transactions),
    countTransactions(userId, filter, data.transactions),
    getBudgetsWithProgress(userId, monthKey(today), baseCurrency, all),
  ]);
  const editing = editar ? (all.transactions.find((t) => t.id === editar) ?? null) : null;
  const dayTotals = await getDayTotals(userId, filter, rows.map((t) => t.date), baseCurrency, data);
  const hasAny = all.transactions.length > 0;

  const latestDate = data.transactions.reduce<string | null>((max, t) => (max === null || t.date > max ? t.date : max), null);

  return { baseCurrency, accounts, accountFilter, categories, category, filter, summary, breakdown, rows, total, budgets, editing, dayTotals, hasAny, latestDate };
}
