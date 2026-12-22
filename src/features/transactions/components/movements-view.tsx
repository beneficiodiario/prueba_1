"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FileUp, FilterX, PiggyBank, Plus, ReceiptText, ScanLine, Search, Wallet, X } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import {
  Button,
  Chip,
  EmptyState,
  Input,
  PageHeader,
  SegmentedControl,
  Select,
  Spinner,
  buttonClasses,
} from "@/components/ui";
import { CategoryIcon } from "@/components/category-icon";
import type { AccountOption } from "@/features/accounts/calc";
import { categoryName, type Category } from "@/lib/categories";
import { cn } from "@/lib/cn";
import { formatDate } from "@/lib/dates";
import type { TransactionKind } from "@/lib/db/schema";
import { routes } from "@/lib/site";
import { BUDGETS_PATH, IMPORT_PATH } from "../paths";
import { formatMonthLabel, type PeriodSlug, type ResolvedPeriod } from "../period";
import type { DayTotal, TransactionDTO } from "../types";
import { BudgetTeaser, CategoryBreakdown, SummaryTiles, type BreakdownItem, type BudgetTeaserData, type SummaryData } from "./period-overview";
import { PeriodControl } from "./period-control";
import { TransactionFormSheet } from "./transaction-form-sheet";
import { TransactionList } from "./transaction-list";
import { useUrlParams } from "./use-url-params";

export type KindFilter = "todos" | "gastos" | "ingresos";

export type InitialSheet = { mode: "new"; kind: TransactionKind } | { mode: "edit"; transaction: TransactionDTO } | null;

export interface MovementsViewProps {
  baseCurrency: string;
  categories: Category[];
  accounts: AccountOption[];
  today: string;
  currentMonth: string;
  period: ResolvedPeriod;
  summary: SummaryData;
  breakdown: BreakdownItem[];
  budgets: BudgetTeaserData;
  transactions: TransactionDTO[];
  dayTotals: DayTotal[];
  /** Movimientos que cumplen los filtros (para "Cargar más"). */
  total: number;
  /** El usuario tiene algún movimiento (en cualquier fecha). */
  hasAny: boolean;
  /** Fecha del movimiento más reciente (para avisar si está fuera del periodo que se mira). */
  latestDate: string | null;
  filters: { kind: KindFilter; categoryId: string | null; /** Id de cuenta o "ninguna". */ accountId: string | null; q: string };
  page: number;
  pageSize: number;
  /** Última página que el servidor sirve (`?pagina=` se acota a este valor). */
  maxPages?: number;
  /** Hoja abierta desde la URL (`?nuevo=` / `?editar=`). */
  initialSheet: InitialSheet;
  /** Clave de la hoja pedida en la URL: si cambia, se abre. */
  sheetKey: string | null;
}

type SheetState = { open: boolean; kind: TransactionKind; transaction: TransactionDTO | null };

function sheetFrom(initial: InitialSheet): SheetState {
  if (!initial) return { open: false, kind: "expense", transaction: null };
  if (initial.mode === "new") return { open: true, kind: initial.kind, transaction: null };
  return { open: true, kind: initial.transaction.kind, transaction: initial.transaction };
}

