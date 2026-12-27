"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useDownload } from "@/components/host/host";
import Link from "@/components/host/link";
import { useReplaceUrl, useRouter } from "@/components/host/navigation";
import { FileSpreadsheet, FileUp, FilterX, ListChecks, PiggyBank, Plus, ReceiptText, Search, Smartphone, Wallet, Wand2, X } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import {
  Button,
  Card,
  Chip,
  EmptyState,
  Input,
  PageHeader,
  SegmentedControl,
  Select,
  Spinner,
  buttonClasses,
  toast,
} from "@/components/ui";
import { CategoryIcon } from "@/components/category-icon";
import type { AccountOption } from "@/features/accounts/calc";
import { MonthReviewLink } from "@/features/month-review/components/review-link";
import { SelectionBar } from "@/features/rules/components/selection-bar";
import { TagTotals, type TagTotalItem } from "@/features/rules/components/tag-totals";
import { NO_TAG, type TagOption } from "@/features/rules/types";
import { categoryName, type Category } from "@/lib/categories";
import { cn } from "@/lib/cn";
import { formatDate } from "@/lib/dates";
import { downloadFile } from "@/lib/download";
import type { TransactionKind, TransactionRule } from "@/lib/db/schema";
import { routes } from "@/lib/site";
import { movementsParams, type KindFilter } from "../filters";
import { BUDGETS_PATH, IMPORT_PATH } from "../paths";
import { formatMonthLabel, type PeriodSlug, type ResolvedPeriod } from "../period";
import type { DayTotal, TransactionDTO } from "../types";
import { BudgetTeaser, CategoryBreakdown, SummaryTiles, type BreakdownItem, type BudgetTeaserData, type SummaryData } from "./period-overview";
import { PeriodControl } from "./period-control";
import { TransactionFormSheet } from "./transaction-form-sheet";
import { TransactionList } from "./transaction-list";
import { useUrlParams } from "./use-url-params";

export type InitialSheet = { mode: "new"; kind: TransactionKind } | { mode: "edit"; transaction: TransactionDTO } | null;

