"use client";

import { useEffect, useRef } from "react";
import { animate, motion, useMotionValue, useTransform } from "motion/react";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { useReducedMotion } from "@/components/motion";
import { useI18n } from "@/components/i18n/provider";
import { cn } from "@/lib/cn";
import { DEFAULT_CURRENCY, formatMoney, formatPercent } from "@/lib/money";

export interface MoneyProps {
  /** Importe en céntimos (unidades menores). */
  cents: number;
  currency?: string;
  /** Muestra "+" en positivos. */
  signed?: boolean;
  /** Verde si > 0, rojo si < 0. */
  colored?: boolean;
  /** 1.234.567 € → 1,2 M €. */
  compact?: boolean;
  className?: string;
}

/** Importe formateado en el idioma activo con cifras tabulares de Outfit. */
export function Money({ cents, currency = DEFAULT_CURRENCY, signed = false, colored = false, compact = false, className }: MoneyProps) {
  const { locale } = useI18n();
  return (
    <span
      className={cn(
        "money whitespace-nowrap",
        colored && cents > 0 && "text-success-fg",
        colored && cents < 0 && "text-danger-fg",
        className,
      )}
    >
      {formatMoney(cents, currency, { signed, compact, locale })}
    </span>
  );
}

export interface AnimatedNumberProps {
  value: number;
  /** Formatea el valor intermedio (p. ej. `(n) => formatMoney(Math.round(n))`). */
  format: (n: number) => string;
  /** Segundos. Por defecto 0.9. */
  duration?: number;
  className?: string;
}

/** Número que cuenta desde su valor anterior al cambiar. Respeta "reducir movimiento". */
export function AnimatedNumber({ value, format, duration = 0.9, className }: AnimatedNumberProps) {
  const reduced = useReducedMotion();
  const mv = useMotionValue(value);
  const formatRef = useRef(format);
  const text = useTransform(mv, (v) => formatRef.current(v));

  useEffect(() => {
    formatRef.current = format;
    // `useTransform` solo recalcula cuando cambia `mv`: si cambia el formato (moneda, idioma…)
    // con el mismo valor, el texto se quedaba con el formato anterior.
    const next = format(mv.get());
    if (text.get() !== next) text.set(next);
  });

  useEffect(() => {
    if (reduced) {
      mv.set(value);
      return;
    }
    const controls = animate(mv, value, { duration, ease: [0.16, 1, 0.3, 1] });
    return () => controls.stop();
  }, [value, duration, reduced, mv]);

  return <motion.span className={cn("money whitespace-nowrap", className)}>{text}</motion.span>;
}

export interface DeltaProps {
  /** Variación relativa: 0.12 = +12 %. `null` muestra "—". */
  ratio: number | null;
  size?: "sm" | "md";
  /** Para gastos: subir es malo (rojo) y bajar es bueno (verde). */
  invert?: boolean;
  className?: string;
}

/** Píldora de variación porcentual con flecha. */
export function Delta({ ratio, size = "md", invert = false, className }: DeltaProps) {
  const { locale } = useI18n();
  const valid = ratio !== null && Number.isFinite(ratio);
  const dir = !valid || ratio === 0 ? 0 : ratio > 0 ? 1 : -1;
  const good = invert ? dir < 0 : dir > 0;
  const Arrow = dir > 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <span
      className={cn(
        "money inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap rounded-pill font-semibold",
        size === "sm" ? "h-6 px-2 text-xs [&_svg]:size-3.5" : "h-7 px-2.5 text-[13px] [&_svg]:size-4",
        dir === 0 ? "bg-surface-sunken text-fg-muted" : good ? "bg-success/12 text-success-fg" : "bg-danger/12 text-danger-fg",
        className,
      )}
    >
      {dir !== 0 && <Arrow aria-hidden strokeWidth={2.5} />}
      {valid ? formatPercent(ratio, { digits: 1, locale }) : "—"}
    </span>
  );
}
