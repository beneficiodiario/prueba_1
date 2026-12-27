"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import { IconButton } from "@/components/ui";
import { cn } from "@/lib/cn";
import { capitalize, formatMonthLabel, shiftMonth } from "../period";

/** Selector compacto "‹ noviembre 2026 ›". */
export function MonthStepper({
  month,
  min,
  max,
  onChange,
  className,
}: {
  month: string;
  /** Primer mes permitido (YYYY-MM). */
  min?: string;
  /** Último mes permitido (YYYY-MM). */
  max?: string;
  onChange: (month: string) => void;
  className?: string;
}) {
  const { t, locale } = useI18n();
  const prev = shiftMonth(month, -1);
  const next = shiftMonth(month, 1);
  return (
    <div
      className={cn(
        "flex items-center justify-between gap-1 rounded-pill border border-line bg-surface p-0.5 shadow-e1",
        className,
      )}
    >
      <IconButton
        aria-label={`${t("Mes anterior", "Previous month")}: ${formatMonthLabel(prev, locale)}`}
        disabled={min !== undefined && month <= min}
        onClick={() => onChange(prev)}
        className="disabled:opacity-30"
      >
        <ChevronLeft />
      </IconButton>
      <p aria-live="polite" className="min-w-0 flex-1 truncate text-center font-display text-[15px] font-semibold text-fg">
        {capitalize(formatMonthLabel(month, locale))}
      </p>
      <IconButton
        aria-label={`${t("Mes siguiente", "Next month")}: ${formatMonthLabel(next, locale)}`}
        disabled={max !== undefined && month >= max}
        onClick={() => onChange(next)}
        className="disabled:opacity-30"
      >
        <ChevronRight />
      </IconButton>
    </div>
  );
}