export interface MovementsViewProps {
  /** Aviso bajo la cabecera (pagos del móvil por confirmar). */
  notice?: ReactNode;
  baseCurrency: string;
  categories: Category[];
  accounts: AccountOption[];
  tags: TagOption[];
  /** Sumas por etiqueta en el periodo. */
  tagTotals: TagTotalItem[];
  /** Reglas de la persona: el formulario propone con ellas categoría y etiquetas. */
  rules: TransactionRule[];
  today: string;
  currentMonth: string;
  period: ResolvedPeriod;
  summary: SummaryData;
  breakdown: BreakdownItem[];
  budgets: BudgetTeaserData;
  /** Mes cuyo cierre se enlaza. */
  reviewMonth: string | null;
  transactions: TransactionDTO[];
  dayTotals: DayTotal[];
  /** Movimientos que cumplen los filtros (para "Cargar más"). */
  total: number;
  /** El usuario tiene algún movimiento (en cualquier fecha). */
  hasAny: boolean;
  /** Fecha del movimiento más reciente (para avisar si está fuera del periodo que se mira). */
  latestDate: string | null;
  filters: { kind: KindFilter; categoryId: string | null; /** Id de cuenta o "ninguna". */ accountId: string | null; /** Id de etiqueta o "ninguna". */ tagId: string | null; q: string };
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
  const { baseCurrency, categories, accounts, tags, period, filters, transactions, total, page, pageSize } = props;
  const { t, locale, lang } = useI18n();
  const router = useRouter();
  const replaceUrl = useReplaceUrl();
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
    replaceUrl(hrefWith({ nuevo: kind === "income" ? "ingreso" : "gasto", editar: null, pagina: page > 1 ? String(page) : null }));
  };
  const openEdit = (tx: TransactionDTO) => {
    setSheet({ open: true, kind: tx.kind, transaction: tx });
    replaceUrl(hrefWith({ editar: tx.id, nuevo: null, pagina: page > 1 ? String(page) : null }));
  };
  const closeSheet = () => {
    setSheet((s) => ({ ...s, open: false }));
    router.replace(hrefWith({ nuevo: null, editar: null, pagina: page > 1 ? String(page) : null }), { scroll: false });
  };

  // ── Selección de varios para etiquetarlos (null = no se está eligiendo) ──
  const [selection, setSelection] = useState<ReadonlySet<string> | null>(null);
  const selected = selection ? transactions.filter((tx) => selection.has(tx.id)) : [];
  const toggleSelected = (tx: TransactionDTO) =>
    setSelection((prev) => {
      const next = new Set(prev);
      if (!next.delete(tx.id)) next.add(tx.id);
      return next;
    });

  // ── Excel con todo lo que cumple los filtros, no solo lo cargado ──
  const [exporting, setExporting] = useState(false);
  const download = useDownload(downloadFile);
  const exportExcel = async () => {
    if (exporting) return;
    setExporting(true);
    const params = new URLSearchParams({ format: "xlsx", scope: "movements", ...movementsParams(filters, period) });
    const error = await download(`/api/export?${params}`, "movimientos.xlsx", t);
    setExporting(false);
    if (error) toast.error(error);
    else toast.success(t("Movimientos exportados", "Transactions exported"));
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
  const hasFilters = filters.kind !== "todos" || Boolean(filters.categoryId) || Boolean(filters.accountId) || Boolean(filters.tagId) || Boolean(filters.q);
  const selectedCategory = filters.categoryId ? categories.find((c) => c.id === filters.categoryId) ?? null : null;

  const setKind = (k: KindFilter) => {
    const nextKind: TransactionKind | null = k === "gastos" ? "expense" : k === "ingresos" ? "income" : null;
    const keepCategory = selectedCategory && (!nextKind || selectedCategory.kind === nextKind);
    update({ tipo: k === "todos" ? null : k, categoria: keepCategory ? filters.categoryId : null });
  };
  const setCategory = (id: string | null) => update({ categoria: id });
  const setTag = (id: string | null) => update({ etiqueta: id });
  const selectedTag = tags.find((tag) => tag.id === filters.tagId);
  const clearFilters = () => {
    setQ("");
    update({ tipo: null, categoria: null, cuenta: null, etiqueta: null, q: null });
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

  const header = (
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
          <Link
            href={routes.rules}
            aria-label={t("Reglas y etiquetas", "Rules and tags")}
            className={cn(buttonClasses({ variant: "secondary", size: "sm" }), "px-3 sm:px-4", props.hasAny && "max-sm:hidden")}
          >
            <Wand2 aria-hidden className="size-4" />
            <span className="hidden sm:inline">{t("Reglas", "Rules")}</span>
          </Link>
          {props.hasAny ? (
            <Button size="sm" leftIcon={<Plus strokeWidth={2.6} />} onClick={() => openNew("expense")}>
              {t("Añadir", "Add")}
            </Button>
          ) : null}
        </>
      }
      className="pb-4"
    />
  );
  // Con clave: al apuntar el primer movimiento la pantalla cambia de forma y la hoja tiene que seguir siendo la misma.
  const form = (
    <TransactionFormSheet
      key="hoja"
      open={sheet.open}
      onClose={closeSheet}
      transaction={sheet.transaction}
      defaultKind={sheet.kind}
      categories={categories}
      accounts={accounts}
      tags={tags}
      rules={props.rules}
      defaultAccountId={filters.accountId}
      baseCurrency={baseCurrency}
    />
  );

  // Sin nada apuntado no hay periodo, filtros ni totales que mirar: solo el primer paso.
  if (!props.hasAny) {
    return (
      <>
        {header}
        {props.notice}
        <Card padding="lg" radius="blob">
          <EmptyState
            icon={<Wallet />}
            title={t("Aún no tienes movimientos", "No transactions yet")}
            description={t("Apunta lo último que hayas gastado y aquí irás viendo en qué se va tu dinero.", "Add the last thing you spent money on and you'll start to see where your money goes.")}
            action={
              <div className="flex flex-col items-center gap-2">
                <Button size="lg" leftIcon={<Plus strokeWidth={2.6} />} onClick={() => openNew("expense")}>
                  {t("Apuntar un gasto", "Add an expense")}
                </Button>
                <Link href={IMPORT_PATH} className={buttonClasses({ variant: "ghost" })}>
                  <FileUp aria-hidden />
                  {t("Importar movimientos", "Import transactions")}
                </Link>
                <Link href={routes.phonePayments} className={buttonClasses({ variant: "ghost" })}>
                  <Smartphone aria-hidden />
                  {t("Pagos con el móvil", "Phone payments")}
                </Link>
              </div>
            }
          />
        </Card>
        {form}
      </>
    );
  }

  return (
    <>
      {header}
      {props.notice}
      <PeriodControl period={period} currentMonth={props.currentMonth} onPill={setPill} onMonth={setMonth} className="mb-5" />

      <div className="flex flex-col gap-6 lg:grid lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start lg:gap-8">
        {/* Resumen (columna derecha en escritorio) */}
        <aside aria-label={t("Resumen", "Summary")} className="flex flex-col gap-4 lg:sticky lg:top-[calc(var(--notice-h,0px)+1.5rem)] lg:col-start-2 lg:row-start-1">
          <SummaryTiles summary={props.summary} currency={baseCurrency} periodLabel={period.label} />
          <CategoryBreakdown
            items={props.breakdown}
            categories={categories}
            currency={baseCurrency}
            totalCents={props.summary.expenseCents}
            selectedId={filters.categoryId}
            onSelect={setCategory}
          />
          <TagTotals items={props.tagTotals} tags={tags} currency={baseCurrency} selectedId={filters.tagId} onSelect={setTag} />
          {props.reviewMonth && <MonthReviewLink month={props.reviewMonth} />}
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
              <div className="flex min-w-0 flex-1 items-center gap-2">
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
                {/* En móvil no cabe en la cabecera sin partirla en dos líneas. */}
                <Link
                  href={routes.rules}
                  aria-label={t("Reglas y etiquetas", "Rules and tags")}
                  className={cn(buttonClasses({ variant: "secondary", size: "sm" }), "size-12 shrink-0 rounded-full px-0 sm:hidden")}
                >
                  <Wand2 aria-hidden className="size-[18px]" />
                </Link>
              </div>
            </div>

            {(accounts.length > 0 || tags.length > 0) && (
              <div className="flex gap-2 [&>*]:min-w-0 [&>*]:flex-1">
                {accounts.length > 0 && (
                  <Select
                    aria-label={t("Filtrar por cuenta", "Filter by account")}
                    value={filters.accountId ?? ""}
                    onChange={(e) => update({ cuenta: e.target.value || null })}
                    className="h-11 truncate rounded-pill text-sm font-medium"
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
                {tags.length > 0 && (
                  <Select
                    aria-label={t("Filtrar por etiqueta", "Filter by tag")}
                    value={filters.tagId ?? ""}
                    onChange={(e) => setTag(e.target.value || null)}
                    className="h-11 truncate rounded-pill text-sm font-medium"
                  >
                    <option value="">{t("Todas las etiquetas", "All tags")}</option>
                    {tags.map((tag) => (
                      <option key={tag.id} value={tag.id}>
                        {tag.name}
                      </option>
                    ))}
                    <option value={NO_TAG}>{t("Sin etiquetas", "Untagged")}</option>
                  </Select>
                )}
              </div>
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

          <div className="flex min-h-6 flex-wrap items-center gap-x-3 px-1 text-sm text-fg-muted">
            <span aria-live="polite" className="mr-auto min-w-0">
              {total === 0 ? "" : `${total} ${total === 1 ? t("movimiento", "transaction") : t("movimientos", "transactions")}`}
              {selectedCategory ? ` ${t("en", "in")} ${categoryName(selectedCategory, lang)}` : ""}
              {total > 0 && selectedTag ? ` · ${selectedTag.name}` : ""}
            </span>
            {isPending && <Spinner size="sm" label={t("Actualizando", "Updating")} />}
            <div className="-my-2.5 -mr-2 ml-auto flex flex-wrap justify-end">
              {shown > 0 && !selection && (
                <button
                  type="button"
                  onClick={() => setSelection(new Set())}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-pill px-2 font-medium text-brand-fg transition-colors hover:bg-surface-sunken"
                >
                  <ListChecks aria-hidden className="size-4" />
                  {t("Seleccionar", "Select")}
                </button>
              )}
              {shown > 0 && !selection && (
                <button type="button" onClick={() => void exportExcel()} aria-disabled={exporting} className="inline-flex min-h-11 items-center gap-1.5 rounded-pill px-2 font-medium text-brand-fg transition-colors hover:bg-surface-sunken">
                  {exporting ? <Spinner size="sm" label={t("Preparando descarga", "Preparing download")} /> : <FileSpreadsheet aria-hidden className="size-4" />}
                  {t("Exportar", "Export")}
                  <span className="sr-only"> {t("a Excel", "to Excel")}</span>
                </button>
              )}
              <Link
                href={IMPORT_PATH}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-pill px-2 font-medium text-brand-fg transition-colors hover:bg-surface-sunken"
              >
                <FileUp aria-hidden className="size-4" />
                <span>
                  {t("Importar", "Import")}
                  <span className="max-sm:sr-only"> {t("movimientos", "transactions")}</span>
                </span>
              </Link>
              <Link
                href={routes.phonePayments}
                aria-label={t("Pagos con el móvil", "Phone payments")}
                className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-pill px-2 font-medium text-brand-fg transition-colors hover:bg-surface-sunken"
              >
                <Smartphone aria-hidden className="size-4" />
                <span className="max-sm:hidden">{t("Pagos con el móvil", "Phone payments")}</span>
              </Link>
            </div>
          </div>

          <div className={cn("transition-opacity duration-200", isPending && "opacity-60")}>
            {shown > 0 ? (
              <TransactionList
                transactions={transactions}
                categories={categories}
                accounts={accounts}
                tags={tags}
                selectedIds={selection ?? undefined}
                baseCurrency={baseCurrency}
                dayTotals={props.dayTotals}
                onSelect={selection ? toggleSelected : openEdit}
                today={props.today}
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

          {selection && (
            <SelectionBar
              selected={selected}
              total={shown}
              tags={tags}
              onSelectAll={() => setSelection(new Set(transactions.map((tx) => tx.id)))}
              onClear={() => setSelection(new Set())}
              onExit={() => setSelection(null)}
            />
          )}
        </section>
      </div>

      {form}
    </>
  );
}
