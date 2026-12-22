"use client";

import { useState, type KeyboardEvent } from "react";
import { motion } from "motion/react";
import { useReducedMotion } from "@/components/motion";
import { useI18n } from "@/components/i18n/provider";
import { cn } from "@/lib/cn";
import { useMeasuredWidth } from "./use-measured-width";
import { clamp, finiteOr, labelIndices, linearScale, niceScale } from "./utils";

export interface BarSeries {
  key: string;
  label: string;
  color: string;
}

export interface BarDatum {
  label: string;
  values: { key: string; value: number }[];
}

export interface BarChartProps {
  data: BarDatum[];
  series: BarSeries[];
  /** Alto del área del gráfico en px (sin contar la leyenda). */
  height?: number;
  formatValue?: (n: number) => string;
  showLegend?: boolean;
  ariaLabel: string;
  className?: string;
}

const defaultFormat = (locale: string) => (n: number) => new Intl.NumberFormat(locale).format(n);
const PAD_TOP = 12;
const PAD_BOTTOM = 28;

/** Barra con el extremo exterior totalmente redondeado y base casi recta. */
function barPath(x: number, zeroY: number, valueY: number, w: number): string {
  const h = Math.abs(zeroY - valueY);
  if (h < 0.5) return "";
  const r = Math.min(w / 2, h);
  const rb = Math.min(2, h - r);
  const up = valueY < zeroY;
  const top = up ? valueY : zeroY;
  const bot = up ? zeroY : valueY;
  const [rt, rbot] = up ? [r, rb] : [rb, r];
  return [
    `M${x},${top + rt}`,
    `A${rt},${rt} 0 0 1 ${x + rt},${top}`,
    `H${x + w - rt}`,
    `A${rt},${rt} 0 0 1 ${x + w},${top + rt}`,
    `V${bot - rbot}`,
    `A${rbot},${rbot} 0 0 1 ${x + w - rbot},${bot}`,
    `H${x + rbot}`,
    `A${rbot},${rbot} 0 0 1 ${x},${bot - rbot}`,
    "Z",
  ].join("");
}

