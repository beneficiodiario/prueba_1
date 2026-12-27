"use client";

import { useI18n } from "@/components/i18n/provider";
import { ListGroup, ListRow, Sheet } from "@/components/ui";
import type { TransactionDTO } from "@/features/transactions/types";
import { categoryName, findCategory, paymentMethodName, type Category } from "@/lib/categories";
import { formatDate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";

export interface TransactionDetailSheetProps {
  open: boolean;
  onClose: () => void;
  transaction: TransactionDTO | null;
  categories: Category[];
  /** Quién lo apuntó. */
  author: string | null;
}

/** Movimiento que quien mira no puede cambiar: los mismos datos, sin formulario. */
export function TransactionDetailSheet({ open, onClose, transaction, categories, author }: TransactionDetailSheetProps) {
  const { t, lang, locale } = useI18n();
  if (!transaction) return null;
  const category = categoryName(findCategory(transaction.categoryId, categories, transaction.kind), lang);
  const method = transaction.paymentMethod && paymentMethodName(transaction.paymentMethod, lang);
  const details: [string, string | null][] = [
    [t("Importe", "Amount"), formatMoney(transaction.kind === "expense" ? -transaction.amountCents : transaction.amountCents, transaction.currency, { locale, signed: true })],
    [t("Fecha", "Date"), [formatDate(transaction.date, "medium", locale), transaction.time].filter(Boolean).join(" · ")],
    [t("Categoría", "Category"), category],
    [t("Lo apuntó", "Added by"), author],
    [t("Forma de pago", "Payment method"), method],
    [t("Nota", "Note"), transaction.note],
  ];
  return (
    <Sheet open={open} onClose={onClose} title={transaction.merchant || category} description={t("Con tu permiso puedes verlo, pero no cambiarlo.", "Your permission lets you see this, but not change it.")}>
      <ListGroup>
        {details.flatMap(([label, value]) => (value ? [<ListRow key={label} title={value} subtitle={label} />] : []))}
      </ListGroup>
    </Sheet>
  );
}
