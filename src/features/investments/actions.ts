"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { ActionResult } from "@/lib/result";
import { routes } from "@/lib/site";
import { parseOrThrow, runAction } from "@/server/api";
import { requireUser } from "@/server/session";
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
import type { OperationView } from "./types";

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
    revalidate(result.assetDeleted ? undefined : result.assetId);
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

export async function updateManualPriceAction(assetId: string, currentValueCents: number): Promise<ActionResult<void>> {
  return runAction(async () => {
    const user = await requireUser();
    const id = parseOrThrow(idSchema, assetId);
    await updateManualPrice(user.id, id, { currentValueCents });
    revalidate(id);
  });
}
