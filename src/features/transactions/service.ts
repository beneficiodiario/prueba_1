import "server-only";
import { z } from "zod";
import { assertAccountForUser } from "@/features/accounts/service";
import { notifyOwnMovement } from "@/features/notifications/shared";
import { deleteReceiptsForTransaction } from "@/features/receipts/server/service";
import { rulesWithoutCategory } from "@/features/rules/references";
import { assertTagsForUser, ownTagIds, ruleChangesFor } from "@/features/rules/server/labels";
import { kv, newId, tables, withUserLock, type KVOp } from "@/lib/db";
import type { Budget, CustomCategory, Transaction } from "@/lib/db/schema";
import {
  CATEGORY_ICON_KEYS,
  DEFAULT_CATEGORIES,
  FALLBACK_CATEGORY,
  categoryName,
  isDefaultCategoryId,
  type CategoryKind,
} from "@/lib/categories";
import { ApiError, parseOrThrow } from "@/server/api";
import { tr } from "@/server/i18n";
import { getUserSettings } from "@/server/settings";
import {
  createTransaction,
  deleteTransaction,
  getTransaction,
  transactionInputSchema,
  updateTransaction, MOVEMENTS_LOCK_SCOPE } from "@/server/transactions";
import { CHART_COLORS } from "@/components/charts/palette";
import { toTransactionDTO, type TransactionDTO } from "./types";

/**
 * Núcleo de las Server Actions de movimientos, sin sesión: cada función recibe
 * `userId` (que la acción obtiene de `requireUser()`), valida y comprueba la propiedad.
 *
 * Todo lo que lee categorías propias o presupuestos para validar y después escribe
 * (nombres únicos, un presupuesto por categoría, borrar una categoría y mover sus
 * movimientos, crear un movimiento en una categoría propia) se hace dentro del mismo
 * cerrojo por usuario, para que dos peticiones a la vez no dejen datos incoherentes.
 */

/** Ámbito del cerrojo por usuario de este módulo. */
export const MOVEMENTS_LOCK = MOVEMENTS_LOCK_SCOPE;

const idSchema = z.string().trim().min(1, { error: () => tr("Falta el identificador.", "The identifier is missing.") }).max(64);

/** Ejecuta `fn` con el cerrojo del módulo solo si hace falta (categorías propias o cuentas, que se pueden borrar). */
function lockedIf<T>(needed: boolean, userId: string, fn: () => Promise<T>): Promise<T> {
  return needed ? withUserLock(userId, MOVEMENTS_LOCK, fn) : fn();
}

// ───────────────────────── Categorías: validación ─────────────────────────

/** Lanza 400 si `categoryId` no es una categoría predefinida o propia del usuario del tipo indicado. */
export async function assertCategoryForUser(userId: string, categoryId: string, kind: CategoryKind): Promise<void> {
  const fail = (msg: string): never => {
    throw new ApiError(400, msg, { categoryId: msg });
  };
  const wrongKind = kind === "expense" ? tr("Elige una categoría de gasto.", "Choose an expense category.") : tr("Elige una categoría de ingreso.", "Choose an income category.");
  const preset = DEFAULT_CATEGORIES.find((c) => c.id === categoryId);
  if (preset) {
    if (preset.kind !== kind) fail(wrongKind);
    return;
  }
  const custom = await tables.categories.get(userId, categoryId);
  if (!custom) fail(tr("Esa categoría no existe. Elige otra.", "That category doesn't exist. Choose another one."));
  else if (custom.kind !== kind) fail(wrongKind);
}

async function assertReceiptForUser(userId: string, receiptId: string | null | undefined): Promise<void> {
  if (!receiptId) return;
  if (!(await tables.receipts.get(userId, receiptId))) {
    const msg = tr("No encontramos ese ticket.", "We couldn't find that receipt.");
    throw new ApiError(400, msg, { receiptId: msg });
  }
}

// ───────────────────────── Movimientos ─────────────────────────

function assertTaxWithinAmount(taxCents: number | null | undefined, amountCents: number): void {
  if (taxCents != null && taxCents > amountCents) {
    const msg = tr("El IVA no puede ser mayor que el importe.", "VAT can't be more than the amount.");
    throw new ApiError(400, msg, { taxCents: msg });
  }
}

