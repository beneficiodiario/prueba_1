import "server-only";
import { tables } from "@/lib/db";
import type { Budget, CustomCategory, Transaction } from "@/lib/db/schema";
import { categoryName, findCategory, mergeCategories, type Category, type CategoryKind } from "@/lib/categories";
import { addDays, daysBetween, monthKey, todayISO } from "@/lib/dates";
import { fromCents, toCents } from "@/lib/money";
import { currentLang, currentLocale } from "@/server/i18n";
import { getFxRate } from "@/server/market";
import { filterTransactions, loadTransactions } from "@/server/transactions";
import { monthRange, shiftMonth } from "./period";
import type { DayTotal } from "./types";

/**
 * Consultas agregadas de movimientos, sin SQL.
 *
 * Una página carga los datos del usuario UNA vez con `loadMovementsData` (3 órdenes a
 * Redis, en paralelo) y se los pasa a cada consulta como último argumento. Si no se
 * pasan, la consulta carga solo lo que necesita.
 *
 * Cada agregación suma primero por (grupo, moneda) y después convierte cada subtotal a
 * la moneda base con `getFxRate`. Si el tipo de cambio no está disponible se usa 1 y el
 * resultado se marca como aproximado. Los tipos se piden una sola vez por llamada (y por
 * petición, si se comparten los datos cargados).
 */

export interface DateRange {
  /** Inclusivo, "YYYY-MM-DD". */
  from: string;
  /** Inclusivo, "YYYY-MM-DD". */
  to: string;
}

/** Datos de movimientos de un usuario ya cargados en memoria. */
export interface MovementsData {
  transactions: readonly Transaction[];
  customCategories: readonly CustomCategory[];
  budgets: readonly Budget[];
  /** Tipos de cambio ya pedidos durante esta petición ("USD>EUR" → tipo o null). */
  fxCache?: FxRateCache;
}

export type FxRateCache = Map<string, Promise<number | null>>;

/** Movimientos, categorías propias y presupuestos del usuario: 3 órdenes en paralelo. */
export async function loadMovementsData(userId: string): Promise<MovementsData> {
  const [transactions, customCategories, budgets] = await Promise.all([
    loadTransactions(userId),
    tables.categories.all(userId),
    tables.budgets.all(userId),
  ]);
  return { transactions, customCategories, budgets, fxCache: new Map() };
}

const txOf = async (userId: string, data?: MovementsData) => data?.transactions ?? (await loadTransactions(userId));
const categoriesOf = async (userId: string, data?: MovementsData) => data?.customCategories ?? (await tables.categories.all(userId));
const budgetsOf = async (userId: string, data?: MovementsData) => data?.budgets ?? (await tables.budgets.all(userId));

// ───────────────────────── Conversión de divisas ─────────────────────────

export interface FxConverter {
  /** Convierte un importe en unidades menores de `currency` a unidades menores de la moneda base. */
  convert(cents: number, currency: string): Promise<number>;
  /** true si algún tipo de cambio usado por este conversor no estaba disponible y se usó 1. */
  readonly approximate: boolean;
}

/**
 * Conversor con caché de tipos de cambio. Sin `cache`, la caché dura lo que el conversor
 * (una llamada); con ella, se comparte entre todas las consultas de la misma petición.
 */
export function createFxConverter(baseCurrency: string, cache: FxRateCache = new Map()): FxConverter {
  const base = baseCurrency.toUpperCase();
  let approximate = false;

  const rateFor = (currency: string) => {
    const key = `${currency}>${base}`;
    let pending = cache.get(key);
    if (!pending) {
      pending = Promise.resolve()
        .then(() => getFxRate(currency, base))
        .then(
          (r) => (typeof r === "number" && Number.isFinite(r) && r > 0 ? r : null),
          () => null,
        );
      cache.set(key, pending);
    }
    return pending;
  };

  return {
    async convert(cents, currency) {
      const from = currency.toUpperCase();
      if (from === base || cents === 0) return cents;
      const rate = await rateFor(from);
      if (rate === null) approximate = true;
      return toCents(fromCents(cents, from) * (rate ?? 1), base);
    },
    get approximate() {
      return approximate;
    },
  };
}

// ───────────────────────── Piezas puras ─────────────────────────

/** Subtotales en unidades menores por grupo y moneda: grupo → moneda → importe. */
type Subtotals = Map<string, Map<string, number>>;

