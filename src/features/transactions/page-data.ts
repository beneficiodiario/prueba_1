import "server-only";
import { listAccounts } from "@/features/accounts/service";
import { monthToReview } from "@/features/month-review/months";
import { listRules } from "@/features/rules/server/rules";
import { listTags } from "@/features/rules/server/tags";
import { NO_TAG } from "@/features/rules/types";
import type { MoneyAccount, Tag, Transaction, TransactionRule } from "@/lib/db/schema";
import type { Category, CategoryKind } from "@/lib/categories";
import { monthKey } from "@/lib/dates";
import { getUserSettings } from "@/server/settings";
import { countTransactions, listTransactions } from "@/server/transactions";
import type { ResolvedPeriod } from "./period";
import {
  computeTagTotals,
  createFxConverter,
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
  type TagTotal,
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
  /** Etiqueta pedida en la URL: un id, `NO_TAG` o nada (se descarta si no existe). */
  rawTag?: string | null;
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
  tags: Tag[];
  /** Etiqueta por la que se filtra (id o `NO_TAG`). Como la cuenta, afecta a toda la pantalla. */
  tagFilter: string | null;
  /** Sumas de cada etiqueta en el periodo, sin contar el filtro por etiqueta: sirven para elegirla. */
  tagTotals: TagTotal[];
  /** Por prioridad: el formulario propone con ellas categoría y etiquetas. */
  rules: TransactionRule[];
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
  /** Mes cuyo cierre se enlaza, o null si no hay ninguno que repasar. */
  reviewMonth: string | null;
}

/**
 * Todo lo que necesita /app/movimientos. Cuesta 7 órdenes a Redis (ajustes + cuentas, movimientos,
 * categorías propias, presupuestos, etiquetas y reglas, en paralelo) más los tipos de cambio que falten,
 * y lo demás se calcula en memoria.
 */
export async function loadMovementsPage(userId: string, query: MovementsPageQuery): Promise<MovementsPageData> {
  const { today, period, kind, rawCategory, rawAccount, rawTag, q, limit, editar } = query;
  const [settings, accounts, all, tags, rules] = await Promise.all([
    getUserSettings(userId),
    listAccounts(userId),
    loadMovementsData(userId),
    listTags(userId),
    listRules(userId),
  ]);
  const accountFilter = rawAccount === NO_ACCOUNT || accounts.some((a) => a.id === rawAccount) ? (rawAccount ?? null) : null;
  const tagFilter = rawTag === NO_TAG || tags.some((t) => t.id === rawTag) ? (rawTag ?? null) : null;
  // Con una cuenta o una etiqueta elegida, toda la pantalla habla de ella (menos los presupuestos, que son globales).
  const inAccount = accountFilter ? all.transactions.filter((t) => (t.accountId ?? NO_ACCOUNT) === accountFilter) : all.transactions;
  const data = {
    ...all,
    transactions: tagFilter
      ? inAccount.filter((t) => (tagFilter === NO_TAG ? !t.tagIds?.length : t.tagIds?.includes(tagFilter)))
      : inAccount,
  };
  const baseCurrency = settings.baseCurrency;
  const categories = await getUserCategories(userId, data);

  const category = rawCategory ? categories.find((c) => c.id === rawCategory && (!kind || c.kind === kind)) : undefined;
  const filter: ListFilter = { from: period.from, to: period.to, kind, categoryId: category?.id, search: q || undefined };

  const [summary, breakdown, rows, total, budgets, tagTotals] = await Promise.all([
    getCashflowSummary(userId, period, baseCurrency, data),
    getCategoryBreakdown(userId, period, "expense", baseCurrency, data),
    listTransactions(userId, { ...filter, limit }, data.transactions),
    countTransactions(userId, filter, data.transactions),
    getBudgetsWithProgress(userId, monthKey(today), baseCurrency, all),
    computeTagTotals(inAccount, period, createFxConverter(baseCurrency, all.fxCache)),
  ]);
  const editing = editar ? (all.transactions.find((t) => t.id === editar) ?? null) : null;
  const dayTotals = await getDayTotals(userId, filter, rows.map((t) => t.date), baseCurrency, data);
  const hasAny = all.transactions.length > 0;

  const latestDate = data.transactions.reduce<string | null>((max, t) => (max === null || t.date > max ? t.date : max), null);

  return {
    baseCurrency,
    accounts,
    accountFilter,
    tags,
    tagFilter,
    tagTotals,
    rules,
    categories,
    category,
    filter,
    summary,
    breakdown,
    rows,
    total,
    budgets,
    editing,
    dayTotals,
    hasAny,
    latestDate,
    reviewMonth: monthToReview(all.transactions, monthKey(period.to), today),
  };
}
