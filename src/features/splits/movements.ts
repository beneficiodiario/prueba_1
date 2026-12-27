import "server-only";
import { deleteTransactionForUser, updateTransactionForUser } from "@/features/transactions/service";
import { tables } from "@/lib/db";
import type { SplitExpense, SplitParticipant } from "@/lib/db/schema";
import { tr } from "@/server/i18n";
import type { TransactionInput } from "@/server/transactions";
import { expenseMovement, movementChanges, paymentMovement } from "./build";

/**
 * Enlace entre un reparto y Movimientos: el total es un gasto y cada persona que paga su parte,
 * un ingreso. El reparto guarda los ids; los movimientos no saben que vienen de un reparto, así
 * que se pueden editar o borrar por su cuenta.
 */

export const expenseInput = (split: SplitExpense): TransactionInput => expenseMovement(split, tr);

export const paymentInput = (split: SplitExpense, person: SplitParticipant): TransactionInput => paymentMovement(split, person, tr);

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

/** Pasa al movimiento solo lo que ha cambiado en el reparto. */
export async function updateMovement(userId: string, txId: string, before: TransactionInput, after: TransactionInput): Promise<void> {
  const changes = movementChanges(before, after);
  if (changes) await updateTransactionForUser(userId, txId, changes);
}

export async function deleteMovement(userId: string, txId: string): Promise<void> {
  // Puede haberse borrado en Movimientos mientras tanto: el resultado es el mismo.
  if (await tables.transactions.get(userId, txId)) await deleteTransactionForUser(userId, txId);
}