function addSubtotal(sub: Subtotals, group: string, currency: string, cents: number): void {
  let byCurrency = sub.get(group);
  if (!byCurrency) {
    byCurrency = new Map();
    sub.set(group, byCurrency);
  }
  byCurrency.set(currency, (byCurrency.get(currency) ?? 0) + cents);
}

/** Convierte cada subtotal (grupo, moneda) y suma por grupo. */
async function convertSubtotals(sub: Subtotals, fx: FxConverter): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  for (const [group, byCurrency] of sub) {
    let total = 0;
    for (const [currency, cents] of byCurrency) total += await fx.convert(cents, currency);
    out.set(group, total);
  }
  return out;
}

const inRange = (tx: Transaction, range?: Partial<DateRange>) =>
  (!range?.from || tx.date >= range.from) && (!range?.to || tx.date <= range.to);

const fxFor = (baseCurrency: string, data?: MovementsData) => createFxConverter(baseCurrency, data?.fxCache);

// ───────────────────────── Resumen ─────────────────────────

export interface CashflowSummary {
  incomeCents: number;
  expenseCents: number;
  netCents: number;
  count: number;
  approximate: boolean;
}

/** Ingresos, gastos y saldo de un rango (inclusivo) a partir de movimientos ya cargados. */
export async function computeCashflowSummary(
  transactions: readonly Transaction[],
  range: DateRange,
  fx: FxConverter,
): Promise<CashflowSummary> {
  const sub: Subtotals = new Map();
  let count = 0;
  for (const tx of transactions) {
    if (!inRange(tx, range)) continue;
    addSubtotal(sub, tx.kind, tx.currency, tx.amountCents);
    count++;
  }
  const totals = await convertSubtotals(sub, fx);
  const incomeCents = totals.get("income") ?? 0;
  const expenseCents = totals.get("expense") ?? 0;
  return { incomeCents, expenseCents, netCents: incomeCents - expenseCents, count, approximate: fx.approximate };
}

export async function getCashflowSummary(
  userId: string,
  range: DateRange,
  baseCurrency: string,
  data?: MovementsData,
): Promise<CashflowSummary> {
  return computeCashflowSummary(await txOf(userId, data), range, fxFor(baseCurrency, data));
}

// ───────────────────────── Por categoría ─────────────────────────

export interface CategoryBreakdownItem {
  categoryId: string;
  totalCents: number;
  count: number;
  /** Proporción sobre el total del tipo (0–1). */
  share: number;
}

export async function computeCategoryBreakdown(
  transactions: readonly Transaction[],
  range: DateRange,
  kind: CategoryKind,
  fx: FxConverter,
): Promise<CategoryBreakdownItem[]> {
  const sub: Subtotals = new Map();
  const counts = new Map<string, number>();
  for (const tx of transactions) {
    if (tx.kind !== kind || !inRange(tx, range)) continue;
    addSubtotal(sub, tx.categoryId, tx.currency, tx.amountCents);
    counts.set(tx.categoryId, (counts.get(tx.categoryId) ?? 0) + 1);
  }
  const totals = await convertSubtotals(sub, fx);
  const grand = [...totals.values()].reduce((s, c) => s + c, 0);
  return [...totals.entries()]
    .map(([categoryId, totalCents]) => ({
      categoryId,
      totalCents,
      count: counts.get(categoryId) ?? 0,
      share: grand > 0 ? totalCents / grand : 0,
    }))
    .sort((a, b) => b.totalCents - a.totalCents || a.categoryId.localeCompare(b.categoryId));
}

export async function getCategoryBreakdown(
  userId: string,
  range: DateRange,
  kind: CategoryKind,
  baseCurrency: string,
  data?: MovementsData,
): Promise<CategoryBreakdownItem[]> {
  return computeCategoryBreakdown(await txOf(userId, data), range, kind, fxFor(baseCurrency, data));
}

// ───────────────────────── Por etiqueta ─────────────────────────

export interface TagTotal {
  tagId: string;
  expenseCents: number;
  incomeCents: number;
  count: number;
}

