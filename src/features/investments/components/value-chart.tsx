"use client";

import { useState } from "react";
import { AreaChart } from "@/components/charts";
import { useI18n } from "@/components/i18n/provider";
import { SegmentedControl, Skeleton } from "@/components/ui";
import { formatDate, todayISO } from "@/lib/dates";
import type { Translate } from "@/lib/i18n";
import { formatMoney, formatPrice } from "@/lib/money";
import type { ChartRange } from "../types";
import { useValueSeries } from "./data";

const rangeOptions = (t: Translate): { value: ChartRange; label: string }[] => [
  { value: "1M", label: "1M" },
  { value: "3M", label: "3M" },
  { value: "6M", label: "6M" },
  { value: "1Y", label: t("1A", "1Y") },
  { value: "MAX", label: t("Todo", "All") },
];

/**
 * Gráfico de valor (cartera o un activo) con selector de rango. El último punto
 * se sustituye por el valor en vivo para que cuadre con la cifra grande.
 */
export function ValueChart({
  assetId,
  liveValueCents,
  baseCurrency,
  mode = "value",
  height = 200,
  defaultRange = "3M",
}: {
  assetId?: string;
  liveValueCents?: number;
  baseCurrency: string;
  /** "price": precio del activo en su moneda (solo con assetId). */
  mode?: "value" | "price";
  height?: number;
  defaultRange?: ChartRange;
}) {
  const { t, locale } = useI18n();
  const [range, setRange] = useState<ChartRange>(defaultRange);
  const { data, error, isLoading } = useValueSeries(range, assetId);

  let chartData: { label: string; value: number }[] = [];
  let format: (n: number) => string = (n) => formatMoney(Math.round(n), baseCurrency, { locale });
  if (data && mode === "price" && data.prices) {
    const cur = data.priceCurrency ?? "USD";
    chartData = data.prices.map((p) => ({ label: formatDate(p.date, "day-month", locale), value: p.price }));
    format = (n) => formatPrice(n, cur, locale);
  } else if (data) {
    const today = todayISO();
    chartData = data.points.map((p) => ({
      label: formatDate(p.date, "day-month", locale),
      value: p.date === today && liveValueCents !== undefined ? liveValueCents : p.valueCents,
    }));
  }
  const first = chartData[0]?.value ?? 0;
  const last = chartData.at(-1)?.value ?? 0;
  const color = chartData.length > 1 && last < first ? "var(--danger)" : "var(--brand-500)";

  return (
    <div className="flex flex-col gap-3">
      {isLoading && !data ? (
        <div style={{ height }} aria-busy="true">
          <Skeleton className="size-full" />
        </div>
      ) : error && !data ? (
        <div
          className="flex items-center justify-center rounded-2xl border border-dashed border-line px-4 text-center text-sm text-fg-subtle"
          style={{ height }}
        >
          {t(
            "No hemos podido cargar la evolución. Lo intentaremos de nuevo en un momento.",
            "We couldn’t load the chart. We’ll try again in a moment.",
          )}
        </div>
      ) : (
        <AreaChart
          data={chartData}
          height={height}
          color={color}
          formatValue={format}
          showGrid={false}
          ariaLabel={mode === "price" ? t("Evolución del precio", "Price over time") : t("Evolución del valor", "Value over time")}
        />
      )}
      <SegmentedControl options={rangeOptions(t)} value={range} onChange={setRange} size="sm" fullWidth ariaLabel={t("Periodo del gráfico", "Chart period")} />
    </div>
  );
}
