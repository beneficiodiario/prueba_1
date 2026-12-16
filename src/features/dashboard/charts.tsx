"use client";

import { BarChart, DonutChart, type BarDatum, type DonutSegment } from "@/components/charts";
import { useI18n } from "@/components/i18n/provider";
import { formatMoney } from "@/lib/money";

/** Ingresos frente a gastos de los últimos meses. */
export function CashflowBars({
  months,
  currency,
}: {
  months: { label: string; incomeCents: number; expenseCents: number }[];
  currency: string;
}) {
  const { t, locale } = useI18n();
  const data: BarDatum[] = months.map((m) => ({
    label: m.label,
    values: [
      { key: "income", value: m.incomeCents },
      { key: "expense", value: m.expenseCents },
    ],
  }));
  return (
    <BarChart
      data={data}
      series={[
        // brand-500 sobre blanco (2,5:1) y brand-800 sobre la superficie oscura (2,6:1) no llegaban
        // al 3:1 de WCAG 1.4.11, y dos azules se confundían. Verde = ingreso como en el resto de la app;
        // ambos tokens tienen variante clara/oscura con contraste ≥ 4,5:1 sobre la superficie.
        { key: "income", label: t("Ingresos", "Income"), color: "var(--success-fg)" },
        { key: "expense", label: t("Gastos", "Expenses"), color: "var(--brand-fg)" },
      ]}
      height={200}
      formatValue={(n) => formatMoney(Math.round(n), currency, { locale, compact: Math.abs(n) >= 1_000_000, trimZeros: true })}
      ariaLabel={t("Ingresos y gastos de los últimos meses", "Income and expenses over the last few months")}
    />
  );
}

/** Reparto del gasto del mes por categoría. */
export function CategoryDonut({
  segments,
  totalCents,
  currency,
  compact = false,
}: {
  segments: DonutSegment[];
  totalCents: number;
  currency: string;
  /** Anillo pequeño, sin el total dentro (para ponerlo al lado). */
  compact?: boolean;
}) {
  const { t, locale } = useI18n();
  return (
    <DonutChart
      segments={segments}
      size={compact ? 92 : 168}
      thickness={compact ? 12 : 22}
      formatValue={(n) => formatMoney(Math.round(n), currency, { locale })}
      ariaLabel={t("Gasto del mes por categoría", "This month's spending by category")}
      centerLabel={compact ? null : (
        <span className="flex flex-col items-center leading-tight">
          <span className="text-xs text-fg-subtle">{t("Gastado", "Spent")}</span>
          <span className="money text-lg font-bold text-fg">
            {formatMoney(totalCents, currency, { locale, trimZeros: true, compact: totalCents >= 10_000_000 })}
          </span>
        </span>
      )}
    />
  );
}
