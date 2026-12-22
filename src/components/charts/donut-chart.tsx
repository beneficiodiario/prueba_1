"use client";

import type { KeyboardEvent, ReactNode } from "react";
import { motion } from "motion/react";
import { useReducedMotion } from "@/components/motion";
import { useI18n } from "@/components/i18n/provider";
import { cn } from "@/lib/cn";
import { arcPath } from "./utils";

export interface DonutSegment {
  id: string;
  label: string;
  value: number;
  color: string;
}

export interface DonutChartProps {
  segments: DonutSegment[];
  /** Diámetro en px. */
  size?: number;
  /** Grosor del anillo en px. */
  thickness?: number;
  /** Contenido centrado dentro del anillo (total, categoría seleccionada…). */
  centerLabel?: ReactNode;
  /** Si se pasa, los segmentos son seleccionables; recibe `null` al deseleccionar. */
  onSelect?: (id: string | null) => void;
  selectedId?: string | null;
  formatValue?: (n: number) => string;
  ariaLabel?: string;
  className?: string;
}

const defaultFormat = (locale: string) => (n: number) => new Intl.NumberFormat(locale).format(n);
const GAP_PX = 5;
const GROW = 6;

/** Anillo de categorías con extremos redondeados, huecos y barrido inicial. */
export function DonutChart({
  segments,
  size = 200,
  thickness = 22,
  centerLabel,
  onSelect,
  selectedId = null,
  formatValue: formatValueProp,
  ariaLabel: ariaLabelProp,
  className,
}: DonutChartProps) {
  const { t, locale } = useI18n();
  const formatValue = formatValueProp ?? defaultFormat(locale);
  const ariaLabel = ariaLabelProp ?? t("Distribución por categoría", "Breakdown by category");
  const reduced = useReducedMotion();
  const c = size / 2;
  const r = c - thickness / 2 - GROW / 2;
  const positive = segments.filter((s) => s.value > 0 && Number.isFinite(s.value));
  const total = positive.reduce((acc, s) => acc + s.value, 0);
  const single = positive.length === 1;
  // Los extremos redondos sobresalen thickness/2 a cada lado: se descuentan del arco.
  const pad = single ? 0 : (GAP_PX / 2 + thickness / 2) / r;

  const spans = positive.map((s) => (s.value / total) * Math.PI * 2);
  const arcs = positive.map((s, i) => {
    const span = spans[i];
    const start = spans.slice(0, i).reduce((a, b) => a + b, 0);
    const mid = start + span / 2;
    const half = Math.max(0.0005, span / 2 - pad);
    return { ...s, d: single ? arcPath(c, c, r, 0, Math.PI * 2) : arcPath(c, c, r, mid - half, mid + half) };
  });

  const toggle = (id: string) => onSelect?.(selectedId === id ? null : id);
  const onKey = (e: KeyboardEvent<SVGPathElement>, id: string) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      toggle(id);
    }
  };

  return (
    <div className={cn("relative inline-grid shrink-0 place-items-center", className)} style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role={onSelect ? "group" : "img"} aria-label={ariaLabel} className="overflow-visible">
        <circle cx={c} cy={c} r={r} fill="none" className="stroke-surface-sunken" strokeWidth={thickness} />
        {arcs.map((a, i) => {
          const selected = selectedId === a.id;
          const dimmed = selectedId !== null && !selected;
          return (
            <motion.path
              key={a.id}
              d={a.d}
              fill="none"
              stroke={a.color}
              strokeLinecap="round"
              role={onSelect ? "button" : undefined}
              tabIndex={onSelect ? 0 : undefined}
              aria-label={onSelect ? `${a.label}: ${formatValue(a.value)}` : undefined}
              aria-pressed={onSelect ? selected : undefined}
              onClick={onSelect ? () => toggle(a.id) : undefined}
              onKeyDown={onSelect ? (e) => onKey(e, a.id) : undefined}
              className={cn(onSelect && "cursor-pointer")}
              initial={reduced ? false : { pathLength: 0, strokeWidth: thickness }}
              animate={{
                pathLength: 1,
                strokeWidth: selected ? thickness + GROW : thickness,
                opacity: dimmed ? 0.35 : 1,
              }}
              transition={{
                pathLength: { duration: 0.9, delay: i * 0.08, ease: [0.16, 1, 0.3, 1] },
                strokeWidth: { type: "spring", stiffness: 420, damping: 24 },
                opacity: { duration: 0.2 },
              }}
            />
          );
        })}
      </svg>
      {centerLabel !== undefined && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-[18%] text-center">
          {centerLabel}
        </div>
      )}
      <ul className="sr-only">
        {positive.map((s) => (
          <li key={s.id}>
            {`${s.label}: ${formatValue(s.value)} (${Math.round((s.value / total) * 100)} %)`}
          </li>
        ))}
      </ul>
    </div>
  );
}
