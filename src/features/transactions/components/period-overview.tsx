"use client";

import { useState } from "react";
import Link from "@/components/host/link";
import { ArrowDownLeft, ArrowUpRight, ChevronRight, Info, PiggyBank } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import { DonutChart } from "@/components/charts";
import { AnimatedNumber, Badge, Card, CardDescription, CardHeader, CardTitle, IconTile, ProgressBar } from "@/components/ui";
import { categoryName, findCategory, type Category } from "@/lib/categories";
import { cn } from "@/lib/cn";
import { formatMoney, formatPercent } from "@/lib/money";
import { BUDGETS_PATH } from "../paths";
import { capitalize } from "../period";
import { CategoryTile } from "./category-tile";

export interface SummaryData {
  incomeCents: number;
  expenseCents: number;
  netCents: number;
  count: number;
  approximate: boolean;
}

export function ApproximateHint({ className }: { className?: string }) {
  const { t } = useI18n();
  return (
    <p className={cn("flex items-start gap-1.5 text-xs text-fg-muted", className)}>
      <Info aria-hidden className="mt-px size-3.5 shrink-0" />
      {t("Importe aproximado: algún tipo de cambio no está disponible ahora mismo.", "Approximate amount: an exchange rate isn't available right now.")}
    </p>
  );
}

/** Balance del periodo (tarjeta de marca) + ingresos y gastos. */
export function SummaryTiles({ summary, currency, periodLabel }: { summary: SummaryData; currency: string; periodLabel: string }) {
  const { t, locale } = useI18n();
  const fmt = (n: number) => formatMoney(Math.round(n), currency, { locale });
  const fmtSigned = (n: number) => formatMoney(Math.round(n), currency, { locale, signed: true });
  // Importes largos (≥ 1 millón) no caben a 40 px en 360 px de ancho: se reduce la cifra.
  const longNet = fmtSigned(summary.netCents).length > 12;
  // Las cifras no llevan espacios partibles: sin esto desbordan la rejilla en móvil.
  const wrap = "min-w-0 whitespace-normal! [overflow-wrap:anywhere]";
  return (
    <section aria-label={t("Resumen del periodo", "Period summary")} className="flex flex-col gap-3">
      <Card variant="brand" radius="blob" className="overflow-hidden">
        <div aria-hidden className="pointer-events-none absolute -right-16 -top-20 size-56 rounded-full bg-white/10 blur-2xl" />
        <p className="text-sm font-medium text-white/95">Balance · {capitalize(periodLabel)}</p>
        <AnimatedNumber
          value={summary.netCents}
          format={fmtSigned}
          className={cn(
            "mt-1 block font-display font-extrabold leading-none tracking-[-0.04em]",
            longNet ? "text-[32px] sm:text-4xl" : "text-[40px] sm:text-5xl",
            wrap,
          )}
        />
        <p className="mt-2 text-sm text-white/95">
          {summary.count === 0
            ? t("Sin movimientos en este periodo", "No transactions in this period")
            : `${summary.count} ${summary.count === 1 ? t("movimiento", "transaction") : t("movimientos", "transactions")}`}
        </p>
      </Card>
      <div className="grid grid-cols-2 gap-3">
        <Card padding="sm" className="flex min-w-0 flex-col gap-2">
          <span className="flex items-center gap-2 text-sm font-medium text-fg-muted">
            <IconTile icon={<ArrowDownLeft />} color="var(--success)" size="sm" shape="circle" />
            {t("Ingresos", "Income")}
          </span>
          <AnimatedNumber value={summary.incomeCents} format={fmt} className={cn("font-display text-xl font-bold text-success-fg", wrap)} />
        </Card>
        <Card padding="sm" className="flex min-w-0 flex-col gap-2">
          <span className="flex items-center gap-2 text-sm font-medium text-fg-muted">
            <IconTile icon={<ArrowUpRight />} color="var(--fg-muted)" size="sm" shape="circle" />
            {t("Gastos", "Expenses")}
          </span>
          <AnimatedNumber value={summary.expenseCents} format={fmt} className={cn("font-display text-xl font-bold text-fg", wrap)} />
        </Card>
      </div>
      {summary.approximate && <ApproximateHint className="px-1" />}
    </section>
  );
}

export interface BreakdownItem {
  categoryId: string;
  totalCents: number;
  count: number;
  share: number;
}

const LEGEND_PREVIEW = 5;

