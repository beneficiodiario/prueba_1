import type { PaymentMethod, Transaction, TransactionKind } from "@/lib/db/schema";

/** Movimiento serializable (sin marcas de tiempo) que viaja entre servidor y cliente. */
export interface TransactionDTO {
  id: string;
  kind: TransactionKind;
  amountCents: number;
  currency: string;
  date: string;
  /** Hora de la compra, "HH:MM"; null si no se sabe. */
  time: string | null;
  categoryId: string;
  merchant: string | null;
  note: string | null;
  paymentMethod: PaymentMethod | null;
  taxCents: number | null;
  receiptId: string | null;
  accountId: string | null;
  /** Quién lo apuntó en una cuenta compartida (id de membresía); null = la persona titular. */
  createdBy: string | null;
  /** Etiquetas de la persona titular. En una cuenta compartida, los demás la ven vacía. */
  tagIds: string[];
}

export function toTransactionDTO(t: Transaction): TransactionDTO {
  return {
    id: t.id,
    kind: t.kind,
    amountCents: t.amountCents,
    currency: t.currency,
    date: t.date,
    time: t.time ?? null,
    categoryId: t.categoryId,
    merchant: t.merchant,
    note: t.note,
    paymentMethod: t.paymentMethod,
    taxCents: t.taxCents,
    receiptId: t.receiptId,
    accountId: t.accountId ?? null,
    createdBy: t.createdBy ?? null,
    tagIds: t.tagIds ?? [],
  };
}

/** Totales de un día en la moneda base (para la cabecera de cada grupo de la lista). */
export interface DayTotal {
  date: string;
  incomeCents: number;
  expenseCents: number;
}

/** Presupuesto con su progreso del mes, listo para pintar. */
export interface BudgetProgressDTO {
  id: string;
  categoryId: string;
  limitCents: number;
  spentCents: number;
  ratio: number;
}
