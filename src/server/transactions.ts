import "server-only";
import { z } from "zod";
import { newId, tables, type UserLockScope } from "@/lib/db";
import type { Transaction } from "@/lib/db/schema";
import { isClockTime, isISODate } from "@/lib/dates";
import { foldText } from "@/lib/fold";
import { activateReferralOnFirstMovement } from "@/features/profile/server/activation";
import { MAX_TAGS_PER_TRANSACTION } from "@/features/rules/limits";
import { ApiError } from "./api";
import { tr } from "./i18n";

/**
 * Núcleo de datos de movimientos (gastos e ingresos).
 * Todas las funciones reciben `userId` y solo tocan las claves de ese usuario:
 * nadie puede leer ni modificar movimientos de otra persona.
 *
 * No hay SQL: `loadTransactions` trae todos los movimientos del usuario en una
 * sola orden y el filtrado, el orden y las sumas se hacen en memoria con las
 * funciones puras de este módulo. Carga UNA vez por petición y reutiliza el array.
 */

export const transactionInputSchema = z.object({
  kind: z.enum(["expense", "income"]),
  amountCents: z
    .number({ error: () => tr("Introduce un importe.", "Enter an amount.") })
    .int({ error: () => tr("El importe no es válido.", "That amount isn't valid.") })
    .positive({ error: () => tr("El importe debe ser mayor que cero.", "The amount must be greater than zero.") })
    .max(1_000_000_000_00, { error: () => tr("El importe es demasiado grande.", "That amount is too large.") }),
  currency: z
    .string()
    .trim()
    .regex(/^[A-Za-z]{3}$/, { error: () => tr("Moneda no válida.", "That currency isn't valid.") })
    .transform((v) => v.toUpperCase())
    .default("EUR"),
  date: z.string().refine(isISODate, { error: () => tr("La fecha no es válida.", "That date isn't valid.") }),
  time: z.string().refine(isClockTime, { error: () => tr("La hora no es válida.", "That time isn't valid.") }).nullish(),
  categoryId: z.string().trim().min(1, { error: () => tr("Elige una categoría.", "Choose a category.") }).max(64),
  merchant: z.string().trim().max(120, { error: () => tr("Máximo 120 caracteres.", "120 characters maximum.") }).nullish(),
  note: z.string().trim().max(500, { error: () => tr("Máximo 500 caracteres.", "500 characters maximum.") }).nullish(),
  paymentMethod: z.enum(["card", "cash", "transfer", "bizum", "direct_debit", "other"]).nullish(),
  taxCents: z.number().int().min(0).max(1_000_000_000_00).nullish(),
  receiptId: z.string().trim().max(64).nullish(),
  accountId: z.string().trim().max(64).nullish(),
  tagIds: z
    .array(z.string().trim().min(1).max(64))
    .transform((ids) => [...new Set(ids)])
    .refine((ids) => ids.length <= MAX_TAGS_PER_TRANSACTION, {
      error: () => tr(`Hasta ${MAX_TAGS_PER_TRANSACTION} etiquetas por movimiento.`, `Up to ${MAX_TAGS_PER_TRANSACTION} tags per transaction.`),
    })
    .optional(),
});

export type TransactionInput = z.input<typeof transactionInputSchema>;

/**
 * Ámbito del cerrojo por usuario (`withUserLock`) que protege las operaciones que dependen de
 * que una categoría propia siga existiendo: crear un gasto con ella, borrarla, presupuestos…
 */
export const MOVEMENTS_LOCK_SCOPE = "movimientos" satisfies UserLockScope;

/**
 * Tope de movimientos por usuario. Cada página que muestra movimientos lee la tabla entera
 * (un movimiento ocupa unos 450 bytes): 5.000 son ~2 MB por lectura, que es lo que la base
 * de datos gratuita y una respuesta rápida pueden permitirse.
 */
export const MAX_TRANSACTIONS_PER_USER = 5_000;

const emptyToNull = (v: string | null | undefined) => (v && v.length > 0 ? v : null);

