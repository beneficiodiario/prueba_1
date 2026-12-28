"use client";

import Link from "@/components/host/link";
import { ArrowLeftRight, ReceiptText, Trash2 } from "lucide-react";
import { CategoryIcon } from "@/components/category-icon";
import { useI18n } from "@/components/i18n/provider";
import { EmptyState, IconTile } from "@/components/ui";
import { cn } from "@/lib/cn";
import { formatDate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import type { LedgerRow } from "../ledger-rows";

export interface LedgerProps {
  rows: LedgerRow[];
  /** Apuntes que hay en total (pueden ser más de los que se pintan). */
  total: number;
  currency: string;
  emptyText: string;
  /** Qué abre un movimiento: una página o una hoja. */
  transactionHref?: (id: string) => string;
  onTransaction?: (id: string) => void;
  /** Sin esto, los traspasos son de solo lectura. */
  onRemoveTransfer?: (row: LedgerRow) => void;
  /** Dónde ver los apuntes que no caben. */
  moreHint?: string;
  /** Enseñar el saldo que deja cada apunte. */
  showBalance?: boolean;
}

/** Extracto de una cuenta, propia o compartida. */
export function Ledger({ rows, total, currency, emptyText, transactionHref, onTransaction, onRemoveTransfer, moreHint, showBalance = true }: LedgerProps) {
  const { t } = useI18n();
  return (
    <section aria-labelledby="extracto" className="flex flex-col gap-3">
      <h2 id="extracto" className="px-1 text-xl font-bold">
        {t("Extracto", "Statement")}
      </h2>
      {rows.length === 0 ? (
        <EmptyState
          icon={<ReceiptText />}
          title={t("Sin apuntes", "No entries")}
          description={emptyText}
          className="rounded-card border border-dashed border-line-strong"
        />
      ) : (
        <ul className="divide-y divide-line/80 overflow-hidden rounded-card border border-line bg-surface shadow-e1">
          {rows.map((row) => (
            <li key={row.id}>
              <LedgerLine
                row={row}
                currency={currency}
                showBalance={showBalance}
                href={transactionHref?.(row.id)}
                onOpen={onTransaction && (() => onTransaction(row.id))}
                onRemove={onRemoveTransfer && (() => onRemoveTransfer(row))}
              />
            </li>
          ))}
        </ul>
      )}
      {total > rows.length && (
        <p className="text-center text-xs text-fg-subtle">
          {t(`Ves los ${rows.length} apuntes más recientes de ${total}.`, `Showing the latest ${rows.length} entries of ${total}.`)} {moreHint}
        </p>
      )}
    </section>
  );
}

interface LedgerLineProps {
  row: LedgerRow;
  currency: string;
  showBalance: boolean;
  href?: string;
  onOpen?: () => void;
  onRemove?: () => void;
}

function LedgerLine({ row, currency, showBalance, href, onOpen, onRemove }: LedgerLineProps) {
  const { t, locale } = useI18n();
  const details = [row.author, formatDate(row.date, "medium", locale), row.upcoming ? t("previsto", "upcoming") : null, row.subtitle];
  const content = (
    <>
      {row.category ? (
        <IconTile icon={<CategoryIcon name={row.category.icon} />} color={row.category.color} />
      ) : (
        <IconTile icon={<ArrowLeftRight />} color="var(--info)" />
      )}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-medium text-fg">{row.title}</span>
        <span className="mt-0.5 block truncate text-sm text-fg-muted">{details.filter(Boolean).join(" · ")}</span>
      </span>
      <span className="shrink-0 text-right">
        <span className={cn("money block text-[15px] font-semibold", row.deltaCents > 0 ? "text-income" : row.type === "transaction" ? "text-expense" : "text-fg")}>
          {formatMoney(row.deltaCents, currency, { locale, signed: true })}
        </span>
        {showBalance && (
          <span className="money block text-xs text-fg-subtle">
            <span className="sr-only">{t("Saldo", "Balance")}: </span>
            {formatMoney(row.balanceCents, currency, { locale })}
          </span>
        )}
      </span>
    </>
  );
  const classes = "flex min-h-[64px] w-full items-center gap-3 px-4 py-2.5 text-left";
  const interactive = cn(classes, "transition-colors duration-200 hover:bg-surface-sunken/70 focus-visible:-outline-offset-2");
  if (row.type === "transaction" && href) {
    return (
      <Link href={href} className={interactive}>
        {content}
      </Link>
    );
  }
  if (row.type === "transaction" && onOpen) {
    return (
      <button type="button" onClick={onOpen} className={interactive}>
        {content}
      </button>
    );
  }
  return (
    <div className={cn(classes, onRemove && "pr-2")}>
      {content}
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          aria-label={`${t("Eliminar traspaso", "Delete transfer")}: ${row.title}`}
          className="grid size-11 shrink-0 place-items-center rounded-full text-fg-subtle transition-colors hover:bg-danger/10 hover:text-danger-fg"
        >
          <Trash2 aria-hidden className="size-4" />
        </button>
      )}
    </div>
  );
}
