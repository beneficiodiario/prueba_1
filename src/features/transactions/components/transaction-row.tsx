import Link from "@/components/host/link";
import { Check, ReceiptText } from "lucide-react";
import { TagLine } from "@/features/rules/components/tag-dot";
import type { TagOption } from "@/features/rules/types";
import { categoryName, paymentMethodName, type Category } from "@/lib/categories";
import { cn } from "@/lib/cn";
import { formatDate } from "@/lib/dates";
import { LOCALES, translator, type Lang } from "@/lib/i18n";
import { formatMoney } from "@/lib/money";
import type { TransactionDTO } from "../types";
import { CategoryTile } from "./category-tile";

export interface TransactionRowProps {
  transaction: TransactionDTO;
  /** Categoría ya resuelta (usa `findCategory(tx.categoryId, categories, tx.kind)`). */
  category: Category;
  /** Nombre de la cuenta del movimiento, si tiene. */
  accountName?: string;
  /** Etiquetas del movimiento, ya resueltas. */
  tags?: readonly TagOption[];
  /** Modo de selección: la fila se marca y se desmarca (`onSelect`) en vez de abrirse. */
  selected?: boolean;
  /** Fila pulsable como botón (solo desde componentes cliente). */
  onSelect?: (transaction: TransactionDTO) => void;
  /** Fila pulsable como enlace (válido desde Server Components), p. ej. `?editar=<id>`. */
  href?: string;
  /** Añade la fecha al subtítulo (para listas que no se agrupan por día). */
  showDate?: boolean;
  /** Idioma de los textos: se pinta en servidor y en cliente, así que lo pasa quien la usa. */
  lang?: Lang;
  className?: string;
}

export function paymentMethodLabel(id: string | null, lang: Lang = "es"): string | null {
  return id ? paymentMethodName(id, lang) : null;
}

/** Fila de un movimiento: categoría, comercio, detalle e importe (ingresos en verde con "+", gastos en rojo con "-"). */
export function TransactionRow({ transaction: tx, category, accountName, tags = [], selected, onSelect, href, showDate = false, lang = "es", className }: TransactionRowProps) {
  const t = translator(lang);
  const locale = LOCALES[lang];
  const name = categoryName(category, lang);
  const income = tx.kind === "income";
  const title = tx.merchant || name;
  const subtitle = [
    showDate ? formatDate(tx.date, "day-month", locale) : null,
    tx.merchant ? name : null,
    accountName,
    tx.note,
    paymentMethodLabel(tx.paymentMethod, lang),
  ]
    .filter(Boolean)
    .join(" · ");
  const amount = formatMoney(income ? tx.amountCents : -tx.amountCents, tx.currency, { locale, signed: true });
  // El aria-label sustituye al contenido: tiene que incluir también la categoría y la fecha si se ven.
  const label = [
    `${income ? t("Ingreso de", "Income of") : t("Gasto de", "Expense of")} ${formatMoney(tx.amountCents, tx.currency, { locale })}`,
    title,
    tx.merchant ? name : null,
    accountName ? t(`cuenta ${accountName}`, `account: ${accountName}`) : null,
    showDate ? formatDate(tx.date, "medium", locale) : null,
    tags.length > 0 ? `${t("etiquetas", "tags")}: ${tags.map((tag) => tag.name).join(", ")}` : null,
    tx.receiptId ? t("con ticket", "with receipt") : null,
  ]
    .filter(Boolean)
    .join(" · ");

  const classes = cn(
    "group flex min-h-[64px] w-full items-center gap-3 px-4 py-2.5 text-left",
    (onSelect || href) &&
      "transition-[background-color,transform] duration-200 ease-out-quart hover:bg-surface-sunken/70 active:scale-[0.985] active:bg-surface-sunken focus-visible:-outline-offset-2",
    selected && "bg-brand-500/10 hover:bg-brand-500/15",
    className,
  );

  const content = (
    <>
      <span className="relative shrink-0">
        {selected ? (
          <span aria-hidden className="squircle grid size-11 place-items-center bg-brand-600 text-white">
            <Check className="size-6" strokeWidth={3} />
          </span>
        ) : (
          <CategoryTile category={category} />
        )}
        {tx.receiptId && !selected && (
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
        {tags.length > 0 && <TagLine tags={tags} className="mt-1" />}
      </span>
      <span className={cn("money shrink-0 text-right text-[15px] font-semibold", income ? "text-income" : "text-expense")}>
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
      <button type="button" onClick={() => onSelect(tx)} aria-label={label} aria-pressed={selected} className={classes}>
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