/** El IVA incluido nunca puede superar el importe del movimiento (lo comprueba el núcleo para todos los módulos). */
function assertTaxWithinAmount(amountCents: number, taxCents: number | null | undefined): void {
  if (taxCents != null && taxCents > amountCents) {
    throw new ApiError(400, tr("Revisa los datos introducidos.", "Check the details you entered."), {
      taxCents: tr("El IVA no puede ser mayor que el importe.", "VAT can't be more than the amount."),
    });
  }
}

/** Todos los movimientos del usuario (sin ordenar). Una sola orden a la base de datos. */
export function loadTransactions(userId: string): Promise<Transaction[]> {
  return tables.transactions.all(userId);
}

export async function createTransaction(
  userId: string,
  input: TransactionInput,
  opts: { id?: string; createdBy?: string | null } = {},
): Promise<Transaction> {
  const data = transactionInputSchema.parse(input);
  assertTaxWithinAmount(data.amountCents, data.taxCents);
  const existing = await tables.transactions.count(userId);
  if (existing >= MAX_TRANSACTIONS_PER_USER) {
    throw new ApiError(409, tr("Has llegado al máximo de movimientos. Borra los que ya no necesites para añadir más.", "You've reached the maximum number of transactions. Delete any you no longer need to add more."));
  }
  const now = Date.now();
  const row: Transaction = {
    id: opts.id ?? newId(),
    userId,
    kind: data.kind,
    amountCents: data.amountCents,
    currency: data.currency,
    date: data.date,
    time: data.time ?? null,
    categoryId: data.categoryId,
    merchant: emptyToNull(data.merchant),
    note: emptyToNull(data.note),
    paymentMethod: data.paymentMethod ?? null,
    taxCents: data.taxCents ?? null,
    receiptId: emptyToNull(data.receiptId),
    accountId: emptyToNull(data.accountId),
    ...(opts.createdBy ? { createdBy: opts.createdBy } : {}),
    ...(data.tagIds?.length ? { tagIds: data.tagIds } : {}),
    createdAt: now,
    updatedAt: now,
  };
  if (!(await tables.transactions.insertIfAbsent(userId, row))) {
    throw new ApiError(409, tr("Ese movimiento ya existe.", "That transaction already exists."));
  }
  // Primer movimiento de la cuenta: si vino invitada, la invitación empieza a contar. Solo en
  // ese caso cuesta órdenes (ninguna en un movimiento normal) y nunca hace fallar el alta.
  if (existing === 0) await activateReferralOnFirstMovement(userId);
  return row;
}

export function getTransaction(userId: string, id: string): Promise<Transaction | null> {
  return tables.transactions.get(userId, id);
}

export async function updateTransaction(
  userId: string,
  id: string,
  input: Partial<TransactionInput>,
): Promise<Transaction> {
  const data = transactionInputSchema.partial().parse(input);
  const patch: Partial<Transaction> = {};
  if (data.kind !== undefined) patch.kind = data.kind;
  if (data.amountCents !== undefined) patch.amountCents = data.amountCents;
  if (input.currency !== undefined && data.currency !== undefined) patch.currency = data.currency;
  if (data.date !== undefined) patch.date = data.date;
  if (data.time !== undefined) patch.time = data.time;
  if (data.categoryId !== undefined) patch.categoryId = data.categoryId;
  if (data.merchant !== undefined) patch.merchant = emptyToNull(data.merchant);
  if (data.note !== undefined) patch.note = emptyToNull(data.note);
  if (data.paymentMethod !== undefined) patch.paymentMethod = data.paymentMethod ?? null;
  if (data.taxCents !== undefined) patch.taxCents = data.taxCents ?? null;
  if (data.receiptId !== undefined) patch.receiptId = emptyToNull(data.receiptId);
  if (data.accountId !== undefined) patch.accountId = emptyToNull(data.accountId);
  if (data.tagIds !== undefined) patch.tagIds = data.tagIds;

  const current = await tables.transactions.get(userId, id);
  if (!current) throw new ApiError(404, tr("No encontramos ese movimiento.", "We couldn't find that transaction."));
  assertTaxWithinAmount(
    patch.amountCents ?? current.amountCents,
    patch.taxCents !== undefined ? patch.taxCents : current.taxCents,
  );
  // Quien lo apuntó lo hizo en la otra cuenta: en la nueva no está, o es otra persona a efectos del balance.
  if (patch.accountId !== undefined && patch.accountId !== (current.accountId ?? null) && current.createdBy) patch.createdBy = null;
  const next: Transaction = { ...current, ...patch, id: current.id, userId, updatedAt: Date.now() };
  if (next.tagIds?.length === 0) delete next.tagIds;
  // Solo si sigue existiendo: si otra petición lo borró entre la lectura y aquí, 404 (no se resucita).
  if (!(await tables.transactions.replaceIfExists(userId, next))) throw new ApiError(404, tr("No encontramos ese movimiento.", "We couldn't find that transaction."));
  return next;
}

