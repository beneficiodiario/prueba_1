import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import { listAccounts } from "@/features/accounts/service";
import { computeBalances } from "@/features/accounts/calc";
import { assertCsvAllowed } from "@/features/plans/limits";
import { activateReferralOnFirstMovement } from "@/features/profile/server/activation";
import { ownTagIds } from "@/features/rules/server/labels";
import { listRules } from "@/features/rules/server/rules";
import { listTags } from "@/features/rules/server/tags";
import { toTagOption, type TagOption } from "@/features/rules/types";
import { mergeCategories, isDefaultCategoryId, type Category } from "@/lib/categories";
import { LAST_IMPORT_KEY, kv, tables, userKey, withUserLock, type KVOp } from "@/lib/db";
import type { ImportBatch, Transaction, TransactionRule } from "@/lib/db/schema";
import { dateInTimeZone, isISODate, todayISO } from "@/lib/dates";
import { ApiError, parseOrThrow } from "@/server/api";
import { tr } from "@/server/i18n";
import { getUserSettings } from "@/server/settings";
import { MAX_TRANSACTIONS_PER_USER, MOVEMENTS_LOCK_SCOPE, loadTransactions, transactionInputSchema } from "@/server/transactions";
import { MAX_IMPORT_ROWS } from "./limits";
import { categoryHistory, existingEntries, type ExistingEntry, type MerchantCategory } from "./match";
import { balanceEffect } from "./rows";

/**
 * Importación de movimientos desde un archivo del banco. El archivo se lee en el navegador: aquí solo llegan los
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
  /** El saldo de la cuenta ya incluía los movimientos hasta este día: esos no lo cambian. */
  includedUntil: z.string().refine(isISODate, { error: () => tr("Fecha no válida.", "That date isn't valid.") }).nullable(),
  /** La última importación cuando se abrió la pantalla: si ya hay otra, lo que se revisó está anticuado. */
  previousId: z.uuid().nullable(),
  rows: z
    .array(rowSchema)
    .min(1, { error: () => tr("Elige al menos un movimiento.", "Choose at least one transaction.") })
    .max(MAX_IMPORT_ROWS, { error: () => tr(`Puedes importar hasta ${MAX_IMPORT_ROWS} movimientos de una vez.`, `You can import up to ${MAX_IMPORT_ROWS} transactions at a time.`) }),
});

export type ImportInput = z.input<typeof importSchema>;

const lastImportKey = (userId: string) => userKey(userId, LAST_IMPORT_KEY);
const rowId = (batchId: string, index: number) => `${batchId}-${index}`;

const readLastImport = (userId: string) => kv.get<ImportBatch>(lastImportKey(userId));

/** La última importación, si aún se puede deshacer. */
export async function getLastImport(userId: string): Promise<ImportBatch | null> {
  const last = await readLastImport(userId);
  return last?.undone ? null : last;
}

const digestOf = ({ accountId, includedUntil, rows }: z.output<typeof importSchema>) =>
  createHash("sha256").update(JSON.stringify([accountId, includedUntil, rows])).digest("base64url");

/**
 * Si es un reintento de la última importación, la devuelve. Lanza 409 si lo enviado ya no vale: se
 * guardó con otros datos o, desde que se abrió la pantalla, se ha importado o deshecho otra cosa.
 */
function alreadyImported(last: ImportBatch | null, data: z.output<typeof importSchema>, digest: string): ImportBatch | null {
  if (last?.id === data.id && !last.undone) {
    if (last.digest === digest) return last;
    throw new ApiError(
      409,
      tr(
        "Esta importación ya se guardó en el primer intento, sin los cambios que has hecho después. Recarga la página para verla o deshacerla.",
        "This import was already saved on the first try, without the changes you've made since. Reload the page to see it or undo it.",
      ),
    );
  }
  if ((last?.id ?? null) !== data.previousId) {
    throw new ApiError(
      409,
      tr(
        "Has importado o deshecho otro archivo desde que abriste esta página. Recárgala y vuelve a elegir el archivo: lo que ya esté guardado saldrá como repetido.",
        "You've imported or undone another file since you opened this page. Reload it and choose the file again: anything already saved will show as repeated.",
      ),
    );
  }
  return null;
}

