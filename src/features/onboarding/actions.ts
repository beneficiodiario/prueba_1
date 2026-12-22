"use server";

import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/lib/result";
import { routes } from "@/lib/site";
import { runAction } from "@/server/api";
import { requireUser } from "@/server/session";
import { updateUserSettings } from "@/server/settings";

/** Oculta la guía de primeros pasos para siempre. */
export async function hideGuideAction(): Promise<ActionResult<void>> {
  return runAction(async () => {
    const user = await requireUser();
    await updateUserSettings(user.id, { onboardingDone: true });
    revalidatePath(routes.app);
  });
}