/** Al crear, categoría y etiquetas son opcionales: si no vienen, las ponen las reglas de la persona. */
const createSchema = transactionInputSchema.extend({ categoryId: transactionInputSchema.shape.categoryId.optional() });

export async function createTransactionForUser(userId: string, input: unknown): Promise<TransactionDTO> {
  const data = parseOrThrow(createSchema, input);
  assertTaxWithinAmount(data.taxCents, data.amountCents);
  // Lo que ha venido escrito lo ha elegido la persona: las reglas solo rellenan lo que falta.
  const changes = await ruleChangesFor(userId, data, {
    category: data.categoryId !== undefined,
    merchant: Boolean(data.merchant),
    tags: data.tagIds !== undefined,
  });
  const { categoryId = changes.categoryId, tagIds = changes.tagIds } = data;
  if (!categoryId) {
    const msg = tr("Elige una categoría.", "Choose a category.");
    throw new ApiError(400, msg, { categoryId: msg });
  }
  // Una categoría propia, una cuenta o una etiqueta podrían estar borrándose a la vez: se valida y se crea bajo el cerrojo.
  const tx = await lockedIf(!isDefaultCategoryId(categoryId) || Boolean(data.accountId) || Boolean(tagIds?.length), userId, async () => {
    await assertCategoryForUser(userId, categoryId, data.kind);
    await assertAccountForUser(userId, data.accountId, data.currency);
    await assertReceiptForUser(userId, data.receiptId);
    await assertTagsForUser(userId, tagIds);
    return toTransactionDTO(await createTransaction(userId, { ...data, ...changes, categoryId, tagIds }));
  });
  notifyOwnMovement(userId, tx);
  return tx;
}

const updateSchema = z.object({ id: idSchema, data: transactionInputSchema.partial() });

export async function updateTransactionForUser(userId: string, id: unknown, input: unknown): Promise<TransactionDTO> {
  const parsed = parseOrThrow(updateSchema, { id, data: input });
  const data = parsed.data;
  // El esquema rellena currency="EUR" por defecto: solo se cambia si vino en la entrada.
  const patch = { ...data };
  if (typeof input !== "object" || input === null || !("currency" in input)) delete patch.currency;

  const apply = async (existing: Transaction) => {
    const kind = data.kind ?? existing.kind;
    const categoryId = data.categoryId ?? existing.categoryId;
    assertTaxWithinAmount(
      data.taxCents !== undefined ? data.taxCents : existing.taxCents,
      data.amountCents ?? existing.amountCents,
    );
    // Al cambiar de tipo, la categoría tiene que encajar con el nuevo tipo.
    if (data.kind !== undefined || data.categoryId !== undefined) await assertCategoryForUser(userId, categoryId, kind);
    if (data.receiptId) await assertReceiptForUser(userId, data.receiptId);
    if (data.accountId !== undefined || patch.currency !== undefined) {
      const accountId = data.accountId !== undefined ? data.accountId : existing.accountId;
      await assertAccountForUser(userId, accountId, patch.currency ?? existing.currency);
    }
    await assertTagsForUser(userId, data.tagIds);
    return toTransactionDTO(await updateTransaction(userId, parsed.id, patch));
  };

  const existing = await getTransaction(userId, parsed.id);
  if (!existing) throw new ApiError(404, tr("No encontramos ese movimiento.", "We couldn't find that transaction."));
  const touchesDeletable =
    Boolean(existing.accountId || data.accountId || existing.tagIds?.length || data.tagIds?.length) ||
    !isDefaultCategoryId(existing.categoryId) || (data.categoryId !== undefined && !isDefaultCategoryId(data.categoryId));
  if (!touchesDeletable) return apply(existing);
  // Con una categoría propia, una cuenta o etiquetas de por medio, se vuelve a leer bajo el cerrojo: si se
  // ha borrado entretanto, el movimiento ya está reasignado y no se debe deshacer eso.
  return withUserLock(userId, MOVEMENTS_LOCK, async () => {
    const fresh = await getTransaction(userId, parsed.id);
    if (!fresh) throw new ApiError(404, tr("No encontramos ese movimiento.", "We couldn't find that transaction."));
    return apply(fresh);
  });
}

