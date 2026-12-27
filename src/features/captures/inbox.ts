import "server-only";
import { z } from "zod";
import { listAccounts } from "@/features/accounts/service";
import { notifyOwnMovement } from "@/features/notifications/shared";
import { activateReferralOnFirstMovement } from "@/features/profile/server/activation";
import { createRuleEngine } from "@/features/rules/apply";
import { ownTagIds } from "@/features/rules/server/labels";
import { listRules } from "@/features/rules/server/rules";
import { listTags } from "@/features/rules/server/tags";
import { categoryHistory, categorySuggester, existingEntries, findRepeated, merchantKey } from "@/features/transactions/import/match";
import { assertCategories } from "@/features/transactions/import/service";
import { toTransactionDTO, type TransactionDTO } from "@/features/transactions/types";
import { FALLBACK_CATEGORY, isDefaultCategoryId, mergeCategories, type Category } from "@/lib/categories";
import { kv, tables, withUserLock } from "@/lib/db";
import type { CapturedPayment, CaptureStatus, MoneyAccount, Tag, Transaction } from "@/lib/db/schema";
import { ApiError, parseOrThrow } from "@/server/api";
import { tr } from "@/server/i18n";
import { getUserSettings } from "@/server/settings";
import { MAX_TRANSACTIONS_PER_USER, MOVEMENTS_LOCK_SCOPE, loadTransactions, transactionInputSchema } from "@/server/transactions";
import { toDeviceDTO } from "./devices";
import { capturedTxId, isCardCaptureTx } from "./ids";
import { MAX_PENDING_PAYMENTS } from "./limits";
import { expiredOps, looksLikeSame } from "./receive";
import { paymentMethodOf, type CaptureDeviceDTO, type PendingPayment } from "./types";

/** La bandeja: pagos por confirmar con lo que se propone para cada uno, y lo que la persona decide sobre ellos. */

// ───────────────────────── Leer ─────────────────────────

export interface CapturePageData {
  devices: CaptureDeviceDTO[];
  payments: PendingPayment[];
  baseCurrency: string;
  categories: Category[];
  accounts: MoneyAccount[];
  tags: Tag[];
}

/** Todo lo de /app/pagos-movil: 3 órdenes a Redis, y 6 más solo si hay algo por confirmar. */
export async function loadCapturePage(userId: string, now: number = Date.now()): Promise<CapturePageData> {
  const [settings, devices, rows] = await Promise.all([getUserSettings(userId), tables.captureDevices.all(userId), tables.capturedPayments.all(userId)]);
  const expired = expiredOps(userId, rows, now);
  if (expired.length > 0) await kv.atomic(expired);
  const page = {
    baseCurrency: settings.baseCurrency,
    devices: devices.sort((a, b) => a.createdAt - b.createdAt).map(toDeviceDTO),
  };
  const pending = rows.filter((row) => row.status === "pending").sort((a, b) => b.paidAt - a.paidAt);
  if (pending.length === 0) return { ...page, payments: [], categories: [], accounts: [], tags: [] };

  const [accounts, transactions, transfers, custom, rules, tags] = await Promise.all([
    listAccounts(userId),
    loadTransactions(userId),
    tables.transfers.all(userId),
    tables.categories.all(userId),
    listRules(userId),
    listTags(userId),
  ]);
  /** Salvo que uno llegara justo detrás del otro: puede ser el mismo aviso dos veces, y lo decide la persona. */
  const justConfirmed = (row: CapturedPayment) => rows.find((other) => other.status === "confirmed" && looksLikeSame(other, row))?.date;
  const names = new Map(devices.map((device) => [device.id, device.name]));
  const categories = mergeCategories(custom);
  // Lo que ya salió de esta bandeja no cuenta: dos billetes de metro iguales son dos pagos.
  const existing = existingEntries(transactions.filter((tx) => !isCardCaptureTx(tx.id)), transfers);
  const repeated = findRepeated(pending.map((row, index) => ({ ...row, index, kind: "expense", repeated: false })), existing, null);
  const label = createRuleEngine(rules);
  const suggest = categorySuggester(categoryHistory(transactions));

  const payments = pending.map((row, index): PendingPayment => {
    // La cuenta principal si está en la moneda del pago; si no, otra que lo esté.
    const accountId = accounts.find((account) => account.currency === row.currency)?.id ?? null;
    const { changes } = label({ kind: "expense", amountCents: row.amountCents, currency: row.currency, merchant: row.merchant, accountId, paymentMethod: paymentMethodOf(row) });
    const merchant = changes.merchant ?? row.merchant;
    const byHistory = suggest(merchantKey(merchant), "expense") ?? suggest(merchantKey(row.merchant), "expense");
    const suggestion = changes.categoryId ?? byHistory;
    // Una regla o un movimiento antiguo pueden nombrar una categoría que ya no está.
    const known = categories.some((c) => c.id === suggestion && c.kind === "expense");
    return {
      id: row.id,
      source: row.source,
      amountCents: row.amountCents,
      currency: row.currency,
      merchant,
      date: row.date,
      time: row.time,
      notices: row.notices,
      deviceName: names.get(row.deviceId) ?? null,
      categoryId: known && suggestion ? suggestion : FALLBACK_CATEGORY.expense,
      suggestedBy: !known ? null : changes.categoryId ? "rule" : "history",
      accountId,
      tagIds: changes.tagIds ?? [],
      repeatedOn: repeated.get(index) ?? justConfirmed(row) ?? null,
    };
  });
  return { ...page, payments, categories, accounts, tags };
}

