import "server-only";
import { randomUUID } from "node:crypto";
import { assertAccountForUser } from "@/features/accounts/service";
import { notifyOwnMovement } from "@/features/notifications/shared";
import { receiptPhotoLimit } from "@/features/plans/limits";
import { ownTagIds, ruleTagIds } from "@/features/rules/server/labels";
import { getUserCategories } from "@/features/transactions/queries";
import { DEFAULT_CATEGORIES, isDefaultCategoryId } from "@/lib/categories";
import { tables, withUserLock } from "@/lib/db";
import type { OcrEngine, ParsedReceipt, Receipt, ReceiptStatus } from "@/lib/db/schema/receipts";
import { ApiError, parseOrThrow } from "@/server/api";
import { tr } from "@/server/i18n";
import {
  deleteFile,
  readStoredFile,
  saveFile,
  storageKey,
  StorageQuotaError,
  type StorageQuota,
  type StorageQuotaReason,
} from "@/server/storage";
import { MOVEMENTS_LOCK_SCOPE, createTransaction, deleteTransaction, updateTransaction } from "@/server/transactions";
import { saveReceiptFieldsSchema, type SaveReceiptFields } from "../schemas";
import { normalizeReceiptImage } from "./image";

/**
 * Datos de tickets sobre Redis. Las filas viven en `tables.receipts` (un hash por usuario)
 * y las fotos en el almacén de ficheros (`@/server/storage`). Todas las funciones reciben
 * el `userId` de la sesión: las claves salen de él, así que nadie puede ver ni borrar
 * tickets de otra persona (un id ajeno simplemente no existe en su hash → 404).
 */

export interface SavedReceipt {
  /** null si el gasto se ha guardado sin foto. */
  receiptId: string | null;
  transactionId: string;
  /** Por qué no se ha guardado la foto, si no cabía. */
  photoSkipped?: string;
}

/**
 * Cupos por persona para las fotos de tickets, lo primero que se alcance: número de fotos y
 * espacio que ocupan guardadas (en base64, ~4/3 del JPEG). Cada foto ocupa unos 100–300 KB
 * (máx. 400 KB) en una base de datos de 250 MB compartida por todos; además hay un tope
 * global para toda la instalación (ver `@/server/storage`). Al llegar al tope el gasto se guarda igual,
 * sin la foto: un ticket nunca impide apuntar lo que se ha gastado.
 */
export const MAX_RECEIPT_PHOTOS_PER_USER = 120;
export const MAX_RECEIPT_PHOTO_BYTES_PER_USER = 20 * 1024 * 1024;
/** Texto del OCR que se conserva como referencia (la fila debe ser pequeña: se lee entera). */
export const MAX_STORED_OCR_CHARS = 4000;

const RECEIPT_QUOTA: StorageQuota = { maxFiles: MAX_RECEIPT_PHOTOS_PER_USER, maxBytes: MAX_RECEIPT_PHOTO_BYTES_PER_USER };
const quotaMessages = (): Record<StorageQuotaReason, string> => ({
  files: tr(
    `Ya guardas ${MAX_RECEIPT_PHOTOS_PER_USER} fotos de tickets. Borra alguna antigua desde «Tickets recientes» para guardar más.`,
    `You already have ${MAX_RECEIPT_PHOTOS_PER_USER} receipt photos. Delete an old one from “Recent receipts” to save more.`,
  ),
  bytes: tr(
    `Tus fotos de tickets ya ocupan ${MAX_RECEIPT_PHOTO_BYTES_PER_USER / (1024 * 1024)} MB. Borra alguna antigua desde «Tickets recientes» para guardar más.`,
    `Your receipt photos already take up ${MAX_RECEIPT_PHOTO_BYTES_PER_USER / (1024 * 1024)} MB. Delete an old one from “Recent receipts” to save more.`,
  ),
  global: tr(
    "Ahora mismo no queda espacio para más fotos de tickets.",
    "There’s no space left for more receipt photos right now.",
  ),
});
const duplicateInProgress = () =>
  tr(
    "Este gasto ya se está guardando. Espera un momento y revisa tus movimientos.",
    "This expense is already being saved. Wait a moment and check your transactions.",
  );
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

