"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import { Chip, IconButton } from "@/components/ui";
import { cn } from "@/lib/cn";
import { PERIOD_PILLS, formatMonthLabel, shiftMonth, type PeriodSlug, type ResolvedPeriod } from "../period";

export interface PeriodControlProps {
  period: ResolvedPeriod;
  /** Mes actual (YYYY-MM): no se puede avanzar más allá. */
  currentMonth: string;
  onPill: (slug: PeriodSlug) => void;
  onMonth: (month: string) => void;
  className?: string;
}

/** Píldoras de periodo rápidas + selector de mes "‹ noviembre 2026 ›". */
export function PeriodControl({ period, currentMonth, onPill, onMonth, className }: PeriodControlProps) {
  const { t, locale, lang } = useI18n();
  const canGoNext = period.month < currentMonth;
  return (
    <div className={cn("flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between", className)}>
      <div
        role="group"
        aria-label={t("Periodo", "Period")}
        className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 py-1 sm:mx-0 sm:px-0"
      >
        {PERIOD_PILLS.map((p) => (
          <Chip key={p.slug} selected={period.slug === p.slug} onClick={() => onPill(p.slug)}>
            {p.label[lang]}
          </Chip>
        ))}
      </div>

      <div className="flex items-center justify-between gap-1 rounded-pill border border-line bg-surface p-0.5 shadow-e1 sm:min-w-64">
        <IconButton
          aria-label={`${t("Mes anterior", "Previous month")}: ${formatMonthLabel(shiftMonth(period.month, -1), locale)}`}
          onClick={() => onMonth(shiftMonth(period.month, -1))}
        >
          <ChevronLeft />
        </IconButton>
        <p
          aria-live="polite"
          className={cn(
            "min-w-0 flex-1 truncate text-center font-display text-[15px] font-semibold first-letter:uppercase",
            period.isMonth ? "text-fg" : "text-fg-muted",
          )}
        >
          {period.label}
        </p>
        <IconButton
          aria-label={`${t("Mes siguiente", "Next month")}: ${formatMonthLabel(period.isMonth ? shiftMonth(period.month, 1) : period.month, locale)}`}
          disabled={period.isMonth && !canGoNext}
          onClick={() => onMonth(period.isMonth ? shiftMonth(period.month, 1) : period.month)}
          className="disabled:opacity-30"
        >
          <ChevronRight />
        </IconButton>
      </div>
    </div>
  );
}