/** Lanza 400 si alguna fila usa una categoría que no existe o es del otro tipo. */
export function assertCategories(rows: readonly Pick<Transaction, "categoryId" | "kind">[], categories: readonly Category[]): void {
  const kinds = new Map(categories.map((c) => [c.id, c.kind]));
  if (rows.some((row) => kinds.get(row.categoryId) !== row.kind)) {
    throw new ApiError(400, tr("Una de las categorías ya no existe. Recarga la página y vuelve a elegirla.", "One of the categories no longer exists. Reload the page and choose it again."));
  }
}

/**
 * Guarda los movimientos en una sola operación atómica, junto con lo necesario para deshacerla.
 * Órdenes: cerrojo (2), última importación, recuento, cuenta, categorías y etiquetas propias (solo
 * si se usan) y un MULTI con una orden por cada 50 filas.
 */
export async function importTransactionsForUser(userId: string, input: unknown): Promise<ImportBatch> {
  const data = parseOrThrow(importSchema, input);
  await assertCsvAllowed(userId);
  const digest = digestOf(data);
  return withUserLock(
    userId,
    MOVEMENTS_LOCK_SCOPE,
    async () => {
      const [last, existing, account, custom, tagIds] = await Promise.all([
        readLastImport(userId),
        tables.transactions.count(userId),
        data.accountId ? tables.accounts.get(userId, data.accountId) : null,
        data.rows.every((row) => isDefaultCategoryId(row.categoryId)) ? [] : tables.categories.all(userId),
        ownTagIds(userId, data.rows.flatMap((row) => row.tagIds ?? [])),
      ]);
      const saved = alreadyImported(last, data, digest);
      if (saved) return saved;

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
      const ownTags = new Set(tagIds);
      // Dentro de un mismo día se ordena por alta: se respeta el orden del archivo, venga como venga.
      const newestFirst = data.rows[0].date >= data.rows[count - 1].date;
      const rows = data.rows.map(
        ({ tagIds: rowTags = [], ...row }, i): Transaction => ({
          id: rowId(data.id, i),
          userId,
          kind: row.kind,
          amountCents: row.amountCents,
          currency: row.currency,
          date: row.date,
          time: row.time ?? null,
          categoryId: row.categoryId,
          merchant: row.merchant || null,
          note: row.note || null,
          paymentMethod: row.paymentMethod ?? null,
          taxCents: row.taxCents ?? null,
          receiptId: null,
          accountId: account?.id ?? null,
          // Una etiqueta borrada mientras se revisaba no impide importar: solo se queda fuera.
          ...(rowTags.some((id) => ownTags.has(id)) ? { tagIds: rowTags.filter((id) => ownTags.has(id)) } : {}),
          createdAt: now - (newestFirst ? i : count - 1 - i),
          updatedAt: now,
        }),
      );
      const openingDeltaCents = account ? balanceEffect(rows, data.includedUntil, todayISO()).openingDeltaCents : 0;
      const batch: ImportBatch = { id: data.id, count, accountId: account?.id ?? null, openingDeltaCents, digest, createdAt: now };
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
 * la cuenta el saldo inicial que tenía. Se marca como deshecha al final: si algo falla a medias,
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
        { op: "set", key: lastImportKey(userId), value: { ...last, undone: true } satisfies ImportBatch },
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
  /** Las reglas activas: se aplican al revisar, y se guarda lo que se ve. */
  rules: TransactionRule[];
  tags: TagOption[];
  /** Movimientos que caben antes de llegar al tope. */
  room: number;
  /** La última importación, si se puede deshacer. */
  lastImport: ImportBatch | null;
  /** Id de la última importación, deshecha o no (ver `previousId`). */
  previousId: string | null;
}

/** Todo lo que necesita la pantalla de importar: 8 órdenes a Redis, tenga lo que tenga el usuario. */
export async function loadImportPage(userId: string): Promise<ImportPageData> {
  const [settings, accounts, transactions, transfers, custom, last, rules, tags] = await Promise.all([
    getUserSettings(userId),
    listAccounts(userId),
    loadTransactions(userId),
    tables.transfers.all(userId),
    tables.categories.all(userId),
    readLastImport(userId),
    listRules(userId),
    listTags(userId),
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
    rules: rules.filter((rule) => rule.enabled),
    tags: tags.map(toTagOption),
    room: Math.max(0, MAX_TRANSACTIONS_PER_USER - transactions.length),
    lastImport: last?.undone ? null : last,
    previousId: last?.id ?? null,
  };
}