/** Barras agrupadas (p. ej. ingresos frente a gastos por mes) con tooltip y leyenda. */
export function BarChart({
  data,
  series,
  height = 220,
  formatValue: formatValueProp,
  showLegend = true,
  ariaLabel,
  className,
}: BarChartProps) {
  const { t, locale } = useI18n();
  const formatValue = formatValueProp ?? defaultFormat(locale);
  const [ref, width] = useMeasuredWidth<HTMLDivElement>();
  const [active, setActive] = useState<number | null>(null);
  const reduced = useReducedMotion();

  const n = data.length;
  const valueOf = (d: BarDatum, key: string) => finiteOr(d.values.find((v) => v.key === key)?.value ?? 0);
  const all = data.flatMap((d) => series.map((s) => valueOf(d, s.key)));
  const scale = niceScale(Math.min(0, ...all), Math.max(0, ...all), 4);
  const bottom = height - PAD_BOTTOM;
  const y = linearScale([scale.min, scale.max], [bottom, PAD_TOP]);
  const zeroY = y(0);
  // Las etiquetas del eje van en su propio margen: antes se dibujaban debajo de las barras.
  const axisLabels = scale.ticks.slice(1).map((t) => ({ t, text: formatValue(t) }));
  const axisW = axisLabels.length ? Math.max(...axisLabels.map((l) => l.text.length)) * 6.6 + 10 : 0;
  const plotW = Math.max(0, width - axisW);
  const groupW = n > 0 ? plotW / n : 0;
  const gap = 4;
  const barW = clamp((groupW * 0.62 - gap * (series.length - 1)) / Math.max(1, series.length), 4, 22);
  const clusterW = barW * series.length + gap * (series.length - 1);
  const xLabels = new Set(labelIndices(n, Math.max(2, Math.floor(width / 44))));

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (n === 0) return;
    const current = active ?? -1;
    const next =
      e.key === "ArrowRight" ? current + 1 : e.key === "ArrowLeft" ? (active ?? n) - 1 : e.key === "Home" ? 0 : e.key === "End" ? n - 1 : null;
    if (next === null) {
      if (e.key === "Escape") setActive(null);
      return;
    }
    e.preventDefault();
    setActive(clamp(next, 0, n - 1));
  };

  const activeDatum = active !== null ? data[active] : null;
  const tooltipX = active !== null ? clamp(axisW + groupW * active + groupW / 2, 80, Math.max(80, width - 80)) : 0;

  return (
    <div className={cn("w-full", className)}>
      <div
        ref={ref}
        role="group"
        aria-label={ariaLabel}
        tabIndex={n > 0 ? 0 : undefined}
        onKeyDown={onKeyDown}
        onBlur={() => setActive(null)}
        onPointerLeave={(e) => {
          if (e.pointerType === "mouse") setActive(null);
        }}
        className="relative w-full select-none rounded-2xl focus-visible:outline-offset-4"
        style={{ height }}
      >
        <div className="sr-only"><table>
          <caption>{ariaLabel}</caption>
          <thead>
            <tr>
              <th scope="col">{t("Periodo", "Period")}</th>
              {series.map((s) => (
                <th key={s.key} scope="col">
                  {s.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.map((d, i) => (
              <tr key={i}>
                <th scope="row">{d.label}</th>
                {series.map((s) => (
                  <td key={s.key}>{formatValue(valueOf(d, s.key))}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table></div>

        {n === 0 ? (
          <div className="flex h-full items-center justify-center rounded-2xl border border-dashed border-line text-sm text-fg-subtle">
            Sin datos para este periodo
          </div>
        ) : (
          width > 0 && (
            <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden className="absolute top-0 left-0 overflow-visible">
              {scale.ticks.map((t) => (
                <line
                  key={t}
                  x1={axisW}
                  x2={width}
                  y1={y(t)}
                  y2={y(t)}
                  className={t === 0 ? "stroke-line-strong" : "stroke-line"}
                  strokeWidth={1}
                  strokeDasharray={t === 0 ? undefined : "2 6"}
                  strokeLinecap="round"
                />
              ))}
              {axisLabels.map(({ t, text }) => (
                <text
                  key={t}
                  x={axisW - 8}
                  y={y(t)}
                  textAnchor="end"
                  dominantBaseline="middle"
                  className="fill-fg-subtle text-[11px] tabular"
                >
                  {text}
                </text>
              ))}

              {data.map((d, i) => {
                const gx = axisW + groupW * i;
                const x0 = gx + (groupW - clusterW) / 2;
                return (
                  <g key={i}>
                    {active === i && (
                      <rect
                        x={gx + 2}
                        y={PAD_TOP - 6}
                        width={groupW - 4}
                        height={bottom - PAD_TOP + 10}
                        rx={Math.min(16, groupW / 2)}
                        className="fill-surface-sunken"
                      />
                    )}
                    {series.map((s, j) => {
                      const v = valueOf(d, s.key);
                      const path = barPath(x0 + j * (barW + gap), zeroY, y(v), barW);
                      if (!path) return null;
                      return (
                        <motion.path
                          key={s.key}
                          d={path}
                          fill={s.color}
                          style={{ transformBox: "fill-box", originY: v >= 0 ? 1 : 0 }}
                          initial={reduced ? false : { scaleY: 0 }}
                          animate={{ scaleY: 1, opacity: active === null || active === i ? 1 : 0.45 }}
                          transition={{
                            scaleY: { type: "spring", stiffness: 260, damping: 26, delay: i * 0.035 + j * 0.05 },
                            opacity: { duration: 0.2 },
                          }}
                        />
                      );
                    })}
                    {xLabels.has(i) && (
                      <text
                        x={gx + groupW / 2}
                        y={height - 8}
                        textAnchor="middle"
                        className={cn("text-[11px]", active === i ? "fill-fg font-semibold" : "fill-fg-subtle")}
                      >
                        {d.label}
                      </text>
                    )}
                    <rect
                      x={gx}
                      y={0}
                      width={groupW}
                      height={height}
                      fill="transparent"
                      style={{ touchAction: "pan-y" }}
                      onPointerEnter={() => setActive(i)}
                      onPointerDown={() => setActive(i)}
                    />
                  </g>
                );
              })}
            </svg>
          )
        )}

        {activeDatum && (
          <div
            aria-hidden
            className="glass pointer-events-none absolute top-0 z-10 min-w-36 -translate-x-1/2 rounded-2xl px-3 py-2 shadow-e3 transition-[left] duration-150 ease-out-quart"
            style={{ left: tooltipX }}
          >
            <p className="mb-1 text-xs font-medium text-fg-muted">{activeDatum.label}</p>
            <ul className="space-y-0.5">
              {series.map((s) => (
                <li key={s.key} className="flex items-center justify-between gap-4 text-sm">
                  <span className="flex items-center gap-1.5 text-fg-muted">
                    <span className="size-2 rounded-full" style={{ backgroundColor: s.color }} />
                    {s.label}
                  </span>
                  <span className="money font-semibold text-fg">{formatValue(valueOf(activeDatum, s.key))}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {showLegend && series.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5" aria-hidden>
          {series.map((s) => (
            <li key={s.key} className="flex items-center gap-2 text-sm text-fg-muted">
              <span className="size-2.5 rounded-full" style={{ backgroundColor: s.color }} />
              {s.label}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
