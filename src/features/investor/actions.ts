"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { ActionResult } from "@/lib/result";
import { routes } from "@/lib/site";
import { parseOrThrow, runAction } from "@/server/api";
import { assertRateLimit } from "@/server/rate-limit";
import { requireInvestorAction } from "./access";
import { clearTargets, createAlert, deleteAlert, rearmAlert, saveModel721, saveTargets } from "./server";

const idSchema = z.string().min(1).max(64);

/** Comprueba el plan, ejecuta y refresca la pantalla. */
const investorAction = (fn: (userId: string) => Promise<unknown>): Promise<ActionResult<void>> =>
  runAction(async () => {
    const { user } = await requireInvestorAction();
    await assertRateLimit(`investor:${user.id}`, { limit: 60, windowMs: 60_000, shared: false });
    await fn(user.id);
    revalidatePath(routes.investor);
  });

export async function createAlertAction(input: unknown): Promise<ActionResult<void>> {
  return investorAction((userId) => createAlert(userId, input));
}

export async function deleteAlertAction(id: string): Promise<ActionResult<void>> {
  return investorAction((userId) => deleteAlert(userId, parseOrThrow(idSchema, id)));
}

export async function rearmAlertAction(id: string): Promise<ActionResult<void>> {
  return investorAction((userId) => rearmAlert(userId, parseOrThrow(idSchema, id)));
}

export async function saveTargetsAction(input: unknown): Promise<ActionResult<void>> {
  return investorAction((userId) => saveTargets(userId, input));
}

export async function clearTargetsAction(): Promise<ActionResult<void>> {
  return investorAction(clearTargets);
}

export async function saveModel721Action(input: unknown): Promise<ActionResult<void>> {
  return investorAction((userId) => saveModel721(userId, input));
}
