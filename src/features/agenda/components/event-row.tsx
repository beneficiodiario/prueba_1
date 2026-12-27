"use client";

import { ArrowDownLeft, ArrowUpRight, Info } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import { Badge, IconTile, ListRow } from "@/components/ui";
import { cn } from "@/lib/cn";
import { formatDate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import type { AgendaEvent } from "../types";

const LOOKS = {
  expense: { icon: ArrowUpRight, color: "var(--danger)" },
  income: { icon: ArrowDownLeft, color: "var(--success)" },
  info: { icon: Info, color: "var(--info)" },
} as const;

export interface EventRowProps {
  event: AgendaEvent;
  accountName?: string;
  /** En la lista de lo que está por confirmar: lleva la fecha, y el estado ya lo dice el título. */
  inPendingList?: boolean;
  onSelect: (event: AgendaEvent) => void;
}

export function EventRow({ event, accountName, inPendingList = false, onSelect }: EventRowProps) {
  const { t, locale } = useI18n();
  const { icon, color } = LOOKS[event.kind];
  const skipped = event.status === "skipped";
  const statusText = { planned: null, pending: null, done: t("Apuntado", "Recorded"), skipped: t("Saltado", "Skipped") }[event.status];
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
            <span className={cn("money font-semibold", skipped ? "text-fg-subtle line-through" : event.kind === "income" ? "text-success-fg" : "text-fg")}>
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
