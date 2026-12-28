"use client";

import { ArrowDownLeft, ArrowUpRight, Info } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import { Badge, IconTile, ListRow } from "@/components/ui";
import { cn } from "@/lib/cn";
import { formatDate, type ISODate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import type { AgendaEvent } from "../types";

const LOOKS = {
  expense: { icon: ArrowUpRight, color: "var(--expense)" },
  income: { icon: ArrowDownLeft, color: "var(--income)" },
  info: { icon: Info, color: "var(--info)" },
} as const;

export interface EventRowProps {
  event: AgendaEvent;
  today: ISODate;
  accountName?: string;
  /** En la lista de lo que está por confirmar: lleva la fecha, y el estado ya lo dice el título. */
  inPendingList?: boolean;
  onSelect: (event: AgendaEvent) => void;
}

export function EventRow({ event, today, accountName, inPendingList = false, onSelect }: EventRowProps) {
  const { t, locale } = useI18n();
  const { icon, color } = LOOKS[event.kind];
  const skipped = event.status === "skipped";
  // Un interés que ya tocaba y nadie ha apuntado como cobrado: que no parezca hecho.
  const overdue = event.kind !== "info" && event.date < today ? t("Sin apuntar", "Not recorded") : null;
  const statusText = { planned: overdue, pending: null, done: t("Apuntado", "Recorded"), skipped: t("Saltado", "Skipped") }[event.status];
  const subtitle = [inPendingList ? formatDate(event.date, "medium", locale) : null, statusText, accountName].filter(Boolean).join(" · ");

  return (
    <ListRow
      leading={<IconTile icon={icon} color={skipped ? "var(--fg-subtle)" : color} size="sm" />}
      title={event.title}
      subtitle={subtitle || undefined}
      href={event.charge ? undefined : event.href}
      onClick={event.charge ? () => onSelect(event) : undefined}
      trailing={
        <span className="flex flex-col items-end gap-1">
          {event.amountCents !== null && (
            <span className={cn("money font-semibold", skipped ? "text-fg-subtle line-through" : event.kind === "income" ? "text-income" : "text-expense")}>
              {event.kind === "income" && "+"}
              {formatMoney(event.amountCents, event.currency, { locale })}
            </span>
          )}
          {event.status === "pending" && !inPendingList && (
            <Badge size="sm" tone="warning">
              {t("Por confirmar", "To confirm")}
            </Badge>
          )}
        </span>
      }
    />
  );
}