/** Si el ticket `receiptId` ya existe (doble envío o reintento tras un corte), devuelve lo ya guardado. */
function previousSave(row: Receipt | null): SavedReceipt | null {
  if (!row) return null;
  // La otra petición aún no ha terminado (o se cortó a mitad): no se crea un segundo gasto.
  if (!row.transactionId) throw new ApiError(409, duplicateInProgress());
  return { receiptId: row.id, transactionId: row.transactionId };
}

/** La categoría tiene que ser de gasto y predefinida o del propio usuario (0 órdenes si es predefinida). */
async function assertExpenseCategory(userId: string, categoryId: string): Promise<void> {
  const fail = (msg: string): never => {
    throw new ApiError(400, msg, { categoryId: msg });
  };
  const preset = DEFAULT_CATEGORIES.find((c) => c.id === categoryId);
  const category = preset ?? (await getUserCategories(userId)).find((c) => c.id === categoryId);
  if (!category) fail(tr("Esa categoría no existe. Elige otra.", "That category doesn’t exist. Choose another one."));
  else if (category.kind !== "expense") fail(tr("Elige una categoría de gasto.", "Choose an expense category."));
}

/** Guarda la foto si cabe en el plan y en los cupos. Devuelve por qué no cabía, o null si se ha guardado. */
async function saveReceiptPhoto(userId: string, receiptId: string, key: string, data: Buffer): Promise<string | null> {
  const overPlan = await receiptPhotoLimit(userId, receiptId);
  if (overPlan) return overPlan;
  try {
    await saveFile(key, data, { quota: RECEIPT_QUOTA });
    return null;
  } catch (error) {
    if (error instanceof StorageQuotaError) return quotaMessages()[error.reason];
    throw error;
  }
}

/**
 * Guarda la foto (re-codificada y sin metadatos), crea el registro del ticket y el gasto
 * asociado. Orden: fila del ticket (reserva el id) → foto (comprueba y reserva el cupo bajo
 * el cerrojo "fotos") → gasto → fila confirmada. Así nunca queda una foto sin fila; si algo
 * falla a mitad, se deshace lo hecho en orden inverso. Si la foto no cabe, el gasto se guarda
 * sin ticket y con el id que iba a tener el ticket: así, repetir el envío no lo apunta dos veces.
 * La re-codificación, lo pesado, va antes y fuera de cualquier cerrojo.
 */
