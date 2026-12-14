import Link from "next/link";
import { ReceiptText } from "lucide-react";
import { PAYMENT_METHODS, type Category } from "@/lib/categories";
import { cn } from "@/lib/cn";
import { formatDate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import type { TransactionDTO } from "../types";
import { CategoryTile } from "./category-tile";

export interface TransactionRowProps {
  transaction: TransactionDTO;
  /** Categoría ya resuelta (usa `findCategory(tx.categoryId, categories, tx.kind)`). */
  category: Category;
  /** Nombre de la cuenta del movimiento, si tiene. */
  accountName?: string;
  /** Fila pulsable como botón (solo desde componentes cliente). */
  onSelect?: (transaction: TransactionDTO) => void;
  /** Fila pulsable como enlace (válido desde Server Components), p. ej. `?editar=<id>`. */
  href?: string;
  /** Añade la fecha al subtítulo (para listas que no se agrupan por día). */
  showDate?: boolean;
  className?: string;
}

export function paymentMethodLabel(id: string | null): string | null {
  return PAYMENT_METHODS.find((p) => p.id === id)?.name ?? null;
}

/** Fila de un movimiento: categoría, comercio, detalle e importe (ingresos en verde con "+"). */
export function TransactionRow({ transaction: tx, category, accountName, onSelect, href, showDate = false, className }: TransactionRowProps) {
  const income = tx.kind === "income";
  const title = tx.merchant || category.name;
  const subtitle = [
    showDate ? formatDate(tx.date, "day-month") : null,
    tx.merchant ? category.name : null,
    accountName,
    tx.note,
    paymentMethodLabel(tx.paymentMethod),
  ]
    .filter(Boolean)
    .join(" · ");
  const amount = formatMoney(income ? tx.amountCents : -tx.amountCents, tx.currency, { signed: true });
  // El aria-label sustituye al contenido: tiene que incluir también la categoría y la fecha si se ven.
  const label = [
    `${income ? "Ingreso" : "Gasto"} de ${formatMoney(tx.amountCents, tx.currency)}`,
    title,
    tx.merchant ? category.name : null,
    accountName ? `cuenta ${accountName}` : null,
    showDate ? formatDate(tx.date, "medium") : null,
    tx.receiptId ? "con ticket" : null,
  ]
    .filter(Boolean)
    .join(" · ");

  const classes = cn(
    "group flex min-h-[64px] w-full items-center gap-3 px-4 py-2.5 text-left",
    (onSelect || href) &&
      "transition-[background-color,transform] duration-200 ease-out-quart hover:bg-surface-sunken/70 active:scale-[0.985] active:bg-surface-sunken focus-visible:-outline-offset-2",
    className,
  );

  const content = (
    <>
      <span className="relative shrink-0">
        <CategoryTile category={category} />
        {tx.receiptId && (
          <span
            aria-hidden
            className="absolute -bottom-1 -right-1 grid size-5 place-items-center rounded-full bg-surface text-fg-muted shadow-e1 ring-1 ring-line"
          >
            <ReceiptText className="size-3" strokeWidth={2.4} />
          </span>
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-medium text-fg">{title}</span>
        {subtitle && <span className="mt-0.5 block truncate text-sm text-fg-muted">{subtitle}</span>}
      </span>
      <span className={cn("money shrink-0 text-right text-[15px] font-semibold", income ? "text-success-fg" : "text-fg")}>
        {amount}
      </span>
    </>
  );

  if (href) {
    return (
      <Link href={href} scroll={false} aria-label={label} className={classes}>
        {content}
      </Link>
    );
  }
  if (onSelect) {
    return (
      <button type="button" onClick={() => onSelect(tx)} aria-label={label} className={classes}>
        {content}
      </button>
    );
  }
  return (
    <div className={classes} aria-label={label} role="group">
      {content}
    </div>
  );
}
