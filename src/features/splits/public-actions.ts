"use server";

import { headers } from "next/headers";
import { hashToken } from "@/features/accounts/sharing-store";
import { notifySplitClaim } from "@/features/notifications/splits";
import { clientIpFrom } from "@/lib/client-ip";
import type { ActionResult } from "@/lib/result";
import { runAction } from "@/server/api";
import { assertRateLimit } from "@/server/rate-limit";
import { claimPaid } from "./share";

/**
 * «Ya he pagado», sin sesión. Los dos límites se cuentan antes de mirar si el enlace existe: pasarse
 * responde igual con uno bueno que con uno inventado. El del enlace es mayor que lo que da de sí una IP
 * en una hora: una sola persona no puede dejar sin él a las demás.
 */
export async function claimPaidAction(token: string, personId: string): Promise<ActionResult<void>> {
  return runAction(async () => {
    await assertRateLimit(`split:claim:ip:${clientIpFrom(await headers())}`, { limit: 40, windowMs: 10 * 60_000 });
    await assertRateLimit(`split:claim:link:${hashToken(String(token)).slice(0, 32)}`, { limit: 300, windowMs: 60 * 60_000 });
    const claim = await claimPaid(token, personId);
    if (claim) notifySplitClaim(claim);
  });
}
