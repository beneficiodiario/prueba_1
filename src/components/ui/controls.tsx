"use client";

import { useId, type ReactNode } from "react";
import { motion } from "motion/react";
import { useReducedMotion } from "@/components/motion";
import { cn } from "@/lib/cn";

const SPRING = { type: "spring", stiffness: 600, damping: 34 } as const;

export interface SwitchProps {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  id?: string;
  /** Necesario si no hay `<Label htmlFor>` ni `aria-labelledby`. */
  "aria-label"?: string;
  "aria-labelledby"?: string;
  className?: string;
}

/** Interruptor accesible (`role="switch"`) con pulgar animado. */
export function Switch({ checked, onCheckedChange, disabled, className, ...aria }: SwitchProps) {
  const reduced = useReducedMotion();
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onCheckedChange(!checked)}
      className={cn(
        "relative inline-flex h-8 w-[52px] shrink-0 items-center rounded-pill p-1 transition-colors duration-300 ease-out-quart",
        "after:absolute after:-inset-1.5 after:content-[''] disabled:cursor-not-allowed disabled:opacity-50",
        // Pista apagada en `track-off`: ≥ 3:1 frente a la superficie (WCAG 1.4.11); `line-strong` daba 1,5:1.
        checked ? "bg-brand-600" : "bg-track-off",
        className,
      )}
      {...aria}
    >
      <motion.span
        aria-hidden
        className="block size-6 rounded-full bg-white shadow-e2"
        initial={false}
        animate={{ x: checked ? 20 : 0 }}
        whileTap={reduced ? undefined : { scaleX: 1.15 }}
        transition={reduced ? { duration: 0 } : SPRING}
      />
    </button>
  );
}

export interface CheckboxProps {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  label?: ReactNode;
  description?: ReactNode;
  disabled?: boolean;
  id?: string;
  name?: string;
  required?: boolean;
  /** Ids extra (p. ej. el de un `FieldError`) que se suman a la descripción del control. */
  "aria-describedby"?: string;
  /** Marca la casilla como inválida (p. ej. aceptación obligatoria sin marcar). */
  "aria-invalid"?: boolean;
  /** Nombre accesible si no hay `label` visible. */
  "aria-label"?: string;
  className?: string;
}

/**
 * Casilla con marca dibujada animada; `label` y `description` opcionales.
 * El nombre accesible es solo `label` (vía `aria-labelledby`) y `description`
 * va a `aria-describedby`, junto con los ids que pase quien la use (errores).
 */
export function Checkbox({
  checked,
  onCheckedChange,
  label,
  description,
  disabled,
  id,
  name,
  required,
  "aria-describedby": describedByProp,
  "aria-invalid": invalid,
  "aria-label": ariaLabel,
  className,
}: CheckboxProps) {
  const auto = useId();
  const inputId = id ?? auto;
  const labelId = `${inputId}-label`;
  const descId = `${inputId}-desc`;
  const describedBy = [description ? descId : null, describedByProp].filter(Boolean).join(" ") || undefined;
  const reduced = useReducedMotion();
  return (
    <label
      htmlFor={inputId}
      className={cn("group inline-flex min-h-11 items-start gap-3 py-2.5", disabled && "cursor-not-allowed opacity-50", className)}
    >
      <span className="relative mt-px inline-flex size-[22px] shrink-0">
        <input
          id={inputId}
          name={name}
          type="checkbox"
          checked={checked}
          disabled={disabled}
          required={required}
          aria-labelledby={label ? labelId : undefined}
          aria-label={label ? undefined : ariaLabel}
          aria-describedby={describedBy}
          aria-invalid={invalid || undefined}
          onChange={(e) => onCheckedChange(e.target.checked)}
          className="peer absolute inset-0 size-full cursor-[inherit] appearance-none rounded-[8px] focus-visible:outline-hidden"
        />
        <span
          aria-hidden
          className={cn(
            "pointer-events-none grid size-full place-items-center rounded-[8px] border-2 transition-[background-color,border-color,transform] duration-200 ease-out-quart",
            "peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand-fg group-active:scale-90",
            // Borde sin marcar en `fg-subtle`: ≥ 3:1 frente a la superficie (WCAG 1.4.11).
            checked
              ? "border-brand-600 bg-brand-600 text-white"
              : invalid
                ? "border-danger bg-surface"
                : "border-fg-subtle bg-surface group-hover:border-fg-muted",
          )}
        >
          <svg viewBox="0 0 24 24" className="size-4" fill="none">
            <motion.path
              d="M5 12.5l4.5 4.5L19 7.5"
              stroke="currentColor"
              strokeWidth={3}
              strokeLinecap="round"
              strokeLinejoin="round"
              initial={false}
              animate={{ pathLength: checked ? 1 : 0, opacity: checked ? 1 : 0 }}
              transition={reduced ? { duration: 0 } : { duration: 0.25, ease: [0.25, 1, 0.5, 1] }}
            />
          </svg>
        </span>
      </span>
      {(label || description) && (
        <span className="min-w-0">
          {label && (
            <span id={labelId} className="block text-[15px] font-medium leading-snug text-fg">
              {label}
            </span>
          )}
          {description && (
            <span id={descId} className="mt-0.5 block text-sm text-fg-muted">
              {description}
            </span>
          )}
        </span>
      )}
    </label>
  );
}

