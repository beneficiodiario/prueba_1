import "server-only";
import type { Transaction } from "@/lib/db/schema";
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
  q: string;
  /** Filas a mostrar (tamaño de página × página). */
  limit: number;
  /** Id del movimiento a editar, si la URL lo pide. */
  editar?: string;
}

export interface MovementsPageData {
  baseCurrency: string;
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
 * Todo lo que necesita /app/movimientos. Cuesta 4 órdenes a Redis (ajustes + movimientos,
 * categorías propias y presupuestos, en paralelo) más los tipos de cambio que falten,
 * y lo demás se calcula en memoria.
 */
export async function loadMovementsPage(userId: string, query: MovementsPageQuery): Promise<MovementsPageData> {
  const { today, period, kind, rawCategory, q, limit, editar } = query;
  const [settings, data] = await Promise.all([getUserSettings(userId), loadMovementsData(userId)]);
  const baseCurrency = settings.baseCurrency;
  const categories = await getUserCategories(userId, data);

  const category = rawCategory ? categories.find((c) => c.id === rawCategory && (!kind || c.kind === kind)) : undefined;
  const filter: ListFilter = { from: period.from, to: period.to, kind, categoryId: category?.id, search: q || undefined };

  const [summary, breakdown, rows, total, budgets] = await Promise.all([
    getCashflowSummary(userId, period, baseCurrency, data),
    getCategoryBreakdown(userId, period, "expense", baseCurrency, data),
    listTransactions(userId, { ...filter, limit }, data.transactions),
    countTransactions(userId, filter, data.transactions),
    getBudgetsWithProgress(userId, monthKey(today), baseCurrency, data),
  ]);
  const editing = editar ? (data.transactions.find((t) => t.id === editar) ?? null) : null;
  const dayTotals = await getDayTotals(userId, filter, rows.map((t) => t.date), baseCurrency, data);
  const hasAny = total > 0 || data.transactions.length > 0;

  const latestDate = data.transactions.reduce<string | null>((max, t) => (max === null || t.date > max ? t.date : max), null);

  return { baseCurrency, categories, category, filter, summary, breakdown, rows, total, budgets, editing, dayTotals, hasAny, latestDate };
}
