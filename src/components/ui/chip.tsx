import type { ComponentPropsWithRef, ReactNode } from "react";
import { cn } from "@/lib/cn";

export interface ChipProps extends ComponentPropsWithRef<"button"> {
  selected?: boolean;
  icon?: ReactNode;
}

/** Píldora de filtro seleccionable (`aria-pressed`). Área táctil de 48 px. */
export function Chip({ selected = false, icon, className, children, type = "button", ...props }: ChipProps) {
  return (
    <button
      type={type}
      aria-pressed={selected}
      className={cn(
        "relative inline-flex h-10 shrink-0 select-none items-center gap-1.5 whitespace-nowrap rounded-pill border px-4 text-sm font-medium",
        "transition-[background-color,border-color,color,transform] duration-200 ease-out-quart active:scale-[0.95]",
        "after:absolute after:-inset-1 after:content-[''] [&_svg]:size-4 [&_svg]:shrink-0",
        selected
          ? "border-brand-500/45 bg-brand-500/12 text-brand-fg"
          : "border-line bg-surface text-fg-muted hover:border-line-strong hover:text-fg",
        className,
      )}
      {...props}
    >
      {icon}
      {children}
    </button>
  );
}

export type BadgeTone = "neutral" | "brand" | "success" | "danger" | "warning" | "info";

const TONES: Record<BadgeTone, string> = {
  neutral: "bg-surface-sunken text-fg-muted",
  brand: "bg-brand-500/12 text-brand-fg",
  success: "bg-success/12 text-success-fg",
  danger: "bg-danger/12 text-danger-fg",
  warning: "bg-warning/14 text-warning-fg",
  info: "bg-info/12 text-info-fg",
};

export interface BadgeProps extends ComponentPropsWithRef<"span"> {
  tone?: BadgeTone;
  size?: "sm" | "md";
  icon?: ReactNode;
}

/** Etiqueta de estado no interactiva. */
export function Badge({ tone = "neutral", size = "md", icon, className, children, ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-pill font-medium [&_svg]:shrink-0",
        size === "sm" ? "h-6 px-2 text-xs [&_svg]:size-3" : "h-7 px-2.5 text-[13px] [&_svg]:size-3.5",
        TONES[tone],
        className,
      )}
      {...props}
    >
      {icon}
      {children}
    </span>
  );
}
