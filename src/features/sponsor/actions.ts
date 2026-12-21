"use server";

import type { ActionResult } from "@/lib/result";
import { runAction } from "@/server/api";
import { requireUser } from "@/server/session";
import type { SponsorTurn } from "./catalog";
import { claimSponsor } from "./server";

export async function claimSponsorAction(): Promise<ActionResult<SponsorTurn | null>> {
  return runAction(async () => {
    const user = await requireUser();
    return claimSponsor(user.id);
  });
}
