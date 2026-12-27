"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { DividendPayment } from "@/lib/db/schema";
import type { ActionResult } from "@/lib/result";
import { routes } from "@/lib/site";
import { parseOrThrow, runAction } from "@/server/api";
import { requireUser } from "@/server/session";
import { addPayment, deletePayment, updatePayment, type PaymentInput } from "./dividends/service";
import { addProduct, saveTrade, updateTerms, type ProductInput, type TermsInput, type TradeInput } from "./products-service";
import {
  addManualAsset,
  addOperation,
  deleteAsset,
  deleteOperation,
  updateManualPrice,
  updateOperation,
  type AddOperationInput,
  type ManualAssetInput,
  type UpdateOperationInput,
} from "./service";
import { INCOME_PATH, type OperationView } from "./types";

const idSchema = z.string().min(1).max(64);

function revalidate(assetId?: string) {
  revalidatePath(routes.app);
  revalidatePath(routes.investments);
  if (assetId) revalidatePath(`${routes.investments}/${assetId}`);
}

export async function addOperationAction(input: AddOperationInput): Promise<ActionResult<{ assetId: string; op: OperationView }>> {
  return runAction(async () => {
    const user = await requireUser();
    const result = await addOperation(user.id, input);
    revalidate(result.assetId);
    return result;
  });
}

export async function updateOperationAction(opId: string, input: UpdateOperationInput): Promise<ActionResult<OperationView>> {
  return runAction(async () => {
    const user = await requireUser();
    const id = parseOrThrow(idSchema, opId);
    const op = await updateOperation(user.id, id, input);
    revalidate();
    return op;
  });
}

export async function deleteOperationAction(opId: string): Promise<ActionResult<{ assetDeleted: boolean; assetId: string }>> {
  return runAction(async () => {
    const user = await requireUser();
    const id = parseOrThrow(idSchema, opId);
    const result = await deleteOperation(user.id, id);
    if (result.assetDeleted) revalidateIncome(result.assetId);
    else revalidate(result.assetId);
    return result;
  });
}

export async function deleteAssetAction(assetId: string): Promise<ActionResult<void>> {
  return runAction(async () => {
    const user = await requireUser();
    await deleteAsset(user.id, parseOrThrow(idSchema, assetId));
    revalidate();
  });
}

export async function addManualAssetAction(input: ManualAssetInput): Promise<ActionResult<{ assetId: string }>> {
  return runAction(async () => {
    const user = await requireUser();
    const result = await addManualAsset(user.id, input);
    revalidate(result.assetId);
    return result;
  });
}

/** `value`: lo que vale en total o el precio de una unidad. */
export async function updateManualPriceAction(assetId: string, value: { currentValueCents: number } | { unitPrice: number }): Promise<ActionResult<void>> {
  return runAction(async () => {
    const user = await requireUser();
    const id = parseOrThrow(idSchema, assetId);
    await updateManualPrice(user.id, id, value);
    revalidate(id);
  });
}

// ───────────────────────── Tipos con campos propios ─────────────────────────

export async function addProductAction(input: ProductInput): Promise<ActionResult<{ assetId: string }>> {
  return runAction(async () => {
    const user = await requireUser();
    const result = await addProduct(user.id, input);
    revalidate(result.assetId);
    return result;
  });
}

/** `opId`: la operación que se corrige, o null si es nueva. */
export async function saveTradeAction(assetId: string, opId: string | null, input: TradeInput): Promise<ActionResult<OperationView>> {
  return runAction(async () => {
    const user = await requireUser();
    const id = parseOrThrow(idSchema, assetId);
    const op = await saveTrade(user.id, id, parseOrThrow(idSchema.nullable(), opId), input);
    revalidate(id);
    return op;
  });
}

export async function updateTermsAction(assetId: string, input: TermsInput): Promise<ActionResult<void>> {
  return runAction(async () => {
    const user = await requireUser();
    const id = parseOrThrow(idSchema, assetId);
    await updateTerms(user.id, id, input);
    revalidate(id);
  });
}

// ───────────────────────── Dividendos e intereses ─────────────────────────

/** Un cobro también puede cambiar los movimientos y el saldo de una cuenta. */
function revalidateIncome(assetId: string) {
  revalidate(assetId);
  revalidatePath(INCOME_PATH);
  revalidatePath(routes.transactions);
  revalidatePath(routes.accounts, "layout");
}

export async function addPaymentAction(id: string, payment: PaymentInput): Promise<ActionResult<DividendPayment>> {
  return runAction(async () => {
    const user = await requireUser();
    const saved = await addPayment(user.id, { id, payment });
    revalidateIncome(saved.assetId);
    return saved;
  });
}

export async function updatePaymentAction(id: string, payment: PaymentInput): Promise<ActionResult<DividendPayment>> {
  return runAction(async () => {
    const user = await requireUser();
    const saved = await updatePayment(user.id, parseOrThrow(idSchema, id), payment);
    revalidateIncome(saved.assetId);
    return saved;
  });
}

export async function deletePaymentAction(id: string): Promise<ActionResult<void>> {
  return runAction(async () => {
    const user = await requireUser();
    const { assetId } = await deletePayment(user.id, parseOrThrow(idSchema, id));
    revalidateIncome(assetId);
  });
}