/** Donut de gastos por categoría con leyenda pulsable que filtra la lista. */
export function CategoryBreakdown({
  items,
  categories,
  currency,
  totalCents,
  selectedId,
  onSelect,
}: {
  items: BreakdownItem[];
  categories: Category[];
  currency: string;
  totalCents: number;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
}) {
  const { t, locale, lang } = useI18n();
  const [expanded, setExpanded] = useState(false);
  const resolved = items.map((i) => ({ ...i, category: findCategory(i.categoryId, categories, "expense") }));
  const selected = resolved.find((r) => r.categoryId === selectedId) ?? null;
  const selectedIndex = selected ? resolved.indexOf(selected) : -1;
  const visible = expanded ? resolved : resolved.slice(0, Math.max(LEGEND_PREVIEW, selectedIndex + 1));

  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2">{t("En qué gastas", "Where your money goes")}</CardTitle>
        <CardDescription>{t("Toca una categoría para ver sus movimientos", "Tap a category to see its transactions")}</CardDescription>
      </CardHeader>
      {resolved.length === 0 ? (
        <p className="rounded-card bg-surface-sunken px-4 py-6 text-center text-sm text-fg-muted">{t("Sin gastos en este periodo.", "No expenses in this period.")}</p>
      ) : (
        <>
          <div className="flex justify-center">
            <DonutChart
              size={184}
              thickness={20}
              segments={resolved.map((r) => ({ id: r.categoryId, label: categoryName(r.category, lang), value: r.totalCents, color: r.category.color }))}
              selectedId={selectedId}
              onSelect={onSelect}
              formatValue={(n) => formatMoney(n, currency, { locale })}
              ariaLabel={t("Gastos por categoría", "Expenses by category")}
              centerLabel={
                <>
                  <span className="line-clamp-1 text-xs font-medium text-fg-muted">{selected ? categoryName(selected.category, lang) : t("Total gastado", "Total spent")}</span>
                  <span className="money mt-0.5 text-lg font-bold text-fg">
                    {formatMoney(selected ? selected.totalCents : totalCents, currency, { locale, compact: (selected?.totalCents ?? totalCents) >= 10_000_000 })}
                  </span>
                  {selected && (
                    <span className="money text-xs font-semibold text-fg-muted">{formatPercent(selected.share, { locale, signed: false, digits: 0 })}</span>
                  )}
                </>
              }
            />
          </div>
          <ul className="mt-4 flex flex-col gap-0.5">
            {visible.map((r) => {
              const active = r.categoryId === selectedId;
              return (
                <li key={r.categoryId}>
                  <button
                    type="button"
                    aria-pressed={active}
                    onClick={() => onSelect(active ? null : r.categoryId)}
                    className={cn(
                      "flex min-h-12 w-full items-center gap-3 rounded-btn px-2 py-1.5 text-left transition-[background-color,transform] duration-200 ease-out-quart active:scale-[0.985]",
                      active ? "bg-brand-500/10" : "hover:bg-surface-sunken",
                    )}
                  >
                    <CategoryTile category={r.category} size="sm" />
                    <span className="min-w-0 flex-1">
                      <span className={cn("block truncate text-sm", active ? "font-semibold text-fg" : "font-medium text-fg")}>
                        {categoryName(r.category, lang)}
                      </span>
                      <span className="mt-1 block h-1 overflow-hidden rounded-pill bg-surface-sunken">
                        <span
                          className="block h-full rounded-pill"
                          style={{ width: `${Math.max(2, r.share * 100)}%`, backgroundColor: r.category.color }}
                        />
                      </span>
                    </span>
                    {/* Ancho mínimo común: las barras se comparan entre sí y tienen que medir lo mismo. */}
                    <span className="min-w-20 shrink-0 text-right">
                      <span className="money block text-sm font-semibold text-fg">{formatMoney(r.totalCents, currency, { locale })}</span>
                      <span className="money block text-xs text-fg-subtle">{formatPercent(r.share, { locale, signed: false, digits: 0 })}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          {resolved.length > visible.length || expanded ? (
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="mt-2 h-11 w-full rounded-btn text-sm font-semibold text-brand-fg transition-colors hover:bg-brand-500/10"
            >
              {expanded ? t("Ver menos", "Show less") : t(`Ver las ${resolved.length} categorías`, `Show all ${resolved.length} categories`)}
            </button>
          ) : null}
        </>
      )}
    </Card>
  );
}

export interface BudgetTeaserData {
  count: number;
  spentCents: number;
  limitCents: number;
  overCount: number;
}

/** Acceso a presupuestos con el progreso global del mes. */
export function BudgetTeaser({ data, currency }: { data: BudgetTeaserData; currency: string }) {
  const { t, locale } = useI18n();
  const ratio = data.limitCents > 0 ? data.spentCents / data.limitCents : 0;
  return (
    <Link
      href={BUDGETS_PATH}
      className="group flex items-center gap-3 rounded-card border border-line bg-surface p-4 shadow-e1 transition-[transform,box-shadow] duration-300 ease-out-expo hover:-translate-y-0.5 hover:shadow-e3 active:scale-[0.985]"
    >
      <IconTile icon={<PiggyBank />} size="md" />
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-display text-[15px] font-semibold text-fg">{t("Presupuestos", "Budgets")}</span>
          {data.overCount > 0 && (
            <Badge size="sm" tone="danger">
              {data.overCount} {t(`superado${data.overCount === 1 ? "" : "s"}`, "exceeded")}
            </Badge>
          )}
        </span>
        {data.count === 0 ? (
          <span className="mt-0.5 block text-sm text-fg-muted">{t("Ponte un límite mensual por categoría", "Set a monthly limit for each category")}</span>
        ) : (
          <>
            <span className="mt-0.5 block text-sm text-fg-muted">
              {formatMoney(data.spentCents, currency, { locale })} {t("de", "of")} {formatMoney(data.limitCents, currency, { locale })} {t("este mes", "this month")}
            </span>
            <ProgressBar value={ratio} autoTone size="sm" className="mt-2" ariaLabel={t("Presupuesto usado este mes", "Budget used this month")} />
          </>
        )}
      </span>
      <ChevronRight aria-hidden className="size-5 shrink-0 text-fg-subtle transition-transform group-hover:translate-x-0.5" />
    </Link>
  );
}