/** Borra y devuelve una copia para poder deshacer. */
export async function deleteTransactionForUser(userId: string, id: unknown): Promise<TransactionDTO> {
  const txId = parseOrThrow(idSchema, id);
  const existing = await getTransaction(userId, txId);
  if (!existing) throw new ApiError(404, tr("No encontramos ese movimiento.", "We couldn't find that transaction."));
  await deleteTransaction(userId, txId);
  // El ticket fotografiado va con su gasto: al borrarlo se elimina también la foto guardada.
  await deleteReceiptsForTransaction(userId, txId);
  return toTransactionDTO(existing);
}

const restoreSchema = transactionInputSchema.extend({ id: idSchema, createdBy: z.string().trim().max(64).nullish() });

/**
 * Vuelve a crear un movimiento borrado ("Deshacer") con su mismo id. Es idempotente:
 * si ese id ya existe para este usuario (doble toque, reintento de red) devuelve la fila
 * guardada sin duplicarla. Si una categoría personalizada se borró entretanto, usa la
 * genérica de su tipo; un ticket que ya no es del usuario, una cuenta o una etiqueta borradas o
 * alguien que no participa en la cuenta se descartan.
 * Los ids viven dentro del hash del propio usuario: el de otra persona nunca se toca.
 */
export async function restoreTransactionForUser(userId: string, input: unknown): Promise<TransactionDTO> {
  const data = parseOrThrow(restoreSchema, input);
  assertTaxWithinAmount(data.taxCents, data.amountCents);
  let receiptId = data.receiptId ?? null;
  try {
    await assertReceiptForUser(userId, receiptId);
  } catch {
    receiptId = null;
  }
  return lockedIf(!isDefaultCategoryId(data.categoryId) || Boolean(data.accountId) || Boolean(data.tagIds?.length), userId, async () => {
    const account = data.accountId ? await tables.accounts.get(userId, data.accountId) : null;
    let categoryId = data.categoryId;
    try {
      await assertCategoryForUser(userId, categoryId, data.kind);
    } catch {
      categoryId = FALLBACK_CATEGORY[data.kind];
    }
    const values = {
      kind: data.kind,
      amountCents: data.amountCents,
      currency: data.currency,
      date: data.date,
      time: data.time ?? null,
      categoryId,
      merchant: data.merchant || null,
      note: data.note || null,
      paymentMethod: data.paymentMethod ?? null,
      taxCents: data.taxCents ?? null,
      receiptId,
      accountId: account?.currency === data.currency ? account.id : null,
      tagIds: await ownTagIds(userId, data.tagIds),
    };
    const createdBy = values.accountId && data.createdBy ? await authorIn(userId, values.accountId, data.createdBy) : null;
    try {
      return toTransactionDTO(await createTransaction(userId, values, { id: data.id, createdBy }));
    } catch (error) {
      // Ya restaurado: se devuelve tal cual. Cualquier otro 409 (p. ej. el tope) sigue siendo un error.
      if (error instanceof ApiError && error.status === 409) {
        const existing = await getTransaction(userId, data.id);
        if (existing) return toTransactionDTO(existing);
      }
      throw error;
    }
  });
}

/**
 * Quién apuntó un movimiento que vuelve a su cuenta, o null si ya no se sabe. Con porcentajes se conserva
 * también a quien ha salido: si pasara a ser del titular, el balance diría que lo pagó él. No hace falta
 * más comprobación: es la cuenta de quien restaura, que ya puede apuntar en ella lo que quiera.
 */
async function authorIn(userId: string, accountId: string, authorId: string): Promise<string | null> {
  const author = await tables.accountMembers.get(userId, authorId);
  if (author) return author.accountId === accountId ? author.id : null;
  return (await tables.accountSplits.get(userId, accountId)) ? authorId : null;
}

// ───────────────────────── Categorías personalizadas ─────────────────────────

export const MAX_CUSTOM_CATEGORIES = 100;

