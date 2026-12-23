"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { motion } from "motion/react";
import { useReducedMotion } from "@/components/motion";
import { useI18n } from "@/components/i18n/provider";
import { cn } from "@/lib/cn";
import {
  areaPath,
  clamp,
  labelIndices,
  linearScale,
  monotonePath,
  niceScale,
  svgId,
  type Point,
} from "./utils";
import { useMeasuredWidth } from "./use-measured-width";

export interface AreaChartDatum {
  label: string;
  /** Texto más corto para el eje, si `label` no cabe entre marcas. */
  axisLabel?: string;
  value: number;
  /** Valor de la línea de comparación (ver `compareLabels`). */
  compare?: number;
}

export interface AreaChartProps {
  data: AreaChartDatum[];
  /** Alto total en px (el ancho se adapta al contenedor). */
  height?: number;
  /** Color CSS de la línea y el área. Por defecto, cian de marca. */
  color?: string;
  /** Color del tramo por debajo de `baseline`. */
  negativeColor?: string;
  formatValue?: (n: number) => string;
  showAxis?: boolean;
  showGrid?: boolean;
  /** Dibuja una referencia discontinua; lo que quede por debajo usa `negativeColor`. */
  baseline?: number;
  /** Nombres de la serie y de la línea con la que se compara: con ellos se dibuja `compare`, discontinua, y la leyenda. */
  compareLabels?: { value: string; compare: string };
  ariaLabel: string;
  className?: string;
}

const defaultFormat = (locale: string) => (n: number) => new Intl.NumberFormat(locale).format(n);
const EASE = [0.16, 1, 0.3, 1] as const;
const PAD_X = 8;
const PAD_TOP = 16;

