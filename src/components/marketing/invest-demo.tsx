"use client";

import { useId, useState } from "react";
import { Info } from "lucide-react";
import { AreaChart } from "@/components/charts";
import { useI18n } from "@/components/i18n/provider";
import { AnimatedNumber, Badge, Delta, SegmentedControl } from "@/components/ui";
import { cn } from "@/lib/cn";
import { formatMoney } from "@/lib/money";
import { SAMPLE_ASSETS, formatUnits, simulateHolding } from "./invest-sample";

type AssetId = (typeof SAMPLE_ASSETS)[number]["id"];

const SHORT_LABEL: Record<string, string> = { btc: "Bitcoin", eth: "Ethereum", world: "ETF World" };
const SHORT_LABEL_EN: Record<string, string> = { ...SHORT_LABEL, world: "World ETF" };
const PRESETS = [50, 100, 500] as const;
const MONTHS = ["dic", "ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov"];
const MONTHS_EN = ["Dec", "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov"];

/** Ejemplo jugable de "100 € en Bitcoin": precios fijos e ilustrativos, nunca datos de mercado. */
export function InvestDemo() {
  const { t, locale } = useI18n();
  const months = t(MONTHS, MONTHS_EN);
  const shortLabel = t(SHORT_LABEL, SHORT_LABEL_EN);
  const [assetId, setAssetId] = useState<AssetId>("btc");
  const [euros, setEuros] = useState(100);
  const sliderId = useId();
  const resultId = useId();

  const asset = SAMPLE_ASSETS.find((a) => a.id === assetId) ?? SAMPLE_ASSETS[0];
  const investedCents = euros * 100;
  const result = simulateHolding(investedCents, asset);
  const up = result.gainCents >= 0;
  const series = asset.path.map((k, i) => ({ label: months[i], value: Math.round(euros * k * 100) / 100 }));

  return (
    <div className="w-full max-w-[420px] rounded-blob border border-line bg-surface p-4 shadow-e3 sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <p className="font-display text-[15px] font-bold text-fg">{t("Prueba el ejemplo", "Try the example")}</p>
        <Badge tone="warning" size="sm" icon={<Info aria-hidden />}>
          {t("Precios de ejemplo", "Sample prices")}
        </Badge>
      </div>

      <SegmentedControl
        className="mt-4 max-[359px]:[&>button]:px-2"
        fullWidth
        size="sm"
        ariaLabel={t("Activo de ejemplo", "Sample asset")}
        value={assetId}
        onChange={setAssetId}
        options={SAMPLE_ASSETS.map((a) => ({ value: a.id as AssetId, label: shortLabel[a.id] ?? a.name }))}
      />

      <div className="mt-5">
        <div className="flex items-baseline justify-between gap-3">
          <label htmlFor={sliderId} className="text-sm font-medium text-fg-muted">
            {t("Inviertes", "You invest")}
          </label>
          <span className="money text-xl font-bold text-fg">{formatMoney(investedCents, "EUR", { locale, trimZeros: true })}</span>
        </div>
        <input
          id={sliderId}
          type="range"
          min={10}
          max={1000}
          step={10}
          value={euros}
          onChange={(e) => setEuros(Number(e.target.value))}
          aria-describedby={resultId}
          aria-valuetext={`${euros} euros`}
          className="mt-2 h-11 w-full cursor-pointer accent-brand-500"
        />
        <div className="flex gap-2">
          {PRESETS.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setEuros(p)}
              aria-pressed={euros === p}
              className={cn(
                "money inline-flex h-11 flex-1 items-center justify-center rounded-pill border text-sm font-semibold transition-[background-color,border-color,color,transform] duration-200 active:scale-95",
                euros === p
                  ? "border-brand-500/40 bg-brand-500/12 text-brand-fg"
                  : "border-line bg-surface text-fg-muted hover:border-line-strong hover:text-fg",
              )}
            >
              {t(`${p} €`, `€${p}`)}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-5 rounded-card bg-surface-sunken p-4">
        <p className="text-sm text-fg-muted">
          {t("Compra a", "Bought at")}{" "}
          <span className="money font-semibold text-fg">{formatMoney(asset.buyPriceCents, "EUR", { locale, trimZeros: true })}</span>{" "}
          {t(`por ${asset.ticker}, hoy (ejemplo) a`, `per ${asset.ticker}, today (example) at`)}{" "}
          <span className="money font-semibold text-fg">{formatMoney(asset.nowPriceCents, "EUR", { locale, trimZeros: true })}</span>
        </p>
        <div id={resultId} aria-live="polite" className="mt-3">
          <p className="text-xs text-fg-subtle">{t("Valdrían hoy", "Would be worth today")}</p>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1">
            <AnimatedNumber
              value={result.valueCents}
              format={(n) => formatMoney(Math.round(n), "EUR", { locale })}
              duration={0.7}
              className="text-[34px] leading-tight font-extrabold text-fg"
            />
            <Delta ratio={result.ratio} />
          </div>
          <p className="mt-1 text-sm text-fg-muted">
            <span className={cn("money font-semibold", up ? "text-success-fg" : "text-danger-fg")}>
              {formatMoney(result.gainCents, "EUR", { locale, signed: true })}
            </span>{" "}
            · {t("tienes", "you hold")} <span className="font-mono text-[13px]">{formatUnits(result.units, asset.ticker, locale)}</span>
          </p>
        </div>
        <div className="-mx-1 mt-3">
          <AreaChart
            key={asset.id}
            data={series}
            height={96}
            showAxis={false}
            showGrid={false}
            baseline={euros}
            color={up ? "var(--success)" : "var(--brand-500)"}
            formatValue={(n) => formatMoney(Math.round(n * 100), "EUR", { locale })}
            ariaLabel={t(
              `Evolución de ejemplo de ${euros} euros en ${asset.name} durante un año`,
              `Sample performance of ${euros} euros in ${asset.nameEn} over one year`,
            )}
          />
        </div>
      </div>

      <p className="mt-3 text-xs leading-relaxed text-fg-subtle">
        {t(
          "Cifras inventadas para el ejemplo: no son cotizaciones reales ni históricas. En la app verás el precio de hoy de tus propios activos.",
          "Made-up figures for the example: they are not real or historical quotes. In the app you will see today’s price for your own assets.",
        )}
      </p>
    </div>
  );
}
