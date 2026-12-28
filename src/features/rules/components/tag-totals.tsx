"use client";

import { useState } from "react";
import { useI18n } from "@/components/i18n/provider";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui";
import { cn } from "@/lib/cn";
import { formatMoney } from "@/lib/money";
import type { TagOption } from "../types";
import { TagDot } from "./tag-dot";

export interface TagTotalItem {
  tagId: string;
  expenseCents: number;
  incomeCents: number;
  count: number;
}

const PREVIEW = 5;

/** Lo gastado e ingresado con cada etiqueta en el periodo. Al tocar una se filtra la lista. */
export function TagTotals({
  items,
  tags,
  currency,
  selectedId,
  onSelect,
}: {
  items: readonly TagTotalItem[];
  tags: readonly TagOption[];
  currency: string;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
}) {
  const { t, locale } = useI18n();
  const [expanded, setExpanded] = useState(false);
  const rows = items.flatMap((item) => {
    const tag = tags.find((x) => x.id === item.tagId);
    return tag ? [{ ...item, tag }] : [];
  });
  if (rows.length === 0) return null;
  const selectedIndex = rows.findIndex((r) => r.tagId === selectedId);
  const visible = expanded ? rows : rows.slice(0, Math.max(PREVIEW, selectedIndex + 1));
  const money = (cents: number, signed = false) => formatMoney(cents, currency, { locale, signed });

  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2">{t("Por etiquetas", "By tag")}</CardTitle>
        <CardDescription>{t("Toca una para ver sus movimientos", "Tap one to see its transactions")}</CardDescription>
      </CardHeader>
      <ul className="flex flex-col gap-0.5">
        {visible.map(({ tag, expenseCents, incomeCents, count }) => {
          const active = tag.id === selectedId;
          return (
            <li key={tag.id}>
              <button
                type="button"
                aria-pressed={active}
                onClick={() => onSelect(active ? null : tag.id)}
                className={cn(
                  "flex min-h-12 w-full items-center gap-3 rounded-btn px-2 py-1.5 text-left transition-[background-color,transform] duration-200 ease-out-quart active:scale-[0.985]",
                  active ? "bg-brand-500/10" : "hover:bg-surface-sunken",
                )}
              >
                <TagDot color={tag.color} className="size-3" />
                <span className="min-w-0 flex-1">
                  <span className={cn("block truncate text-sm text-fg", active ? "font-semibold" : "font-medium")}>{tag.name}</span>
                  <span className="block text-xs text-fg-subtle">
                    {count} {count === 1 ? t("movimiento", "transaction") : t("movimientos", "transactions")}
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  {(expenseCents > 0 || incomeCents === 0) && <span className="money block text-sm font-semibold text-expense">{money(expenseCents)}</span>}
                  {incomeCents > 0 && <span className="money block text-sm font-semibold text-income">{money(incomeCents, true)}</span>}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {(rows.length > visible.length || expanded) && (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="mt-2 h-11 w-full rounded-btn text-sm font-semibold text-brand-fg transition-colors hover:bg-brand-500/10"
        >
          {expanded ? t("Ver menos", "Show less") : t(`Ver las ${rows.length} etiquetas`, `Show all ${rows.length} tags`)}
        </button>
      )}
    </Card>
  );
}
