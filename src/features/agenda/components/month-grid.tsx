"use client";

import { useRef, type KeyboardEvent } from "react";
import { useI18n } from "@/components/i18n/provider";
import { cn } from "@/lib/cn";
import { formatDate, type ISODate } from "@/lib/dates";
import { dayAfterKey, monthWeeks } from "../calendar";
import type { AgendaEvent } from "../types";

const DOTS = 3;
const TITLES = 2;

function dotColor({ kind, status }: AgendaEvent): string {
  if (status === "skipped") return "bg-line-strong";
  if (status === "pending") return "bg-warning";
  const color = kind === "income" ? "bg-income" : kind === "expense" ? "bg-expense" : "bg-info";
  return status === "done" ? `${color} opacity-45` : color;
}

export interface MonthGridProps {
  month: string;
  today: ISODate;
  selected: ISODate;
  byDay: ReadonlyMap<ISODate, AgendaEvent[]>;
  onSelect: (date: ISODate) => void;
}

/** Mes en cuadrícula. Las flechas mueven el día elegido; solo ese entra en el orden de tabulación. */
export function MonthGrid({ month, today, selected, byDay, onSelect }: MonthGridProps) {
  const { t, locale } = useI18n();
  const table = useRef<HTMLTableElement>(null);
  const weeks = monthWeeks(month);
  // Una semana cualquiera que empieza en lunes: solo para los nombres.
  const weekdays = Array.from({ length: 7 }, (_, i) => {
    const day = new Date(2024, 0, 1 + i);
    return { short: new Intl.DateTimeFormat(locale, { weekday: "short" }).format(day), long: new Intl.DateTimeFormat(locale, { weekday: "long" }).format(day) };
  });

  function onKeyDown(e: KeyboardEvent<HTMLTableElement>) {
    const next = dayAfterKey(selected, e.key);
    if (!next) return;
    e.preventDefault();
    onSelect(next);
    table.current?.querySelector<HTMLElement>(`[data-day="${next}"]`)?.focus();
  }

  return (
    <table ref={table} onKeyDown={onKeyDown} className="w-full table-fixed border-separate border-spacing-0.5 sm:border-spacing-1" aria-label={t("Días del mes", "Days of the month")}>
      <thead>
        <tr>
          {weekdays.map((d) => (
            <th key={d.long} scope="col" abbr={d.long} className="pb-1.5 text-center text-xs font-medium text-fg-subtle">
              {d.short}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {weeks.map((week, i) => (
          <tr key={i}>
            {week.map((date, j) => (
              <td key={date ?? j} className="p-0 align-top">
                {date && <Day date={date} events={byDay.get(date) ?? []} isToday={date === today} selected={date === selected} onSelect={() => onSelect(date)} />}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Day({ date, events, isToday, selected, onSelect }: { date: ISODate; events: AgendaEvent[]; isToday: boolean; selected: boolean; onSelect: () => void }) {
  const { t, locale } = useI18n();
  const pending = events.filter((e) => e.status === "pending").length;
  const label = [
    formatDate(date, "long", locale),
    isToday ? t("hoy", "today") : null,
    events.length === 0 ? t("nada", "nothing") : events.length === 1 ? events[0].title : t(`${events.length} apuntes`, `${events.length} items`),
    pending > 0 ? t(`${pending} por confirmar`, `${pending} to confirm`) : null,
  ];
  return (
    <button
      type="button"
      data-day={date}
      tabIndex={selected ? 0 : -1}
      aria-pressed={selected}
      aria-current={isToday ? "date" : undefined}
      aria-label={label.filter(Boolean).join(", ")}
      onClick={onSelect}
      className={cn(
        "flex h-14 w-full flex-col items-center gap-1 rounded-field border px-0.5 py-1.5 transition-[background-color,border-color] duration-150 ease-out-quart sm:h-[5.5rem] sm:items-stretch sm:px-1.5",
        selected ? "border-brand-500/60 bg-brand-500/10" : "border-transparent hover:bg-surface-sunken",
      )}
    >
      <span className={cn("money flex size-6 shrink-0 items-center justify-center rounded-full text-[13px]", isToday ? "bg-brand-gradient font-bold text-white" : "text-fg")}>{Number(date.slice(8))}</span>
      <span className="flex items-center gap-0.5 sm:hidden">
        {events.slice(0, DOTS).map((e) => (
          <span key={e.id} className={cn("size-1.5 rounded-full", dotColor(e))} />
        ))}
        {events.length > DOTS && <span className="text-[10px] leading-none text-fg-subtle">+</span>}
      </span>
      <span className="hidden min-w-0 flex-col gap-0.5 sm:flex">
        {events.slice(0, TITLES).map((e) => (
          <span key={e.id} className="flex min-w-0 items-center gap-1 text-xs text-fg-muted">
            <span className={cn("size-1.5 shrink-0 rounded-full", dotColor(e))} />
            <span className={cn("truncate", e.status === "skipped" && "line-through")}>{e.title}</span>
          </span>
        ))}
        {events.length > TITLES && <span className="text-left text-[11px] leading-none text-fg-subtle">{t(`y ${events.length - TITLES} más`, `${events.length - TITLES} more`)}</span>}
      </span>
    </button>
  );
}
