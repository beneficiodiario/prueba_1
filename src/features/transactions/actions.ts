"use server";

import { revalidatePath } from "next/cache";
import type { Budget, CustomCategory, ImportBatch } from "@/lib/db/schema";
import type { ActionResult } from "@/lib/result";
import { routes } from "@/lib/site";
import { runAction } from "@/server/api";
import { assertRateLimit } from "@/server/rate-limit";
import { requireUser } from "@/server/session";
import { importTransactionsForUser, undoLastImportForUser, type ImportInput } from "./import/service";
import { BUDGETS_PATH, CATEGORIES_PATH, IMPORT_PATH } from "./paths";
import {
  createCategoryForUser,
  createTransactionForUser,
  deleteBudgetForUser,
  deleteCategoryForUser,
  deleteTransactionForUser,
  restoreTransactionForUser,
  saveBudgetForUser,
  updateCategoryForUser,
  updateTransactionForUser,
} from "./service";
import type { TransactionDTO } from "./types";

/** Server Actions de movimientos: envoltorios finos sobre `service.ts` con sesión y revalidación. */

function revalidateFeature() {
  revalidatePath(routes.app);
  revalidatePath(routes.transactions);
  revalidatePath(BUDGETS_PATH);
  revalidatePath(CATEGORIES_PATH);
  revalidatePath(IMPORT_PATH);
  revalidatePath(routes.accounts, "layout");
}

export async function createTransactionAction(input: unknown): Promise<ActionResult<TransactionDTO>> {
  return runAction(async () => {
    const user = await requireUser();
    const tx = await createTransactionForUser(user.id, input);
    revalidateFeature();
    return tx;
  });
}

export async function updateTransactionAction(id: string, input: unknown): Promise<ActionResult<TransactionDTO>> {
  return runAction(async () => {
    const user = await requireUser();
    const tx = await updateTransactionForUser(user.id, id, input);
    revalidateFeature();
    return tx;
  });
}

/** Devuelve el movimiento borrado para poder ofrecer "Deshacer". */
export async function deleteTransactionAction(id: string): Promise<ActionResult<TransactionDTO>> {
  return runAction(async () => {
    const user = await requireUser();
    const tx = await deleteTransactionForUser(user.id, id);
    revalidateFeature();
    return tx;
  });
}

export async function restoreTransactionAction(snapshot: TransactionDTO): Promise<ActionResult<TransactionDTO>> {
  return runAction(async () => {
    const user = await requireUser();
    const tx = await restoreTransactionForUser(user.id, snapshot);
    revalidateFeature();
    return tx;
  });
}

/** Guarda los movimientos confirmados de un CSV (el archivo se lee en el navegador y no llega aquí). */
export async function importTransactionsAction(input: ImportInput): Promise<ActionResult<ImportBatch>> {
  return runAction(async () => {
    const user = await requireUser();
    await assertRateLimit(`import:${user.id}`, { limit: 20, windowMs: 10 * 60_000 });
    const batch = await importTransactionsForUser(user.id, input);
    revalidateFeature();
    return batch;
  });
}

export async function undoLastImportAction(id: string): Promise<ActionResult<{ deleted: number }>> {
  return runAction(async () => {
    const user = await requireUser();
    const result = await undoLastImportForUser(user.id, id);
    revalidateFeature();
    return result;
  });
}

export async function createCategoryAction(input: unknown): Promise<ActionResult<CustomCategory>> {
  return runAction(async () => {
    const user = await requireUser();
    const category = await createCategoryForUser(user.id, input);
    revalidateFeature();
    return category;
  });
}

export async function updateCategoryAction(input: unknown): Promise<ActionResult<CustomCategory>> {
  return runAction(async () => {
    const user = await requireUser();
    const category = await updateCategoryForUser(user.id, input);
    revalidateFeature();
    return category;
  });
}

export async function deleteCategoryAction(id: string): Promise<ActionResult<{ reassigned: number; fallbackId: string }>> {
  return runAction(async () => {
    const user = await requireUser();
    const result = await deleteCategoryForUser(user.id, id);
    revalidateFeature();
    return result;
  });
}

export async function saveBudgetAction(input: unknown): Promise<ActionResult<Budget>> {
  return runAction(async () => {
    const user = await requireUser();
    const budget = await saveBudgetForUser(user.id, input);
    revalidateFeature();
    return budget;
  });
}

export async function deleteBudgetAction(id: string): Promise<ActionResult<void>> {
  return runAction(async () => {
    const user = await requireUser();
    await deleteBudgetForUser(user.id, id);
    revalidateFeature();
  });
}