export function MovementsView(props: MovementsViewProps) {
  const { baseCurrency, categories, accounts, period, filters, transactions, total, page, pageSize } = props;
  const { t, locale, lang } = useI18n();
  const router = useRouter();
  const { update, hrefWith, isPending } = useUrlParams();

  // ── Hoja de alta/edición (sincronizada con ?nuevo= / ?editar=) ──
  const [sheet, setSheet] = useState<SheetState>(() => sheetFrom(props.initialSheet));
  const [seenKey, setSeenKey] = useState(props.sheetKey);
  if (props.sheetKey !== seenKey) {
    setSeenKey(props.sheetKey);
    if (props.initialSheet) setSheet(sheetFrom(props.initialSheet));
  }

  const openNew = (kind: TransactionKind = "expense") => {
    setSheet({ open: true, kind, transaction: null });
    window.history.replaceState(null, "", hrefWith({ nuevo: kind === "income" ? "ingreso" : "gasto", editar: null, pagina: page > 1 ? String(page) : null }));
  };
  const openEdit = (tx: TransactionDTO) => {
    setSheet({ open: true, kind: tx.kind, transaction: tx });
    window.history.replaceState(null, "", hrefWith({ editar: tx.id, nuevo: null, pagina: page > 1 ? String(page) : null }));
  };
  const closeSheet = () => {
    setSheet((s) => ({ ...s, open: false }));
    router.replace(hrefWith({ nuevo: null, editar: null, pagina: page > 1 ? String(page) : null }), { scroll: false });
  };

  // ── Búsqueda con espera (?q=) ──
  // Estado local: no se sobrescribe con la URL para no pisar lo que se está escribiendo.
  const [q, setQ] = useState(filters.q);
  useEffect(() => {
    if (q.trim() === filters.q) return;
    const timer = window.setTimeout(() => update({ q: q.trim() || null }), 350);
    return () => window.clearTimeout(timer);
  }, [q, filters.q, update]);

  // ── Filtros ──
  const kindValue: TransactionKind | null = filters.kind === "gastos" ? "expense" : filters.kind === "ingresos" ? "income" : null;
  const usage = useMemo(() => new Map(props.breakdown.map((b, i) => [b.categoryId, i])), [props.breakdown]);
  const chipCategories = useMemo(
    () =>
      categories
        .filter((c) => (kindValue ? c.kind === kindValue : true))
        .map((c, i) => ({ c, order: usage.has(c.id) ? (usage.get(c.id) as number) : 1000 + i }))
        .sort((a, b) => a.order - b.order)
        .map((x) => x.c),
    [categories, kindValue, usage],
  );
  const hasFilters = filters.kind !== "todos" || Boolean(filters.categoryId) || Boolean(filters.accountId) || Boolean(filters.q);
  const selectedCategory = filters.categoryId ? categories.find((c) => c.id === filters.categoryId) ?? null : null;

  const setKind = (k: KindFilter) => {
    const nextKind: TransactionKind | null = k === "gastos" ? "expense" : k === "ingresos" ? "income" : null;
    const keepCategory = selectedCategory && (!nextKind || selectedCategory.kind === nextKind);
    update({ tipo: k === "todos" ? null : k, categoria: keepCategory ? filters.categoryId : null });
  };
  const setCategory = (id: string | null) => update({ categoria: id });
  const clearFilters = () => {
    setQ("");
    update({ tipo: null, categoria: null, cuenta: null, q: null });
  };
  const setPill = (slug: PeriodSlug) => update({ periodo: slug === "este-mes" ? null : slug, mes: null });
  const setMonth = (month: string) =>
    update(month === props.currentMonth ? { mes: null, periodo: null } : { mes: month, periodo: null });

  const shown = transactions.length;
  // El movimiento más reciente cae fuera de lo que se está mirando (p. ej. un ticket antiguo recién escaneado).
  const elsewhere =
    props.latestDate && (props.latestDate < period.from || props.latestDate > period.to) ? props.latestDate : null;
  const maxPages = props.maxPages ?? Number.POSITIVE_INFINITY;
  // En la última página permitida "Cargar más" no traería nada nuevo: se invita a acotar.
  const capped = shown < total && page >= maxPages;
  const canLoadMore = shown < total && !capped;

  return (
    <>
      <PageHeader
        title={t("Movimientos", "Transactions")}
        actions={
          <>
            <Link
              href={BUDGETS_PATH}
              aria-label={t("Presupuestos", "Budgets")}
              className={cn(buttonClasses({ variant: "secondary", size: "sm" }), "px-3 sm:px-4")}
            >
              <PiggyBank aria-hidden className="size-4" />
              <span className="hidden sm:inline">{t("Presupuestos", "Budgets")}</span>
            </Link>
            <Button size="sm" leftIcon={<Plus strokeWidth={2.6} />} onClick={() => openNew("expense")}>
              {t("Añadir", "Add")}
            </Button>
          </>
        }
        className="pb-4"
      />

      <PeriodControl period={period} currentMonth={props.currentMonth} onPill={setPill} onMonth={setMonth} className="mb-5" />

      <div className="flex flex-col gap-6 lg:grid lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start lg:gap-8">
        {/* Resumen (columna derecha en escritorio) */}
        <aside className="flex flex-col gap-4 lg:sticky lg:top-6 lg:col-start-2 lg:row-start-1">
          <SummaryTiles summary={props.summary} currency={baseCurrency} periodLabel={period.label} />
          <CategoryBreakdown
            items={props.breakdown}
            categories={categories}
            currency={baseCurrency}
            totalCents={props.summary.expenseCents}
            selectedId={filters.categoryId}
            onSelect={setCategory}
          />
          <BudgetTeaser data={props.budgets} currency={baseCurrency} />
        </aside>

        {/* Lista */}
        <section aria-labelledby="mov-list-title" className="flex min-w-0 flex-col gap-4 lg:col-start-1 lg:row-start-1">
          <h2 id="mov-list-title" className="sr-only">
            {t("Lista de movimientos", "Transaction list")}
          </h2>

          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <SegmentedControl<KindFilter>
                ariaLabel={t("Tipo de movimiento", "Transaction type")}
                size="md"
                fullWidth
                className="sm:w-auto sm:min-w-72"
                value={filters.kind}
                onChange={setKind}
                options={[
                  { value: "todos", label: t("Todos", "All") },
                  { value: "gastos", label: t("Gastos", "Expenses") },
                  { value: "ingresos", label: t("Ingresos", "Income") },
                ]}
              />
              <div className="relative min-w-0 flex-1">
                <label htmlFor="mov-search" className="sr-only">
                  {t("Buscar por comercio o nota", "Search by merchant or note")}
                </label>
                <Input
                  id="mov-search"
                  type="search"
                  inputMode="search"
                  enterKeyHint="search"
                  autoComplete="off"
                  leftIcon={<Search />}
                  placeholder={t("Buscar comercio o nota", "Search merchant or note")}
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") update({ q: q.trim() || null });
                  }}
                  className="rounded-pill pr-11 [&::-webkit-search-cancel-button]:hidden"
                />
                {q && (
                  <button
                    type="button"
                    aria-label={t("Borrar búsqueda", "Clear search")}
                    onClick={() => {
                      setQ("");
                      update({ q: null });
                    }}
                    className="absolute right-1 top-1/2 grid size-10 -translate-y-1/2 place-items-center rounded-full text-fg-subtle hover:bg-surface-sunken hover:text-fg"
                  >
                    <X aria-hidden className="size-4" />
                  </button>
                )}
              </div>
            </div>

            {accounts.length > 0 && (
              <Select
                aria-label={t("Filtrar por cuenta", "Filter by account")}
                value={filters.accountId ?? ""}
                onChange={(e) => update({ cuenta: e.target.value || null })}
                className="h-11 rounded-pill text-sm font-medium"
              >
                <option value="">{t("Todas las cuentas", "All accounts")}</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
                <option value="ninguna">{t("Sin cuenta", "No account")}</option>
              </Select>
            )}

            <div
              role="group"
              aria-label={t("Filtrar por categoría", "Filter by category")}
              className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 py-1 sm:-mx-6 sm:px-6 lg:mx-0 lg:px-0 [mask-image:linear-gradient(90deg,transparent,#000_16px,#000_calc(100%-24px),transparent)] lg:[mask-image:none]"
            >
              <Chip selected={!filters.categoryId} onClick={() => setCategory(null)}>
                {t("Todas", "All")}
              </Chip>
              {chipCategories.map((c) => (
                <Chip
                  key={c.id}
                  selected={filters.categoryId === c.id}
                  onClick={() => setCategory(filters.categoryId === c.id ? null : c.id)}
                  icon={<CategoryIcon name={c.icon} style={{ color: c.color }} />}
                >
                  {categoryName(c, lang)}
                </Chip>
              ))}
            </div>
          </div>

          <div className="flex min-h-6 items-center gap-3 px-1 text-sm text-fg-muted">
            <span aria-live="polite" className="mr-auto">
              {total === 0 ? "" : `${total} ${total === 1 ? t("movimiento", "transaction") : t("movimientos", "transactions")}`}
              {selectedCategory ? ` ${t("en", "in")} ${categoryName(selectedCategory, lang)}` : ""}
            </span>
            {isPending && <Spinner size="sm" label={t("Actualizando", "Updating")} />}
            {props.hasAny && (
              <Link
                href={IMPORT_PATH}
                className="-my-2.5 -mr-2 inline-flex min-h-11 items-center gap-1.5 rounded-pill px-2 font-medium text-brand-fg transition-colors hover:bg-surface-sunken"
              >
                <FileUp aria-hidden className="size-4" />
                {t("Importar CSV", "Import CSV")}
              </Link>
            )}
          </div>

          <div className={cn("transition-opacity duration-200", isPending && "opacity-60")}>
            {shown > 0 ? (
              <TransactionList
                transactions={transactions}
                categories={categories}
                accounts={accounts}
                baseCurrency={baseCurrency}
                dayTotals={props.dayTotals}
                onSelect={openEdit}
                today={props.today}
              />
            ) : !props.hasAny ? (
              <EmptyState
                icon={<Wallet />}
                title={t("Aún no tienes movimientos", "No transactions yet")}
                description={t("Apunta tu primer gasto en segundos, escanea un ticket y lo rellenamos por ti o trae el CSV de tu banco.", "Add your first expense in seconds, scan a receipt and we'll fill it in for you, or bring your bank's CSV.")}
                action={
                  <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:justify-center">
                    <Button leftIcon={<Plus strokeWidth={2.6} />} onClick={() => openNew("expense")}>
                      {t("Añadir gasto", "Add expense")}
                    </Button>
                    <Link href={routes.scan} className={buttonClasses({ variant: "secondary" })}>
                      <ScanLine aria-hidden className="size-[18px]" />
                      {t("Escanear ticket", "Scan receipt")}
                    </Link>
                    <Link href={IMPORT_PATH} className={buttonClasses({ variant: "secondary" })}>
                      <FileUp aria-hidden className="size-[18px]" />
                      {t("Importar CSV", "Import CSV")}
                    </Link>
                  </div>
                }
                className="rounded-card border border-dashed border-line-strong"
              />
            ) : hasFilters ? (
              <EmptyState
                icon={<FilterX />}
                title={t("Nada con estos filtros", "Nothing matches these filters")}
                description={t(
                  `No hay movimientos que coincidan en ${period.label.toLocaleLowerCase("es")}.`,
                  `No matching transactions in this period (${period.label}).`,
                )}
                action={
                  <Button variant="secondary" onClick={clearFilters}>
                    {t("Quitar filtros", "Clear filters")}
                  </Button>
                }
                className="rounded-card border border-dashed border-line-strong"
              />
            ) : (
              <EmptyState
                icon={<ReceiptText />}
                title={t("Sin movimientos en este periodo", "No transactions in this period")}
                description={
                  elsewhere
                    ? t(
                        `Tu movimiento más reciente es del ${formatDate(elsewhere, "medium", locale)}.`,
                        `Your latest transaction is from ${formatDate(elsewhere, "medium", locale)}.`,
                      )
                    : t("Cambia de periodo o apunta lo que hayas gastado.", "Switch period or add what you've spent.")
                }
                action={
                  <div className="flex flex-col gap-2 sm:flex-row">
                    {elsewhere && (
                      <Button variant="secondary" onClick={() => setMonth(elsewhere.slice(0, 7))}>
                        {t("Ver", "View")} {formatMonthLabel(elsewhere.slice(0, 7), locale)}
                      </Button>
                    )}
                    <Button leftIcon={<Plus strokeWidth={2.6} />} onClick={() => openNew("expense")}>
                      {t("Añadir gasto", "Add expense")}
                    </Button>
                    <Button variant="secondary" onClick={() => setPill("todo")}>
                      {t("Ver todo", "View all")}
                    </Button>
                  </div>
                }
                className="rounded-card border border-dashed border-line-strong"
              />
            )}
          </div>

          {canLoadMore && (
            <div className="flex flex-col items-center gap-2 pt-1">
              <Button
                variant="secondary"
                loading={isPending}
                onClick={() => update({ pagina: String(page + 1) })}
                className="min-w-44"
              >
                {t("Cargar más", "Load more")}
              </Button>
              <p className="text-xs text-fg-subtle">
                {t(`Ves ${shown} de ${total}`, `Showing ${shown} of ${total}`)}
              </p>
            </div>
          )}
          {capped && (
            <p className="text-center text-xs text-fg-subtle">
              {t(
                `Ves los ${shown} más recientes de ${total}. Elige un periodo más corto o filtra para ver el resto.`,
                `Showing the latest ${shown} of ${total}. Choose a shorter period or add a filter to see the rest.`,
              )}
            </p>
          )}
          {!canLoadMore && !capped && shown > pageSize && <p className="text-center text-xs text-fg-subtle">{t("Ya lo ves todo", "That's everything")}</p>}
        </section>
      </div>

      <TransactionFormSheet
        open={sheet.open}
        onClose={closeSheet}
        transaction={sheet.transaction}
        defaultKind={sheet.kind}
        categories={categories}
        accounts={accounts}
        defaultAccountId={filters.accountId}
        baseCurrency={baseCurrency}
      />
    </>
  );
}
