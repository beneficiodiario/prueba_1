"use client";

import { useId, useRef, type KeyboardEvent, type ReactNode } from "react";
import { motion } from "motion/react";
import { useReducedMotion } from "@/components/motion";
import { cn } from "@/lib/cn";

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  icon?: ReactNode;
  /** Nombre accesible si la etiqueta visible es una abreviatura ("1A" → "1 año"). */
  ariaLabel?: string;
}

export interface SegmentedControlProps<T extends string> {
  options: SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  size?: "sm" | "md";
  fullWidth?: boolean;
  ariaLabel: string;
  className?: string;
}

const SIZES = {
  // Visualmente 36 px; en punteros gruesos un área táctil invisible de 44 px (sin mover el diseño).
  sm: "h-9 text-[13px] [&_svg]:size-4 pointer-coarse:after:absolute pointer-coarse:after:inset-x-0 pointer-coarse:after:-inset-y-1 pointer-coarse:after:content-['']",
  md: "h-10 text-sm [&_svg]:size-[18px]",
} as const;

const PADDING_X = { sm: "px-3.5", md: "px-4" } as const;
/** A todo el ancho el hueco ya lo da `flex-1`: con el relleno normal las etiquetas se salían en móviles estrechos. */
const FULL_PADDING_X = { sm: "px-1.5 sm:px-3.5", md: "px-1.5 sm:px-4" } as const;

/** Selector en píldora con indicador que se desliza. Semántica de radiogroup y flechas. */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  size = "md",
  fullWidth = false,
  ariaLabel,
  className,
}: SegmentedControlProps<T>) {
  const layoutId = `seg-${useId()}`;
  const reduced = useReducedMotion();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const selectedIndex = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  );

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const delta = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    let next: number | null = null;
    if (delta) next = (selectedIndex + delta + options.length) % options.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = options.length - 1;
    if (next === null) return;
    e.preventDefault();
    onChange(options[next].value);
    refs.current[next]?.focus();
  };

  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      onKeyDown={onKeyDown}
      className={cn(
        "relative isolate rounded-pill border border-line/70 bg-surface-sunken p-1",
        fullWidth ? "flex w-full" : "inline-flex",
        className,
      )}
    >
      {options.map((o, i) => {
        const checked = i === selectedIndex;
        return (
          <button
            key={o.value}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={checked}
            aria-label={o.ariaLabel}
            tabIndex={checked ? 0 : -1}
            onClick={() => onChange(o.value)}
            className={cn(
              "relative inline-flex select-none items-center justify-center gap-1.5 whitespace-nowrap rounded-pill font-display font-semibold",
              "transition-[color,transform] duration-200 ease-out-quart active:scale-[0.96] focus-visible:outline-offset-0",
              checked ? "text-fg" : "text-fg-muted hover:text-fg",
              fullWidth ? cn("flex-1", FULL_PADDING_X[size]) : PADDING_X[size],
              SIZES[size],
            )}
          >
            {checked && (
              <motion.span
                layoutId={layoutId}
                aria-hidden
                className="absolute inset-0 -z-10 rounded-pill bg-surface shadow-e2 dark:bg-surface-2"
                transition={reduced ? { duration: 0 } : { type: "spring", stiffness: 520, damping: 38 }}
              />
            )}
            {o.icon}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