export type ProgressTone = "brand" | "success" | "warning" | "danger";

const FILLS: Record<ProgressTone, string> = {
  brand: "linear-gradient(90deg, var(--brand-400), var(--brand-600))",
  success: "linear-gradient(90deg, var(--success-soft), var(--success))",
  warning: "linear-gradient(90deg, #fcd34d, var(--warning))",
  danger: "linear-gradient(90deg, var(--danger-soft), var(--danger))",
};

const STROKES: Record<ProgressTone, string> = {
  brand: "var(--brand-500)",
  success: "var(--success)",
  warning: "var(--warning)",
  danger: "var(--danger)",
};

function resolveTone(value: number, tone: ProgressTone, autoTone: boolean): ProgressTone {
  if (!autoTone) return tone;
  if (value >= 1) return "danger";
  if (value >= 0.85) return "warning";
  return tone;
}

export interface ProgressBarProps {
  /** Progreso de 0 a 1 (se recorta visualmente; valores > 1 indican exceso). */
  value: number;
  tone?: ProgressTone;
  /** Ámbar desde 0,85 y rojo desde 1 (presupuestos). */
  autoTone?: boolean;
  size?: "sm" | "md";
  ariaLabel?: string;
  className?: string;
}

/** Barra de progreso "líquida" redondeada que anima su ancho. */
export function ProgressBar({ value, tone = "brand", autoTone = false, size = "md", ariaLabel, className }: ProgressBarProps) {
  const reduced = useReducedMotion();
  const safe = Number.isFinite(value) ? Math.max(0, value) : 0;
  const t = resolveTone(safe, tone, autoTone);
  const pct = Math.min(1, safe) * 100;
  return (
    <div
      role="progressbar"
      aria-label={ariaLabel}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.min(100, Math.round(safe * 100))}
      aria-valuetext={`${Math.round(safe * 100)} %`}
      className={cn("w-full overflow-hidden rounded-pill bg-surface-sunken", size === "sm" ? "h-1.5" : "h-2.5", className)}
    >
      <motion.div
        className="relative h-full rounded-pill after:absolute after:inset-x-1 after:top-px after:h-1/3 after:rounded-pill after:bg-white/30 after:content-['']"
        style={{ backgroundImage: FILLS[t] }}
        initial={reduced ? false : { width: "0%" }}
        animate={{ width: `${pct}%` }}
        transition={reduced ? { duration: 0 } : { duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
      />
    </div>
  );
}

export interface ProgressRingProps {
  value: number;
  /** Diámetro en px. */
  size?: number;
  thickness?: number;
  tone?: ProgressTone;
  autoTone?: boolean;
  /** Contenido centrado (porcentaje, icono…). */
  children?: ReactNode;
  ariaLabel?: string;
  className?: string;
}

/** Anillo de progreso con extremo redondeado y contenido central. */
export function ProgressRing({
  value,
  size = 64,
  thickness = 7,
  tone = "brand",
  autoTone = false,
  children,
  ariaLabel,
  className,
}: ProgressRingProps) {
  const reduced = useReducedMotion();
  const safe = Number.isFinite(value) ? Math.max(0, value) : 0;
  const t = resolveTone(safe, tone, autoTone);
  const r = (size - thickness) / 2;
  const shown = Math.min(1, safe);
  return (
    <div
      role="progressbar"
      aria-label={ariaLabel}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.min(100, Math.round(safe * 100))}
      aria-valuetext={`${Math.round(safe * 100)} %`}
      className={cn("relative inline-grid shrink-0 place-items-center", className)}
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={thickness} className="stroke-surface-sunken" />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={STROKES[t]}
          strokeWidth={thickness}
          strokeLinecap="round"
          initial={reduced ? false : { pathLength: 0 }}
          animate={{ pathLength: shown, opacity: shown > 0 ? 1 : 0 }}
          transition={reduced ? { duration: 0 } : { duration: 1, ease: [0.16, 1, 0.3, 1] }}
        />
      </svg>
      {children !== undefined && <div className="absolute inset-0 grid place-items-center text-center">{children}</div>}
    </div>
  );
}