export async function saveScannedReceipt(userId: string, image: Uint8Array, rawFields: SaveReceiptFields): Promise<SavedReceipt> {
  const fields = parseOrThrow(saveReceiptFieldsSchema, rawFields);
  if (fields.taxCents != null && fields.taxCents >= fields.amountCents) {
    throw new ApiError(400, tr("Revisa los datos introducidos.", "Check the details you entered."), { taxCents: tr("El IVA debe ser menor que el total.", "VAT must be less than the total.") });
  }
  const receiptId = fields.clientId ?? randomUUID();
  if (fields.clientId) {
    const [receipt, withoutPhoto] = await Promise.all([tables.receipts.get(userId, receiptId), tables.transactions.get(userId, receiptId)]);
    const previous = previousSave(receipt) ?? (withoutPhoto ? { receiptId: null, transactionId: receiptId } : null);
    if (previous) return previous;
  }
  await assertExpenseCategory(userId, fields.categoryId);
  await assertAccountForUser(userId, fields.accountId, fields.currency);
  const normalized = await normalizeReceiptImage(image);

  const key = storageKey(userId, receiptId, "jpg");
  const row: Receipt = {
    id: receiptId,
    userId,
    storageKey: key,
    mime: "image/jpeg",
    sizeBytes: normalized.sizeBytes,
    width: normalized.width,
    height: normalized.height,
    engine: fields.engine,
    ocrText: fields.ocrText ? fields.ocrText.slice(0, MAX_STORED_OCR_CHARS) : null,
    parsed: fields.parsed ?? null,
    status: "pending",
    transactionId: null,
    createdAt: Date.now(),
  };

  // Primero la fila: si otra petición con el mismo clientId se adelantó, HSETNX lo detecta
  // aquí, antes de tocar su foto.
  if (!(await tables.receipts.insertIfAbsent(userId, row))) {
    const previous = previousSave(await tables.receipts.get(userId, receiptId));
    if (previous) return previous;
    throw new ApiError(409, duplicateInProgress());
  }
  let fileSaved = false;
  let transactionId: string | null = null;
  try {
    const photoSkipped = await saveReceiptPhoto(userId, receiptId, key, normalized.data);
    fileSaved = photoSkipped === null;
    // La categoría y el comercio ya salen con las reglas puestas en la revisión; aquí van las etiquetas.
    const wantedTags = await ruleTagIds(userId, { ...fields, kind: "expense" }, fields.parsed?.merchant);
    const createExpense = async () =>
      createTransaction(userId, {
        kind: "expense",
        amountCents: fields.amountCents,
        currency: fields.currency,
        date: fields.date,
        time: fields.time ?? null,
        categoryId: fields.categoryId,
        accountId: fields.accountId ?? null,
        merchant: fields.merchant ?? null,
        note: fields.note ?? null,
        paymentMethod: fields.paymentMethod ?? null,
        taxCents: fields.taxCents ?? null,
        receiptId: fileSaved ? receiptId : null,
        tagIds: await ownTagIds(userId, wantedTags),
      }, fileSaved ? {} : { id: receiptId });
    // Con una categoría propia, una cuenta o etiquetas, el gasto se crea bajo el mismo cerrojo que usa su borrado
    // y se vuelve a comprobar que siguen existiendo: así nunca queda apuntando a algo eliminado.
    const tx = isDefaultCategoryId(fields.categoryId) && !fields.accountId && !wantedTags
      ? await createExpense()
      : await withUserLock(userId, MOVEMENTS_LOCK_SCOPE, async () => {
          await assertExpenseCategory(userId, fields.categoryId);
          await assertAccountForUser(userId, fields.accountId, fields.currency);
          return createExpense();
        });
    transactionId = tx.id;
    if (photoSkipped !== null) {
      await tables.receipts.delete(userId, receiptId);
      notifyOwnMovement(userId, tx);
      return { receiptId: null, transactionId: tx.id, photoSkipped };
    }
    // Solo si la fila sigue ahí: si la persona borró el ticket pendiente mientras tanto, no se
    // resucita (sin foto) y se deshace el gasto.
    if (!(await tables.receipts.replaceIfExists(userId, { ...row, transactionId: tx.id, status: "confirmed" }))) {
      throw new ApiError(409, tr(
        "Has borrado este ticket mientras se guardaba. Vuelve a escanearlo si lo necesitas.",
        "You deleted this receipt while it was being saved. Scan it again if you need it.",
      ));
    }
    notifyOwnMovement(userId, tx);
    return { receiptId, transactionId: tx.id };
  } catch (error) {
    // Compensación en orden inverso; los fallos de limpieza no ocultan el error original.
    if (transactionId) await deleteTransaction(userId, transactionId).catch(() => undefined);
    // La fila solo se borra si la foto se borró (o nunca llegó a guardarse): si no, quedaría una
    // foto sin fila ocupando cupo y sin forma de borrarla. Con la fila, el ticket sigue en
    // «Tickets recientes» como pendiente y la persona puede eliminarlo.
    const photoGone = fileSaved ? await deleteFile(key).then(() => true, () => false) : true;
    if (photoGone) await tables.receipts.delete(userId, receiptId).catch(() => undefined);
    throw error;
  }
}

export interface ReceiptListItem {
  id: string;
  status: ReceiptStatus;
  engine: OcrEngine;
  /** Epoch ms. */
  createdAt: number;
  transactionId: string | null;
  merchant: string | null;
  date: string | null;
  amountCents: number | null;
  currency: string | null;
  categoryId: string | null;
}

/**
 * Tickets recientes del usuario con los datos del gasto asociado (si sigue existiendo).
 * Dos órdenes: todos los tickets (HVALS) y solo los gastos de los que se muestran (HMGET).
 */
