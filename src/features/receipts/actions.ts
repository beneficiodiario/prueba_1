"use server";

import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/lib/result";
import { routes } from "@/lib/site";
import { runAction } from "@/server/api";
import { requireUser } from "@/server/session";
import { updateUserSettings } from "@/server/settings";

/** Guarda (o retira) el consentimiento para leer tickets con IA. */
export async function setAiOcrConsent(consent: boolean): Promise<ActionResult<{ aiOcrConsent: boolean }>> {
  return runAction(async () => {
    const user = await requireUser();
    const settings = await updateUserSettings(user.id, { aiOcrConsent: consent === true });
    revalidatePath(routes.scan);
    revalidatePath(routes.settings);
    return { aiOcrConsent: settings.aiOcrConsent };
  });
}