/** Gastado e ingresado con cada etiqueta en un rango. Un movimiento con varias etiquetas cuenta en todas. */
export async function computeTagTotals(transactions: readonly Transaction[], range: DateRange, fx: FxConverter): Promise<TagTotal[]> {
  const sub: Subtotals = new Map();
  const counts = new Map<string, number>();
  for (const tx of transactions) {
    if (!tx.tagIds?.length || !inRange(tx, range)) continue;
    for (const tagId of tx.tagIds) {
      addSubtotal(sub, `${tagId}/${tx.kind}`, tx.currency, tx.amountCents);
      counts.set(tagId, (counts.get(tagId) ?? 0) + 1);
    }
  }
  const totals = await convertSubtotals(sub, fx);
  return [...counts]
    .map(([tagId, count]) => ({
      tagId,
      count,
      expenseCents: totals.get(`${tagId}/expense`) ?? 0,
      incomeCents: totals.get(`${tagId}/income`) ?? 0,
    }))
    .sort((a, b) => b.expenseCents - a.expenseCents || b.incomeCents - a.incomeCents || (a.tagId < b.tagId ? -1 : 1));
}

// ───────────────────────── Series ─────────────────────────

export interface MonthlyPoint {
  month: string;
  incomeCents: number;
  expenseCents: number;
}

/** Últimos `months` meses (incluido el de `today`), del más antiguo al más reciente, con ceros. */
export async function computeMonthlySeries(
  transactions: readonly Transaction[],
  months: number,
  fx: FxConverter,
  today: string = todayISO(),
): Promise<MonthlyPoint[]> {
  const count = Math.max(1, Math.min(Math.trunc(months) || 1, 120));
  const last = monthKey(today);
  const first = shiftMonth(last, -(count - 1));
  const keys = Array.from({ length: count }, (_, i) => shiftMonth(first, i));
  const window = { from: monthRange(first).from, to: monthRange(last).to };

  const sub: Subtotals = new Map();
  for (const tx of transactions) {
    if (!inRange(tx, window)) continue;
    addSubtotal(sub, `${tx.date.slice(0, 7)}/${tx.kind}`, tx.currency, tx.amountCents);
  }
  const totals = await convertSubtotals(sub, fx);
  return keys.map((month) => ({
    month,
    incomeCents: totals.get(`${month}/income`) ?? 0,
    expenseCents: totals.get(`${month}/expense`) ?? 0,
  }));
}

export async function getMonthlySeries(
  userId: string,
  months: number,
  baseCurrency: string,
  today: string = todayISO(),
  data?: MovementsData,
): Promise<MonthlyPoint[]> {
  return computeMonthlySeries(await txOf(userId, data), months, fxFor(baseCurrency, data), today);
}

/** Rangos muy amplios (p. ej. "Todo") se acotan a las fechas que realmente tienen datos. */
const MAX_OPEN_DAYS = 731;

export interface DailyPoint {
  date: string;
  incomeCents: number;
  expenseCents: number;
}

/** Una entrada por día del rango (inclusivo), con ceros. */
export async function computeDailySeries(
  transactions: readonly Transaction[],
  range: DateRange,
  fx: FxConverter,
): Promise<DailyPoint[]> {
  if (range.from > range.to) return [];
  const inside = transactions.filter((tx) => inRange(tx, range));
  let effective: DateRange = range;
  if (daysBetween(range.from, range.to) > MAX_OPEN_DAYS) {
    if (inside.length === 0) return [];
    let first = inside[0].date;
    let last = inside[0].date;
    for (const tx of inside) {
      if (tx.date < first) first = tx.date;
      if (tx.date > last) last = tx.date;
    }
    effective = { from: first, to: last };
  }

  const sub: Subtotals = new Map();
  for (const tx of inside) addSubtotal(sub, `${tx.date}/${tx.kind}`, tx.currency, tx.amountCents);
  const totals = await convertSubtotals(sub, fx);

  const days = daysBetween(effective.from, effective.to) + 1;
  const out: DailyPoint[] = [];
  for (let i = 0; i < days; i++) {
    const date = addDays(effective.from, i);
    out.push({ date, incomeCents: totals.get(`${date}/income`) ?? 0, expenseCents: totals.get(`${date}/expense`) ?? 0 });
  }
  return out;
}

export async function getDailySeries(
  userId: string,
  range: DateRange,
  baseCurrency: string,
  data?: MovementsData,
): Promise<DailyPoint[]> {
  if (range.from > range.to) return [];
  return computeDailySeries(await txOf(userId, data), range, fxFor(baseCurrency, data));
}

// ───────────────────────── Lista: totales por día ─────────────────────────

export interface ListFilter {
  from?: string;
  to?: string;
  kind?: CategoryKind;
  categoryId?: string;
  search?: string;
}

/**
 * Totales por día (en moneda base) de los días indicados, aplicando los mismos filtros que la lista.
 * Así la cabecera de un día es correcta aunque la página solo haya cargado parte de sus movimientos.
 */
