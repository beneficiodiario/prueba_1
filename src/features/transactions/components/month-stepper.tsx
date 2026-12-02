"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { IconButton } from "@/components/ui";
import { cn } from "@/lib/cn";
import { capitalize, formatMonthLabel, shiftMonth } from "../period";

/** Selector compacto "‹ noviembre 2026 ›". */
export function MonthStepper({
  month,
  max,
  onChange,
  className,
}: {
  month: string;
  /** Último mes permitido (YYYY-MM). */
  max?: string;
  onChange: (month: string) => void;
  className?: string;
}) {
  const prev = shiftMonth(month, -1);
  const next = shiftMonth(month, 1);
  return (
    <div
      className={cn(
        "flex items-center justify-between gap-1 rounded-pill border border-line bg-surface p-0.5 shadow-e1",
        className,
      )}
    >
      <IconButton aria-label={`Mes anterior: ${formatMonthLabel(prev)}`} onClick={() => onChange(prev)}>
        <ChevronLeft />
      </IconButton>
      <p aria-live="polite" className="min-w-0 flex-1 truncate text-center font-display text-[15px] font-semibold text-fg">
        {capitalize(formatMonthLabel(month))}
      </p>
      <IconButton
        aria-label={`Mes siguiente: ${formatMonthLabel(next)}`}
        disabled={max !== undefined && month >= max}
        onClick={() => onChange(next)}
        className="disabled:opacity-30"
      >
        <ChevronRight />
      </IconButton>
    </div>
  );
}