/** Cuántos pagos hay por confirmar (una orden). */
export async function countPending(userId: string): Promise<number> {
  return (await tables.capturedPayments.all(userId)).filter((row) => row.status === "pending").length;
}

// ───────────────────────── Decidir ─────────────────────────

const idSchema = z.string().min(1).max(64);

const confirmSchema = z
  .array(
    z.object({
      id: idSchema,
      /** Los avisos que decía la pantalla. */
      notices: z.number().int().min(1),
      /** El movimiento tal como lo ha visto la persona, con sus correcciones. */
      data: transactionInputSchema.omit({ receiptId: true }).refine((row) => row.taxCents == null || row.taxCents <= row.amountCents, {
        error: () => tr("El IVA no puede ser mayor que el importe.", "VAT can't be more than the amount."),
        path: ["taxCents"],
      }),
    }),
  )
  .min(1)
  .max(MAX_PENDING_PAYMENTS)
  .refine((items) => new Set(items.map((item) => item.id)).size === items.length);

const alreadyDone = () => new ApiError(409, tr("Esos pagos ya estaban confirmados o descartados.", "Those payments had already been confirmed or discarded."));

/** Primero la bandeja y dentro los movimientos: el mismo orden que los recurrentes, para que nadie se espere mutuamente. */
const lockBoth = <T>(userId: string, fn: () => Promise<T>): Promise<T> =>
  withUserLock(userId, "herramientas", () => withUserLock(userId, MOVEMENTS_LOCK_SCOPE, fn, { ttlMs: 30_000 }), { ttlMs: 45_000 });

/**
 * Convierte pagos de la bandeja en movimientos, todos o ninguno y a la vez que dejan de estar pendientes.
 * Los que ya se resolvieron (en otra pestaña, por un doble toque) se saltan.
 */
