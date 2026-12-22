import "server-only";
import { z } from "zod";
import { listAccounts } from "@/features/accounts/service";
import { computeBalances } from "@/features/accounts/calc";
import { activateReferralOnFirstMovement } from "@/features/profile/server/activation";
import { mergeCategories, isDefaultCategoryId, type Category } from "@/lib/categories";
import { LAST_IMPORT_KEY, kv, tables, userKey, withUserLock, type KVOp } from "@/lib/db";
import type { ImportBatch, Transaction } from "@/lib/db/schema";
import { dateInTimeZone, todayISO } from "@/lib/dates";
import { ApiError, parseOrThrow } from "@/server/api";
import { tr } from "@/server/i18n";
import { getUserSettings } from "@/server/settings";
import { MAX_TRANSACTIONS_PER_USER, MOVEMENTS_LOCK_SCOPE, loadTransactions, transactionInputSchema } from "@/server/transactions";
import { MAX_IMPORT_ROWS } from "./limits";
import { categoryHistory, existingEntries, type ExistingEntry, type MerchantCategory } from "./match";
import { netUntil } from "./rows";

/**
 * Importación de movimientos desde un CSV. El archivo se lee en el navegador: aquí solo llegan los
 * movimientos confirmados, que se validan uno a uno y se guardan todos o ninguno.
 */

const rowSchema = transactionInputSchema
  .omit({ receiptId: true, accountId: true })
  .refine((row) => row.taxCents == null || row.taxCents <= row.amountCents, {
    error: () => tr("El IVA no puede ser mayor que el importe.", "VAT can't be more than the amount."),
    path: ["taxCents"],
  });

const importSchema = z.object({
  /** Lo genera el navegador: repetir el envío de la misma importación no la duplica. */
  id: z.uuid(),
  accountId: z.string().trim().min(1).max(64).nullable(),
  /** El saldo de hoy ya incluía estos movimientos: se ajusta el inicial para que no cambie. */
  keepBalance: z.boolean(),
  rows: z
    .array(rowSchema)
    .min(1, { error: () => tr("Elige al menos un movimiento.", "Choose at least one transaction.") })
    .max(MAX_IMPORT_ROWS, { error: () => tr(`Puedes importar hasta ${MAX_IMPORT_ROWS} movimientos de una vez.`, `You can import up to ${MAX_IMPORT_ROWS} transactions at a time.`) }),
});

export type ImportInput = z.input<typeof importSchema>;

const lastImportKey = (userId: string) => userKey(userId, LAST_IMPORT_KEY);
const rowId = (batchId: string, index: number) => `${batchId}-${index}`;

export function getLastImport(userId: string): Promise<ImportBatch | null> {
  return kv.get<ImportBatch>(lastImportKey(userId));
}

/** Lanza 400 si alguna fila usa una categoría que no existe o es del otro tipo. */
function assertCategories(rows: readonly Pick<Transaction, "categoryId" | "kind">[], categories: readonly Category[]): void {
  const kinds = new Map(categories.map((c) => [c.id, c.kind]));
  if (rows.some((row) => kinds.get(row.categoryId) !== row.kind)) {
    throw new ApiError(400, tr("Una de las categorías ya no existe. Recarga la página y vuelve a elegirla.", "One of the categories no longer exists. Reload the page and choose it again."));
  }
}

/**
 * Guarda los movimientos en una sola operación atómica, junto con lo necesario para deshacerla.
 * Órdenes: cerrojo (2), última importación, recuento, cuenta y categorías propias (solo si se usan)
 * y un MULTI con una orden por cada 50 filas.
 */
