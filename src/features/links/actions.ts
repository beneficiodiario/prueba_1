"use server";

import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/lib/result";
import { routes } from "@/lib/site";
import { assertRateLimit } from "@/server/rate-limit";
import { runAction } from "@/server/api";
import { requireUser } from "@/server/session";
import { removeSlotHolder, runDemoStep, simulatePayment, startPurchase, type DemoStep, type StartedPurchase } from "./server";

function revalidate() {
  revalidatePath(routes.app);
  revalidatePath(routes.links);
}

export async function startSlotPurchaseAction(input: unknown): Promise<ActionResult<StartedPurchase>> {
  return runAction(async () => {
    const user = await requireUser();
    await assertRateLimit(`links:buy:${user.id}`, { limit: 30, windowMs: 10 * 60_000 });
    return startPurchase(user, input);
  });
}

/** Vista previa: da por pagada una compra propia sin cobrar nada. */
export async function simulatePaymentAction(purchaseId: string): Promise<ActionResult<void>> {
  return runAction(async () => {
    const user = await requireUser();
    await simulatePayment(user, purchaseId);
    revalidate();
  });
}

/** Vista previa: otro usuario puja, pasa el mes o se empieza de cero. */
export async function runDemoStepAction(step: DemoStep): Promise<ActionResult<{ message: string }>> {
  return runAction(async () => {
    const user = await requireUser();
    const result = await runDemoStep(user, step);
    revalidate();
    return result;
  });
}

export async function removeSlotAction(): Promise<ActionResult<void>> {
  return runAction(async () => {
    const user = await requireUser();
    await removeSlotHolder(user);
    revalidate();
  });
}
