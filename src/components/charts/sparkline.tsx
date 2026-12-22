"use client";

import { motion } from "motion/react";
import { useReducedMotion } from "@/components/motion";
import { linearScale, monotonePath, type Point } from "./utils";

export interface SparklineProps {
  data: number[];
  width?: number;
  height?: number;
  /** Color CSS fijo. Se ignora si `trend` está activo. */
  color?: string;
  /** Verde si el último valor ≥ primero, rojo si no. */
  trend?: boolean;
  /** Dibuja un punto en el último valor. */
  endDot?: boolean;
  strokeWidth?: number;
  className?: string;
  /** Si se omite, el gráfico es decorativo (`aria-hidden`). */
  ariaLabel?: string;
}

/** Mini línea suave para tarjetas y filas de lista. */
export function Sparkline({
  data: rawData,
  width = 96,
  height = 32,
  color = "var(--brand-500)",
  trend = false,
  endDot = false,
  strokeWidth = 2,
  className,
  ariaLabel,
}: SparklineProps) {
  const reduced = useReducedMotion();
  // Sin valores no finitos: un NaN dejaba el trazado entero en "MNaN…".
  const data = rawData.filter((v) => Number.isFinite(v));
  const pad = strokeWidth + (endDot ? 2 : 0);
  const stroke = trend
    ? data.length > 1 && data[data.length - 1] < data[0]
      ? "var(--danger)"
      : "var(--success)"
    : color;

  const min = Math.min(...data);
  const max = Math.max(...data);
  const x = linearScale([0, Math.max(1, data.length - 1)], [pad, width - pad]);
  const y = min === max ? () => height / 2 : linearScale([min, max], [height - pad, pad]);
  const points: Point[] = data.map((v, i) => ({ x: data.length === 1 ? width / 2 : x(i), y: y(v) }));
  const last = points[points.length - 1];

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className={className}
      role={ariaLabel ? "img" : undefined}
      aria-label={ariaLabel}
      aria-hidden={ariaLabel ? undefined : true}
    >
      {points.length > 1 && (
        <motion.path
          d={monotonePath(points)}
          fill="none"
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
          initial={reduced ? false : { pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
        />
      )}
      {last && (endDot || points.length === 1) && (
        <circle cx={last.x} cy={last.y} r={strokeWidth + 1} fill={stroke} />
      )}
    </svg>
  );
}