export async function deleteTransaction(userId: string, id: string): Promise<void> {
  if (!(await tables.transactions.delete(userId, id))) throw new ApiError(404, tr("No encontramos ese movimiento.", "We couldn't find that transaction."));
}

export interface TransactionFilter {
  /** Inclusivo, "YYYY-MM-DD". */
  from?: string;
  /** Inclusivo, "YYYY-MM-DD". */
  to?: string;
  kind?: "expense" | "income";
  categoryId?: string;
  /** Busca en comercio y nota. */
  search?: string;
  limit?: number;
  offset?: number;
}

/**
 * ¿Aparece el texto buscado en el comercio o en la nota? No distingue mayúsculas ni
 * tildes, y trata cualquier carácter que escriba el usuario (%, _, *…) como texto literal.
 */
export function matchesSearch(tx: Pick<Transaction, "merchant" | "note">, search: string | null | undefined): boolean {
  const term = search?.trim();
  if (!term) return true;
  const needle = foldText(term);
  return (tx.merchant !== null && foldText(tx.merchant).includes(needle)) || (tx.note !== null && foldText(tx.note).includes(needle));
}

/** Aplica el filtro (sin paginar ni ordenar) a un array ya cargado. */
export function filterTransactions(rows: readonly Transaction[], filter: TransactionFilter = {}): Transaction[] {
  return rows.filter(
    (tx) =>
      (!filter.from || tx.date >= filter.from) &&
      (!filter.to || tx.date <= filter.to) &&
      (!filter.kind || tx.kind === filter.kind) &&
      (!filter.categoryId || tx.categoryId === filter.categoryId) &&
      matchesSearch(tx, filter.search),
  );
}

/** Del más reciente al más antiguo (por fecha y, dentro del día, por momento de alta). */
export function sortTransactions(rows: Transaction[]): Transaction[] {
  return rows.sort((a, b) => (a.date === b.date ? b.createdAt - a.createdAt || (a.id < b.id ? 1 : -1) : a.date < b.date ? 1 : -1));
}

/** Lista movimientos, del más reciente al más antiguo. Pasa `rows` si ya los has cargado. */
export async function listTransactions(
  userId: string,
  filter: TransactionFilter = {},
  rows?: readonly Transaction[],
): Promise<Transaction[]> {
  const limit = Math.min(Math.max(filter.limit ?? 200, 1), 1000);
  const offset = Math.max(filter.offset ?? 0, 0);
  const all = rows ?? (await loadTransactions(userId));
  return sortTransactions(filterTransactions(all, filter)).slice(offset, offset + limit);
}

export async function countTransactions(
  userId: string,
  filter: TransactionFilter = {},
  rows?: readonly Transaction[],
): Promise<number> {
  const hasFilter = Boolean(filter.from || filter.to || filter.kind || filter.categoryId || filter.search?.trim());
  if (!hasFilter && !rows) return tables.transactions.count(userId);
  return filterTransactions(rows ?? (await loadTransactions(userId)), filter).length;
}