export async function confirmPayments(userId: string, input: unknown): Promise<TransactionDTO[]> {
  const items = parseOrThrow(confirmSchema, input);
  const created = await lockBoth(userId, async () => {
    const [found, count, custom, accounts, tagIds] = await Promise.all([
      tables.capturedPayments.getMany(userId, items.map((item) => item.id)),
      tables.transactions.count(userId),
      items.every(({ data }) => isDefaultCategoryId(data.categoryId)) ? [] : tables.categories.all(userId),
      items.some(({ data }) => data.accountId) ? tables.accounts.all(userId) : [],
      ownTagIds(userId, items.flatMap(({ data }) => data.tagIds ?? [])),
    ]);
    const pending = new Map(found.filter((row) => row.status === "pending").map((row) => [row.id, row]));
    const todo = items.flatMap(({ id, notices, data }) => {
      const payment = pending.get(id);
      return payment ? [{ payment, notices, data }] : [];
    });
    if (todo.length === 0) throw alreadyDone();
    if (todo.some(({ payment, notices }) => payment.notices !== notices)) {
      throw new ApiError(409, tr("Acaba de llegar otro aviso igual a uno de estos pagos. Revísalo y confirma otra vez.", "Another notice just arrived that matches one of these payments. Check it and confirm again."));
    }

    assertCategories(todo.map(({ data }) => data), mergeCategories(custom));
    const currencies = new Map(accounts.map((account) => [account.id, account.currency]));
    if (todo.some(({ data }) => data.accountId && currencies.get(data.accountId) !== data.currency)) {
      const message = tr("La cuenta no existe o está en otra moneda. Elige otra.", "That account doesn't exist or is in another currency. Choose another one.");
      throw new ApiError(400, message, { accountId: message });
    }
    if (count + todo.length > MAX_TRANSACTIONS_PER_USER) {
      throw new ApiError(409, tr("Has llegado al máximo de movimientos. Borra los que ya no necesites para añadir más.", "You've reached the maximum number of transactions. Delete any you no longer need to add more."));
    }

    const now = Date.now();
    const ownTags = new Set(tagIds);
    const rows = todo.map(({ payment, data }, i): Transaction => {
      const tags = (data.tagIds ?? []).filter((id) => ownTags.has(id));
      return {
        id: capturedTxId(payment),
        userId,
        kind: data.kind,
        amountCents: data.amountCents,
        currency: data.currency,
        date: data.date,
        time: data.time ?? null,
        categoryId: data.categoryId,
        merchant: data.merchant || null,
        note: data.note || null,
        paymentMethod: data.paymentMethod ?? null,
        taxCents: data.taxCents ?? null,
        receiptId: null,
        accountId: data.accountId || null,
        ...(tags.length > 0 ? { tagIds: tags } : {}),
        // Dentro de un día se ordena por alta: se respeta el orden de la bandeja, del más nuevo al más antiguo.
        createdAt: now - i,
        updatedAt: now,
      };
    });
    await kv.atomic([
      tables.transactions.putManyOp(userId, rows),
      tables.capturedPayments.putManyOp(userId, todo.map(({ payment }) => ({ ...payment, status: "confirmed", updatedAt: now }))),
    ]);
    if (count === 0) await activateReferralOnFirstMovement(userId);
    return rows.map(toTransactionDTO);
  });
  // Varios de golpe no avisan uno a uno a quien comparte la cuenta, igual que al importar.
  if (created.length === 1) notifyOwnMovement(userId, created[0]);
  return created;
}

const idsSchema = z.array(idSchema).min(1).max(MAX_PENDING_PAYMENTS);

async function changeStatus(userId: string, input: unknown, from: CaptureStatus, to: CaptureStatus): Promise<number> {
  const ids = parseOrThrow(idsSchema, input);
  return withUserLock(userId, "herramientas", async () => {
    const now = Date.now();
    const rows = (await tables.capturedPayments.getMany(userId, [...new Set(ids)])).filter((row) => row.status === from);
    if (rows.length === 0) throw alreadyDone();
    await tables.capturedPayments.putMany(userId, rows.map((row) => ({ ...row, status: to, updatedAt: now })));
    return rows.length;
  });
}

/** Descarta pagos: no se apuntan y, si su aviso se repite, tampoco vuelven. */
export const discardPayments = (userId: string, ids: unknown): Promise<number> => changeStatus(userId, ids, "pending", "discarded");

/** Deshace un descarte. */
export const restorePayments = (userId: string, ids: unknown): Promise<number> => changeStatus(userId, ids, "discarded", "pending");