export async function importTransactionsForUser(userId: string, input: unknown): Promise<ImportBatch> {
  const data = parseOrThrow(importSchema, input);
  return withUserLock(
    userId,
    MOVEMENTS_LOCK_SCOPE,
    async () => {
      const [last, existing, account, custom] = await Promise.all([
        getLastImport(userId),
        tables.transactions.count(userId),
        data.accountId ? tables.accounts.get(userId, data.accountId) : null,
        data.rows.every((row) => isDefaultCategoryId(row.categoryId)) ? [] : tables.categories.all(userId),
      ]);
      // La respuesta anterior se perdió por el camino, pero ya estaba guardado.
      if (last?.id === data.id) return last;

      if (data.accountId && !account) {
        throw new ApiError(400, tr("Esa cuenta no existe. Elige otra.", "That account doesn't exist. Choose another one."));
      }
      if (account && data.rows.some((row) => row.currency !== account.currency)) {
        throw new ApiError(400, tr(`La cuenta «${account.name}» solo admite movimientos en ${account.currency}.`, `The “${account.name}” account only takes transactions in ${account.currency}.`));
      }
      assertCategories(data.rows, mergeCategories(custom));
      const room = MAX_TRANSACTIONS_PER_USER - existing;
      if (data.rows.length > room) {
        throw new ApiError(
          409,
          tr(
            `Puedes tener hasta ${MAX_TRANSACTIONS_PER_USER} movimientos y te caben ${Math.max(room, 0)} más.`,
            `You can have up to ${MAX_TRANSACTIONS_PER_USER} transactions and there's room for ${Math.max(room, 0)} more.`,
          ),
        );
      }

      const now = Date.now();
      const count = data.rows.length;
      // Dentro de un mismo día se ordena por alta: se respeta el orden del archivo, venga como venga.
      const newestFirst = data.rows[0].date >= data.rows[count - 1].date;
      const rows = data.rows.map(
        (row, i): Transaction => ({
          id: rowId(data.id, i),
          userId,
          kind: row.kind,
          amountCents: row.amountCents,
          currency: row.currency,
          date: row.date,
          categoryId: row.categoryId,
          merchant: row.merchant || null,
          note: row.note || null,
          paymentMethod: row.paymentMethod ?? null,
          taxCents: row.taxCents ?? null,
          receiptId: null,
          accountId: account?.id ?? null,
          createdAt: now - (newestFirst ? i : count - 1 - i),
          updatedAt: now,
        }),
      );
      const openingDeltaCents = account && data.keepBalance ? -netUntil(rows, todayISO()) || 0 : 0;
      const batch: ImportBatch = { id: data.id, count, accountId: account?.id ?? null, openingDeltaCents, createdAt: now };
      const ops: KVOp[] = [tables.transactions.putManyOp(userId, rows), { op: "set", key: lastImportKey(userId), value: batch }];
      if (account && openingDeltaCents) {
        ops.push(tables.accounts.putOp(userId, { ...account, openingCents: account.openingCents + openingDeltaCents, updatedAt: now }));
      }
      await kv.atomic(ops);
      if (existing === 0) await activateReferralOnFirstMovement(userId);
      return batch;
    },
    { ttlMs: 30_000 },
  );
}

/**
 * Borra todos los movimientos de la última importación, también los editados después, y devuelve a
 * la cuenta el saldo inicial que tenía. La importación se olvida al final: si algo falla a medias,
 * repetirlo termina el trabajo.
 */
export async function undoLastImportForUser(userId: string, id: unknown): Promise<{ deleted: number }> {
  const batchId = parseOrThrow(z.uuid(), id);
  return withUserLock(
    userId,
    MOVEMENTS_LOCK_SCOPE,
    async () => {
      const last = await getLastImport(userId);
      if (last?.id !== batchId) {
        throw new ApiError(404, tr("Esa importación ya no se puede deshacer: solo se guarda la última.", "That import can't be undone any more: only the latest one is kept."));
      }
      const deleted = await tables.transactions.deleteMany(userId, Array.from({ length: last.count }, (_, i) => rowId(last.id, i)));
      const account = last.accountId && last.openingDeltaCents ? await tables.accounts.get(userId, last.accountId) : null;
      await kv.atomic([
        ...(account ? [tables.accounts.putOp(userId, { ...account, openingCents: account.openingCents - last.openingDeltaCents, updatedAt: Date.now() })] : []),
        { op: "del", key: lastImportKey(userId) },
      ]);
      return { deleted };
    },
    { ttlMs: 30_000 },
  );
}

/** Cuenta de destino con lo necesario para enseñar cómo cambia su saldo. */
export interface ImportAccount {
  id: string;
  name: string;
  currency: string;
  isDefault: boolean;
  /** Saldo de hoy. */
  balanceCents: number;
  /** Día en que se creó: el saldo que se puso entonces ya incluía lo anterior. */
  createdOn: string;
}

export interface ImportPageData {
  baseCurrency: string;
  accounts: ImportAccount[];
  categories: Category[];
  existing: ExistingEntry[];
  history: MerchantCategory[];
  /** Movimientos que caben antes de llegar al tope. */
  room: number;
  lastImport: ImportBatch | null;
}

/** Todo lo que necesita la pantalla de importar: 6 órdenes a Redis, tenga lo que tenga el usuario. */
export async function loadImportPage(userId: string): Promise<ImportPageData> {
  const [settings, accounts, transactions, transfers, custom, lastImport] = await Promise.all([
    getUserSettings(userId),
    listAccounts(userId),
    loadTransactions(userId),
    tables.transfers.all(userId),
    tables.categories.all(userId),
    getLastImport(userId),
  ]);
  const balances = computeBalances(accounts, transactions, transfers, todayISO());
  return {
    baseCurrency: settings.baseCurrency,
    accounts: accounts.map(({ id, name, currency, isDefault, openingCents, createdAt }) => ({
      id,
      name,
      currency,
      isDefault,
      balanceCents: balances.get(id)?.balanceCents ?? openingCents,
      createdOn: dateInTimeZone(new Date(createdAt)),
    })),
    categories: mergeCategories(custom),
    existing: existingEntries(transactions, transfers),
    history: categoryHistory(transactions),
    room: Math.max(0, MAX_TRANSACTIONS_PER_USER - transactions.length),
    lastImport,
  };
}