export async function listRecentReceipts(userId: string, limit = 20): Promise<ReceiptListItem[]> {
  const take = Math.min(Math.max(Math.trunc(limit) || 1, 1), 100);
  const receipts = (await tables.receipts.all(userId))
    .sort((a, b) => b.createdAt - a.createdAt || (a.id < b.id ? 1 : -1))
    .slice(0, take);
  const txIds = [...new Set(receipts.map((r) => r.transactionId).filter((id): id is string => Boolean(id)))];
  const txById = new Map((await tables.transactions.getMany(userId, txIds)).map((tx) => [tx.id, tx]));

  return receipts.map((receipt) => {
    const parsed: ParsedReceipt | null = receipt.parsed ?? null;
    const tx = receipt.transactionId ? txById.get(receipt.transactionId) : undefined;
    return {
      id: receipt.id,
      status: receipt.status,
      engine: receipt.engine,
      createdAt: receipt.createdAt,
      transactionId: tx?.id ?? null,
      merchant: tx?.merchant ?? parsed?.merchant ?? null,
      date: tx?.date ?? parsed?.date ?? null,
      amountCents: tx?.amountCents ?? parsed?.totalCents ?? null,
      currency: tx?.currency ?? parsed?.currency ?? null,
      categoryId: tx?.categoryId ?? parsed?.categoryId ?? null,
    };
  });
}

function isValidId(id: unknown): id is string {
  return typeof id === "string" && ID_RE.test(id);
}

/**
 * Foto del ticket si pertenece al usuario; null en cualquier otro caso (→ 404).
 * Una sola orden: la clave sale del usuario de la sesión, así que no hace falta leer la fila.
 */
export async function getReceiptImage(userId: string, receiptId: string): Promise<Buffer | null> {
  if (!isValidId(receiptId)) return null;
  return readStoredFile(storageKey(userId, receiptId, "jpg"));
}

/**
 * Borra la foto y el ticket; el gasto se conserva pero deja de apuntar al ticket.
 * Orden: desvincular el gasto → borrar la foto → borrar la fila. Si se corta a mitad,
 * repetir el borrado lo completa (cada paso es idempotente) y nunca queda una foto sin fila.
 */
export async function deleteReceipt(userId: string, receiptId: string): Promise<void> {
  const row = isValidId(receiptId) ? await tables.receipts.get(userId, receiptId) : null;
  if (!row) throw new ApiError(404, tr("No encontramos ese ticket.", "We couldn’t find that receipt."));
  if (row.transactionId) {
    try {
      await updateTransaction(userId, row.transactionId, { receiptId: null });
    } catch (error) {
      // El gasto ya no existe: no hay nada que desvincular.
      if (!(error instanceof ApiError && error.status === 404)) throw error;
    }
  }
  await deleteFile(row.storageKey);
  await tables.receipts.delete(userId, receiptId);
}

/**
 * Borra los tickets (fila + foto) asociados a un movimiento del usuario. Se llama al borrar
 * ese movimiento para no dejar fotos huérfanas. Devuelve cuántos tickets borró; no falla si
 * no hay ninguno. Coste: una lectura de los tickets y, si hay alguno, un borrado de filas en
 * bloque más uno por foto (un movimiento tiene normalmente un único ticket).
 * Las fotos se borran antes que las filas, y una fila solo se borra si su foto se borró:
 * un fallo a mitad nunca deja una foto sin fila ocupando cupo (el ticket sigue en el
 * historial y la persona puede borrarlo después).
 */
export async function deleteReceiptsForTransaction(userId: string, transactionId: string): Promise<number> {
  if (typeof transactionId !== "string" || transactionId.length === 0 || transactionId.length > 64) return 0;
  const rows = (await tables.receipts.all(userId)).filter((r) => r.transactionId === transactionId);
  if (rows.length === 0) return 0;
  // Una tras otra: cada borrado toma el cerrojo "fotos" del usuario (en paralelo solo esperarían).
  const removable: string[] = [];
  for (const row of rows) {
    try {
      await deleteFile(row.storageKey);
      removable.push(row.id);
    } catch {
      // Esa fila se queda (con su foto) y se puede borrar después desde el historial.
    }
  }
  return tables.receipts.deleteMany(userId, removable);
}
