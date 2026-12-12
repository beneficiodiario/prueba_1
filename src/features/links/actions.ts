"use server";

import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/lib/result";
import { routes } from "@/lib/site";
import { assertRateLimit } from "@/server/rate-limit";
import { runAction } from "@/server/api";
import { requireUser } from "@/server/session";
import { removeSlotHolder, startPurchase } from "./server";

function revalidate() {
  revalidatePath(routes.app);
  revalidatePath(routes.links);
}

export async function startSlotPurchaseAction(input: unknown): Promise<ActionResult<{ checkoutUrl: string | null }>> {
  return runAction(async () => {
    const user = await requireUser();
    await assertRateLimit(`links:buy:${user.id}`, { limit: 10, windowMs: 10 * 60_000 });
    const result = await startPurchase(user, input);
    if (!result.checkoutUrl) revalidate();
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
