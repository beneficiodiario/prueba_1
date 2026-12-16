import "server-only";
import { deleteTransactionForUser, updateTransactionForUser } from "@/features/transactions/service";
import { FALLBACK_CATEGORY } from "@/lib/categories";
import { tables } from "@/lib/db";
import type { SplitExpense, SplitParticipant } from "@/lib/db/schema";
import { dateInTimeZone, todayISO } from "@/lib/dates";
import { tr } from "@/server/i18n";
import type { TransactionInput } from "@/server/transactions";

/**
 * Enlace entre un reparto y Movimientos: el total es un gasto y cada persona que paga su parte,
 * un ingreso. El reparto guarda los ids; los movimientos no saben que vienen de un reparto, así
 * que se pueden editar o borrar por su cuenta.
 */

/** Categoría de lo que te devuelven. */
const PAYMENT_CATEGORY = "reembolsos";

export function expenseInput(split: SplitExpense): TransactionInput {
  return {
    kind: "expense",
    amountCents: split.totalCents,
    currency: split.currency,
    date: split.date,
    categoryId: split.categoryId ?? FALLBACK_CATEGORY.expense,
    merchant: split.title,
    note: tr("Gasto dividido", "Split bill"),
    accountId: split.accountId ?? null,
  };
}

export function paymentInput(split: SplitExpense, person: SplitParticipant): TransactionInput {
  return {
    kind: "income",
    amountCents: person.shareCents,
    currency: split.currency,
    date: person.paidAt ? dateInTimeZone(new Date(person.paidAt)) : todayISO(),
    categoryId: PAYMENT_CATEGORY,
    merchant: person.name,
    note: tr(`Su parte de ${split.title}`, `Their share of ${split.title}`),
    accountId: split.accountId ?? null,
  };
}

/** Quita los enlaces a movimientos que ya no existen. */
export async function forgetDeletedMovements(userId: string, splits: SplitExpense[]): Promise<SplitExpense[]> {
  const ids = splits.flatMap((s) => [s.expenseTxId, ...s.participants.map((p) => p.paymentTxId)]).filter((id): id is string => Boolean(id));
  const alive = new Set((await tables.transactions.getMany(userId, ids)).map((tx) => tx.id));
  const keep = (id: string | null | undefined) => (id && alive.has(id) ? id : null);
  return splits.map((s) => ({
    ...s,
    expenseTxId: keep(s.expenseTxId),
    participants: s.participants.map((p) => ({ ...p, paymentTxId: keep(p.paymentTxId) })),
  }));
}

/** Pasa al movimiento solo lo que ha cambiado en el reparto: lo que se retocó a mano en Movimientos se respeta. */
export async function updateMovement(userId: string, txId: string, before: TransactionInput, after: TransactionInput): Promise<void> {
  const keys = (Object.keys(after) as (keyof TransactionInput)[]).filter((key) => after[key] !== before[key]);
  if (keys.length === 0) return;
  await updateTransactionForUser(userId, txId, Object.fromEntries(keys.map((key) => [key, after[key]])));
}

export async function deleteMovement(userId: string, txId: string): Promise<void> {
  // Puede haberse borrado en Movimientos mientras tanto: el resultado es el mismo.
  if (await tables.transactions.get(userId, txId)) await deleteTransactionForUser(userId, txId);
}