/** Gráfico de área suave con degradado, animación de trazo y cursor táctil. */
export function AreaChart({
  data: rawData,
  height = 220,
  color = "var(--brand-500)",
  negativeColor = "var(--danger)",
  formatValue: formatValueProp,
  showAxis = true,
  showGrid = true,
  baseline,
  compareLabels,
  ariaLabel,
  className,
}: AreaChartProps) {
  const { t, locale } = useI18n();
  const formatValue = formatValueProp ?? defaultFormat(locale);
  const [ref, width] = useMeasuredWidth<HTMLDivElement>();
  const [active, setActive] = useState<number | null>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const [tipWidth, setTipWidth] = useState(0);
  // Un NaN/Infinity (p. ej. un precio sin cotización) producía "MNaN…" y rompía todo el trazado.
  const data = rawData.filter((d) => Number.isFinite(d.value) && (!compareLabels || Number.isFinite(d.compare)));
  const reduced = useReducedMotion();
  const uid = useId();
  const ids = {
    pos: svgId(uid, "area-pos"),
    neg: svgId(uid, "area-neg"),
    above: svgId(uid, "clip-above"),
    below: svgId(uid, "clip-below"),
  };

  // Un toque fuera del gráfico oculta el cursor (en táctil no hay "pointerleave" útil).
  useEffect(() => {
    if (active === null) return;
    const onDown = (e: globalThis.PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setActive(null);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [active, ref]);

  const n = data.length;
  const padBottom = showAxis ? 28 : 8;
  const bottom = height - padBottom;
  const values = data.map((d) => d.value);
  const compared = compareLabels ? data.map((d) => d.compare ?? 0) : [];
  const scale = niceScale(Math.min(...values, ...compared, baseline ?? Infinity), Math.max(...values, ...compared, baseline ?? -Infinity), 4);
  const y = linearScale([scale.min, scale.max], [bottom, PAD_TOP]);
  const x = n <= 1 ? () => width / 2 : linearScale([0, n - 1], [PAD_X, width - PAD_X]);
  const points: Point[] = data.map((d, i) => ({ x: x(i), y: y(d.value) }));
  const baseY = baseline === undefined ? bottom : clamp(y(baseline), PAD_TOP, bottom);
  const line = monotonePath(points);
  const comparePoints: Point[] = compared.map((v, i) => ({ x: x(i), y: y(v) }));
  const area = areaPath(points, baseY);

  const pick = (clientX: number, target: Element) => {
    if (n === 0) return;
    const rect = target.getBoundingClientRect();
    const px = clientX - rect.left;
    const idx = n === 1 ? 0 : Math.round(((px - PAD_X) / (width - PAD_X * 2)) * (n - 1));
    setActive(clamp(idx, 0, n - 1));
  };

  const onPointer = (e: PointerEvent<SVGRectElement>) => pick(e.clientX, e.currentTarget);
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (n === 0) return;
    const current = active ?? n - 1;
    const next =
      e.key === "ArrowRight" ? current + 1 : e.key === "ArrowLeft" ? current - 1 : e.key === "Home" ? 0 : e.key === "End" ? n - 1 : null;
    if (next === null) {
      if (e.key === "Escape") setActive(null);
      return;
    }
    e.preventDefault();
    setActive(clamp(next, 0, n - 1));
  };

  const activePoint = active !== null ? (points[active] ?? null) : null;
  const activeDatum = active !== null ? (data[active] ?? null) : null;
  const tipHalf = Math.max(64, tipWidth / 2 + 2);

  // Ancho real del tooltip para que no se salga por los bordes con importes largos.
  useLayoutEffect(() => {
    const w = tipRef.current?.offsetWidth ?? 0;
    setTipWidth((prev) => (prev === w ? prev : w));
  }, [activeDatum?.label, activeDatum?.value, activeDatum?.compare]);
  const axisLabel = (i: number) => data[i].axisLabel ?? data[i].label;
  // Con meses por etiqueta, dos puntos del mismo mes repetían el texto: solo sale el primero.
  const xLabels = labelIndices(n, Math.max(2, Math.floor(width / 76))).filter((i, k, all) => k === 0 || axisLabel(i) !== axisLabel(all[k - 1]));
  const min = Math.min(...values);
  const max = Math.max(...values);

  const describe = (d: AreaChartDatum) =>
    compareLabels
      ? `${d.label}: ${compareLabels.value} ${formatValue(d.value)}, ${compareLabels.compare} ${formatValue(d.compare ?? 0)}`
      : `${d.label}: ${formatValue(d.value)}`;

  const chart = (
    <div
      ref={ref}
      role="group"
      aria-label={ariaLabel}
      tabIndex={n > 0 ? 0 : undefined}
      onKeyDown={onKeyDown}
      onBlur={() => setActive(null)}
      className={cn("relative w-full select-none rounded-2xl focus-visible:outline-offset-4", !compareLabels && className)}
      style={{ height }}
    >
      {n === 0 ? (
        <div className="flex h-full items-center justify-center rounded-2xl border border-dashed border-line text-sm text-fg-subtle">
          {t("Sin datos para este periodo", "No data for this period")}
        </div>
      ) : (
        <>
          <p className="sr-only">
            {t(
              `${n} puntos, de ${data[0].label} a ${data[n - 1].label}. Mínimo ${formatValue(min)}, máximo ${formatValue(max)}. Usa las flechas para recorrerlos.`,
              `${n} points, from ${data[0].label} to ${data[n - 1].label}. Low ${formatValue(min)}, high ${formatValue(max)}. Use the arrow keys to move through them.`,
            )}
          </p>
          <p className="sr-only" aria-live="polite">
            {activeDatum ? describe(activeDatum) : ""}
          </p>
          {width > 0 && (
            <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden className="absolute top-0 left-0 overflow-visible">
              <defs>
                <linearGradient id={ids.pos} x1="0" y1={PAD_TOP} x2="0" y2={baseY} gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor={color} stopOpacity={0.32} />
                  <stop offset="100%" stopColor={color} stopOpacity={0} />
                </linearGradient>
                <linearGradient id={ids.neg} x1="0" y1={baseY} x2="0" y2={bottom} gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor={negativeColor} stopOpacity={0} />
                  <stop offset="100%" stopColor={negativeColor} stopOpacity={0.26} />
                </linearGradient>
                <clipPath id={ids.above}>
                  <rect x={-10} y={-10} width={width + 20} height={baseY + 10} />
                </clipPath>
                <clipPath id={ids.below}>
                  <rect x={-10} y={baseY} width={width + 20} height={height - baseY + 10} />
                </clipPath>
              </defs>

              {showGrid &&
                scale.ticks.map((t) => (
                  <line
                    key={t}
                    x1={0}
                    x2={width}
                    y1={y(t)}
                    y2={y(t)}
                    className="stroke-line"
                    strokeWidth={1}
                    strokeDasharray="2 6"
                    strokeLinecap="round"
                  />
                ))}
              {area && (
                <motion.g
                  initial={reduced ? false : { opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 0.8, delay: 0.35, ease: EASE }}
                >
                  <path d={area} fill={`url(#${ids.pos})`} clipPath={`url(#${ids.above})`} />
                  <path d={area} fill={`url(#${ids.neg})`} clipPath={`url(#${ids.below})`} />
                </motion.g>
              )}

              {baseline !== undefined && (
                <line
                  x1={0}
                  x2={width}
                  y1={baseY}
                  y2={baseY}
                  className="stroke-fg-subtle"
                  strokeOpacity={0.6}
                  strokeWidth={1.5}
                  strokeDasharray="4 6"
                  strokeLinecap="round"
                />
              )}

              {comparePoints.length > 1 && (
                <motion.path
                  d={monotonePath(comparePoints)}
                  fill="none"
                  className="stroke-fg-muted"
                  strokeWidth={2}
                  strokeDasharray="5 5"
                  strokeLinecap="round"
                  initial={reduced ? false : { opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 0.6, delay: 0.35, ease: EASE }}
                />
              )}

              {n > 1 &&
                (
                  [
                    [color, ids.above],
                    [negativeColor, ids.below],
                  ] as const
                ).map(([stroke, clip]) => (
                  <motion.path
                    key={clip}
                    d={line}
                    fill="none"
                    stroke={stroke}
                    strokeWidth={2.75}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    clipPath={`url(#${clip})`}
                    initial={reduced ? false : { pathLength: 0 }}
                    animate={{ pathLength: 1 }}
                    transition={{ duration: 1.2, ease: EASE }}
                  />
                ))}
              {n === 1 && <circle cx={points[0].x} cy={points[0].y} r={5} fill={color} />}

              {/* Encima de la línea y con halo del color de la tarjeta: debajo, la curva tachaba las cifras. */}
              {showAxis &&
                scale.ticks
                  .slice(1)
                  // Con rangos muy estrechos el formato redondea y repetiría etiquetas: se muestra solo la primera.
                  .filter((t, i, all) => i === 0 || formatValue(t) !== formatValue(all[i - 1]))
                  .map((t) => (
                    <text
                      key={t}
                      x={2}
                      y={y(t) - 6}
                      className="fill-fg-subtle stroke-surface text-[11px] tabular"
                      strokeWidth={5}
                      strokeLinejoin="round"
                      paintOrder="stroke"
                    >
                      {formatValue(t)}
                    </text>
                  ))}

              {showAxis &&
                xLabels.map((i) => (
                  <text
                    key={i}
                    x={points[i].x}
                    y={height - 8}
                    textAnchor={n === 1 ? "middle" : i === 0 ? "start" : i === n - 1 ? "end" : "middle"}
                    className="fill-fg-subtle text-[11px]"
                  >
                    {axisLabel(i)}
                  </text>
                ))}

              {activePoint && activeDatum && (
                <g>
                  <motion.line
                    initial={false}
                    animate={{ x1: activePoint.x, x2: activePoint.x }}
                    transition={reduced ? { duration: 0 } : { type: "spring", stiffness: 700, damping: 45 }}
                    y1={PAD_TOP - 4}
                    y2={bottom}
                    className="stroke-line-strong"
                    strokeWidth={1.5}
                    strokeDasharray="3 4"
                    strokeLinecap="round"
                  />
                  <motion.g
                    initial={false}
                    animate={{ x: activePoint.x, y: activePoint.y }}
                    transition={reduced ? { duration: 0 } : { type: "spring", stiffness: 700, damping: 45 }}
                  >
                    <circle r={11} fill={activeDatum.value < (baseline ?? -Infinity) ? negativeColor : color} opacity={0.16} />
                    <circle
                      r={5.5}
                      className="fill-surface"
                      stroke={activeDatum.value < (baseline ?? -Infinity) ? negativeColor : color}
                      strokeWidth={3}
                    />
                  </motion.g>
                </g>
              )}

              <rect
                x={0}
                y={0}
                width={width}
                height={height}
                fill="transparent"
                style={{ touchAction: "pan-y" }}
                onPointerDown={onPointer}
                onPointerMove={onPointer}
                onPointerLeave={(e) => {
                  if (e.pointerType === "mouse") setActive(null);
                }}
                onPointerCancel={() => setActive(null)}
              />
            </svg>
          )}

          {activePoint && activeDatum && (
            <div
              ref={tipRef}
              aria-hidden
              className="glass pointer-events-none absolute z-10 rounded-2xl px-3 py-2 shadow-e3 transition-[left,top] duration-150 ease-out-quart"
              style={{
                left: clamp(activePoint.x, tipHalf, Math.max(tipHalf, width - tipHalf)),
                top: activePoint.y > 72 ? activePoint.y - 14 : activePoint.y + 18,
                transform: `translate(-50%, ${activePoint.y > 72 ? "-100%" : "0"})`,
              }}
            >
              <p className="whitespace-nowrap text-xs text-fg-muted">{activeDatum.label}</p>
              {compareLabels ? (
                <dl className="mt-1 grid grid-cols-[auto_auto] items-baseline gap-x-3 gap-y-0.5 whitespace-nowrap text-xs text-fg-muted">
                  <dt>{compareLabels.value}</dt>
                  <dd className="money text-right text-sm font-bold text-fg">{formatValue(activeDatum.value)}</dd>
                  <dt>{compareLabels.compare}</dt>
                  <dd className="money text-right text-sm font-bold text-fg">{formatValue(activeDatum.compare ?? 0)}</dd>
                </dl>
              ) : (
                <p className="money whitespace-nowrap text-base font-bold text-fg">{formatValue(activeDatum.value)}</p>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
  if (!compareLabels) return chart;
  return (
    <div className={cn("flex flex-col gap-3", className)}>
      {chart}
      <ul className="flex flex-wrap gap-x-5 gap-y-1 px-1 text-sm text-fg-muted" aria-hidden>
        <li className="flex items-center gap-2">
          <span className="h-[3px] w-5 rounded-full" style={{ background: color }} />
          {compareLabels.value}
        </li>
        <li className="flex items-center gap-2">
          <span className="w-5 border-t-2 border-dashed border-fg-muted" />
          {compareLabels.compare}
        </li>
      </ul>
    </div>
  );
}