const hexColor = z
  .string()
  .trim()
  .regex(/^#[0-9a-fA-F]{6}$/, { error: () => tr("Elige un color.", "Choose a colour.") })
  .transform((v) => v.toLowerCase())
  .refine((v) => CHART_COLORS.some((c) => c.toLowerCase() === v), { error: () => tr("Elige uno de los colores disponibles.", "Choose one of the available colours.") });

const categoryFields = {
  name: z
    .string({ error: () => tr("Ponle un nombre.", "Give it a name.") })
    .trim()
    .min(1, { error: () => tr("Ponle un nombre.", "Give it a name.") })
    .max(40, { error: () => tr("Máximo 40 caracteres.", "40 characters maximum.") }),
  icon: z.enum(CATEGORY_ICON_KEYS, { error: () => tr("Elige un icono.", "Choose an icon.") }),
  color: hexColor,
};

export const categoryInputSchema = z.object({
  kind: z.enum(["expense", "income"], { error: () => tr("Elige si es de gasto o de ingreso.", "Choose whether it's for expenses or income.") }),
  ...categoryFields,
});

/** El tipo no se puede cambiar: los movimientos ya asignados dejarían de encajar. */
export const categoryUpdateSchema = z.object({
  id: idSchema,
  ...categoryFields,
});

/** Lanza 400 si ya hay una categoría (predefinida, en cualquier idioma, o propia) del mismo tipo con ese nombre. */
function assertUniqueCategoryName(
  custom: readonly CustomCategory[],
  kind: CategoryKind,
  name: string,
  exceptId?: string,
): void {
  const lower = name.toLocaleLowerCase("es");
  const clash =
    DEFAULT_CATEGORIES.some((c) => c.kind === kind && [c.name, categoryName(c, "en")].some((n) => n.toLocaleLowerCase("es") === lower)) ||
    custom.some((c) => c.kind === kind && c.id !== exceptId && c.name.toLocaleLowerCase("es") === lower);
  if (!clash) return;
  const msg = tr("Ya tienes una categoría con ese nombre.", "You already have a category with that name.");
  throw new ApiError(400, msg, { name: msg });
}

export async function createCategoryForUser(userId: string, input: unknown): Promise<CustomCategory> {
  const data = parseOrThrow(categoryInputSchema, input);
  return withUserLock(userId, MOVEMENTS_LOCK, async () => {
    const custom = await tables.categories.all(userId);
    if (custom.length >= MAX_CUSTOM_CATEGORIES) {
      throw new ApiError(400, tr(`Puedes tener hasta ${MAX_CUSTOM_CATEGORIES} categorías propias.`, `You can have up to ${MAX_CUSTOM_CATEGORIES} custom categories.`));
    }
    assertUniqueCategoryName(custom, data.kind, data.name);
    const row: CustomCategory = { id: newId(), userId, ...data, createdAt: Date.now() };
    await tables.categories.put(userId, row);
    return row;
  });
}

export async function updateCategoryForUser(userId: string, input: unknown): Promise<CustomCategory> {
  const data = parseOrThrow(categoryUpdateSchema, input);
  return withUserLock(userId, MOVEMENTS_LOCK, async () => {
    const custom = await tables.categories.all(userId);
    const existing = custom.find((c) => c.id === data.id);
    if (!existing) throw new ApiError(404, tr("No encontramos esa categoría.", "We couldn't find that category."));
    // Sin cambio de nombre no se comprueba: pudo crearse antes de que los nombres en inglés contaran.
    if (data.name !== existing.name) assertUniqueCategoryName(custom, existing.kind, data.name, existing.id);
    const row: CustomCategory = { ...existing, name: data.name, icon: data.icon, color: data.color };
    await tables.categories.put(userId, row);
    return row;
  });
}

/**
 * Escrituras por petición atómica al borrar una categoría. Un movimiento ocupa como mucho
 * ~1 KB, así que cada petición queda muy por debajo del límite de 1 MB de Upstash.
 */
const CATEGORY_DELETE_CHUNK = 500;

/**
 * Borra una categoría personalizada: pasa sus movimientos a la categoría genérica de su
 * tipo, la quita de las reglas que la ponían y elimina su presupuesto y la categoría, todo en
 * una operación atómica. Devuelve cuántos movimientos se reasignaron.
 *
 * Si la categoría tiene más de `CATEGORY_DELETE_CHUNK` movimientos, se escriben en varios
 * bloques atómicos y la categoría y su presupuesto se borran en el último: si algo falla a
 * medias, la categoría sigue existiendo y repetir el borrado termina el trabajo.
 */
export async function deleteCategoryForUser(userId: string, id: unknown): Promise<{ reassigned: number; fallbackId: string }> {
  const categoryId = parseOrThrow(idSchema, id);
  return withUserLock(
    userId,
    MOVEMENTS_LOCK,
    async () => {
      const [existing, transactions, budgets, rules] = await Promise.all([
        tables.categories.get(userId, categoryId),
        tables.transactions.all(userId),
        tables.budgets.all(userId),
        tables.rules.all(userId),
      ]);
      if (!existing) throw new ApiError(404, tr("No encontramos esa categoría.", "We couldn't find that category."));
      const fallbackId = FALLBACK_CATEGORY[existing.kind];
      const now = Date.now();
      const moves: KVOp[] = transactions
        .filter((tx) => tx.categoryId === existing.id)
        .map((tx) => tables.transactions.putOp(userId, { ...tx, categoryId: fallbackId, updatedAt: now }));
      const changedRules = rulesWithoutCategory(rules, existing.id, now);
      const finals: KVOp[] = [
        ...(changedRules.length > 0 ? [tables.rules.putManyOp(userId, changedRules)] : []),
        ...budgets.filter((b) => b.categoryId === existing.id).map((b) => tables.budgets.deleteOp(userId, b.id)),
        tables.categories.deleteOp(userId, existing.id),
      ];
      const ops = [...moves, ...finals];
      for (let i = 0; i < ops.length; i += CATEGORY_DELETE_CHUNK) {
        // El último bloque siempre incluye el borrado de la categoría y su presupuesto.
        const end = ops.length - i <= CATEGORY_DELETE_CHUNK + finals.length ? ops.length : i + CATEGORY_DELETE_CHUNK;
        await kv.atomic(ops.slice(i, end));
        if (end === ops.length) break;
      }
      return { reassigned: moves.length, fallbackId };
    },
    { ttlMs: 30_000 },
  );
}

// ───────────────────────── Presupuestos ─────────────────────────

export const budgetInputSchema = z.object({
  categoryId: z.string({ error: () => tr("Elige una categoría.", "Choose a category.") }).trim().min(1, { error: () => tr("Elige una categoría.", "Choose a category.") }).max(64),
  monthlyLimitCents: z
    .number({ error: () => tr("Introduce un límite.", "Enter a limit.") })
    .int({ error: () => tr("El límite no es válido.", "That limit isn't valid.") })
    .positive({ error: () => tr("El límite debe ser mayor que cero.", "The limit must be greater than zero.") })
    .max(1_000_000_000_00, { error: () => tr("El límite es demasiado grande.", "That limit is too large.") }),
});

/** Crea o actualiza el presupuesto mensual de una categoría de gasto (uno por categoría). */
export async function saveBudgetForUser(userId: string, input: unknown): Promise<Budget> {
  const data = parseOrThrow(budgetInputSchema, input);
  const { baseCurrency } = await getUserSettings(userId);
  return withUserLock(userId, MOVEMENTS_LOCK, async () => {
    const [budgets] = await Promise.all([
      tables.budgets.all(userId),
      assertCategoryForUser(userId, data.categoryId, "expense"),
    ]);
    const now = Date.now();
    const existing = budgets.find((b) => b.categoryId === data.categoryId);
    const row: Budget = existing
      ? { ...existing, monthlyLimitCents: data.monthlyLimitCents, currency: baseCurrency, updatedAt: now }
      : {
          id: newId(),
          userId,
          categoryId: data.categoryId,
          monthlyLimitCents: data.monthlyLimitCents,
          currency: baseCurrency,
          createdAt: now,
          updatedAt: now,
        };
    await tables.budgets.put(userId, row);
    return row;
  });
}

export async function deleteBudgetForUser(userId: string, id: unknown): Promise<void> {
  const budgetId = parseOrThrow(idSchema, id);
  if (!(await tables.budgets.delete(userId, budgetId))) throw new ApiError(404, tr("No encontramos ese presupuesto.", "We couldn't find that budget."));
}