export async function computeDayTotals(
  transactions: readonly Transaction[],
  filter: ListFilter,
  dates: readonly string[],
  fx: FxConverter,
): Promise<DayTotal[]> {
  const unique = [...new Set(dates)];
  if (unique.length === 0) return [];
  const wanted = new Set(unique);
  const sub: Subtotals = new Map();
  for (const tx of filterTransactions(transactions, filter)) {
    if (wanted.has(tx.date)) addSubtotal(sub, `${tx.date}/${tx.kind}`, tx.currency, tx.amountCents);
  }
  const totals = await convertSubtotals(sub, fx);
  return unique.map((date) => ({
    date,
    incomeCents: totals.get(`${date}/income`) ?? 0,
    expenseCents: totals.get(`${date}/expense`) ?? 0,
  }));
}

export async function getDayTotals(
  userId: string,
  filter: ListFilter,
  dates: string[],
  baseCurrency: string,
  data?: MovementsData,
): Promise<DayTotal[]> {
  if (dates.length === 0) return [];
  return computeDayTotals(await txOf(userId, data), filter, dates, fxFor(baseCurrency, data));
}

// ───────────────────────── Categorías y presupuestos ─────────────────────────

/** Predefinidas + propias (por orden de alta), solo con los campos que necesita la interfaz. */
export function mergeUserCategories(custom: readonly CustomCategory[]): Category[] {
  const sorted = [...custom].sort((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return mergeCategories(sorted.map(({ id, kind, name, icon, color }) => ({ id, kind, name, icon, color })));
}

/** Categorías predefinidas + personalizadas del usuario. */
export async function getUserCategories(userId: string, data?: MovementsData): Promise<Category[]> {
  return mergeUserCategories(await categoriesOf(userId, data));
}

/** Número de movimientos por categoría (todas las fechas). */
export function computeCategoryUsage(transactions: readonly Transaction[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const tx of transactions) out[tx.categoryId] = (out[tx.categoryId] ?? 0) + 1;
  return out;
}

export async function getCategoryUsage(userId: string, data?: MovementsData): Promise<Record<string, number>> {
  return computeCategoryUsage(await txOf(userId, data));
}

export interface BudgetWithProgress {
  budget: Budget;
  category: Category;
  /** Gastado en el mes, en moneda base. */
  spentCents: number;
  /** Límite mensual convertido a moneda base (igual a `budget.monthlyLimitCents` si coinciden). */
  limitCents: number;
  /** gastado / límite (puede superar 1). */
  ratio: number;
  approximate: boolean;
}

export async function computeBudgetsWithProgress(
  budgets: readonly Budget[],
  transactions: readonly Transaction[],
  categories: readonly Category[],
  month: string,
  fx: FxConverter,
): Promise<BudgetWithProgress[]> {
  if (budgets.length === 0) return [];
  const ordered = [...budgets].sort((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const ids = new Set(ordered.map((b) => b.categoryId));
  const range = monthRange(month);

  const sub: Subtotals = new Map();
  for (const tx of transactions) {
    if (tx.kind === "expense" && ids.has(tx.categoryId) && inRange(tx, range)) {
      addSubtotal(sub, tx.categoryId, tx.currency, tx.amountCents);
    }
  }
  const spent = await convertSubtotals(sub, fx);

  const out: Omit<BudgetWithProgress, "approximate">[] = [];
  for (const budget of ordered) {
    const limitCents = await fx.convert(budget.monthlyLimitCents, budget.currency);
    const spentCents = spent.get(budget.categoryId) ?? 0;
    out.push({
      budget,
      category: findCategory(budget.categoryId, categories, "expense"),
      spentCents,
      limitCents,
      ratio: limitCents > 0 ? spentCents / limitCents : 0,
    });
  }
  const approximate = fx.approximate;
  const nameOf = (b: { category: Category }) => categoryName(b.category, currentLang());
  return out
    .map((b) => ({ ...b, approximate }))
    .sort((a, b) => b.ratio - a.ratio || nameOf(a).localeCompare(nameOf(b), currentLocale()));
}

export async function getBudgetsWithProgress(
  userId: string,
  month: string,
  baseCurrency: string,
  data?: MovementsData,
): Promise<BudgetWithProgress[]> {
  const budgets = await budgetsOf(userId, data);
  if (budgets.length === 0) return [];
  const [transactions, custom] = await Promise.all([txOf(userId, data), categoriesOf(userId, data)]);
  return computeBudgetsWithProgress(budgets, transactions, mergeUserCategories(custom), month, fxFor(baseCurrency, data));
}
