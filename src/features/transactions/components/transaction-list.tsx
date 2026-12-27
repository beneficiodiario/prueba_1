"use client";

import { useMemo } from "react";
import { AnimatePresence, motion } from "motion/react";
import { useReducedMotion } from "@/components/motion";
import { useI18n } from "@/components/i18n/provider";
import type { AccountOption } from "@/features/accounts/calc";
import { tagsOf, type TagOption } from "@/features/rules/types";
import { findCategory, type Category } from "@/lib/categories";
import { cn } from "@/lib/cn";
import { formatRelativeDay, todayISO } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { capitalize } from "../period";
import type { DayTotal, TransactionDTO } from "../types";
import { TransactionRow } from "./transaction-row";

export interface TransactionListProps {
  transactions: TransactionDTO[];
  categories: Category[];
  /** Para mostrar de qué cuenta es cada movimiento. */
  accounts?: readonly AccountOption[];
  /** Etiquetas de la persona, para mostrar las de cada movimiento. */
  tags?: readonly TagOption[];
  /** Modo de selección: ids elegidos. `onSelect` los marca en vez de abrirlos. */
  selectedIds?: ReadonlySet<string>;
  baseCurrency: string;
  /** Totales por día (moneda base). Si faltan, se calculan con las filas visibles en moneda base. */
  dayTotals?: DayTotal[];
  onSelect?: (transaction: TransactionDTO) => void;
  /** "YYYY-MM-DD" de referencia para "Hoy"/"Ayer" (pásalo desde el servidor para evitar desajustes). */
  today?: string;
  /** Cabeceras de día fijas al hacer scroll. */
  stickyHeaders?: boolean;
  className?: string;
}

/** Lista de movimientos agrupada por día con el neto de cada día. */
export function TransactionList({
  transactions,
  categories,
  accounts = [],
  tags = [],
  selectedIds,
  baseCurrency,
  dayTotals,
  onSelect,
  today,
  stickyHeaders = true,
  className,
}: TransactionListProps) {
  const { locale, lang } = useI18n();
  const reduced = useReducedMotion();
  const ref = today ?? todayISO();

  const groups = useMemo(() => {
    const totals = new Map((dayTotals ?? []).map((d) => [d.date, d]));
    const out: { date: string; items: TransactionDTO[]; net: number }[] = [];
    for (const tx of transactions) {
      let group = out.at(-1);
      if (!group || group.date !== tx.date) {
        group = { date: tx.date, items: [], net: 0 };
        out.push(group);
      }
      group.items.push(tx);
    }
    for (const g of out) {
      const t = totals.get(g.date);
      g.net = t
        ? t.incomeCents - t.expenseCents
        : g.items
            .filter((i) => i.currency === baseCurrency)
            .reduce((s, i) => s + (i.kind === "income" ? i.amountCents : -i.amountCents), 0);
    }
    return out;
  }, [transactions, dayTotals, baseCurrency]);

  return (
    <div className={cn("flex flex-col gap-4", className)}>
      {groups.map((g) => (
        <section key={g.date} aria-label={capitalize(formatRelativeDay(g.date, ref, locale))}>
          <div
            className={cn(
              "z-10 -mx-1 mb-1.5 flex items-baseline justify-between gap-3 rounded-pill px-3 py-1.5",
              stickyHeaders && "glass sticky top-[calc(3.5rem+var(--safe-top)+var(--notice-h,0px)+6px)] border-transparent lg:top-[calc(var(--notice-h,0px)+0.75rem)]",
            )}
          >
            <h3 className="truncate text-sm font-semibold text-fg">{capitalize(formatRelativeDay(g.date, ref, locale))}</h3>
            <span
              className={cn("money shrink-0 text-sm font-semibold", g.net > 0 ? "text-success-fg" : "text-fg-muted")}
            >
              {formatMoney(g.net, baseCurrency, { locale, signed: true })}
            </span>
          </div>
          <ul className="divide-y divide-line/80 overflow-hidden rounded-card border border-line bg-surface shadow-e1">
            <AnimatePresence initial={false}>
              {g.items.map((tx) => (
                <motion.li
                  key={tx.id}
                  initial={reduced ? { opacity: 0 } : { opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reduced ? { opacity: 0 } : { opacity: 0, height: 0 }}
                  transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
                >
                  <TransactionRow
                    transaction={tx}
                    category={findCategory(tx.categoryId, categories, tx.kind)}
                    accountName={accounts.find((a) => a.id === tx.accountId)?.name}
                    tags={tagsOf(tx.tagIds, tags)}
                    selected={selectedIds?.has(tx.id)}
                    onSelect={onSelect}
                    lang={lang}
                  />
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
        </section>
      ))}
    </div>
  );
}
