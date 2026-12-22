"use server";

import type { ActionResult } from "@/lib/result";
import { runAction } from "@/server/api";
import { assertRateLimit } from "@/server/rate-limit";
import { requireUser } from "@/server/session";
import { startPlanPurchase } from "./server";

/** Devuelve la dirección de la página de pago de Stripe. */
export async function startPlanPurchaseAction(input: unknown): Promise<ActionResult<{ url: string }>> {
  return runAction(async () => {
    const user = await requireUser();
    await assertRateLimit(`plans:buy:${user.id}`, { limit: 10, windowMs: 10 * 60_000 });
    return startPlanPurchase(user, input);
  });
}
