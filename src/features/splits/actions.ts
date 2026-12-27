"use server";

import { revalidatePath } from "next/cache";
import { BUDGETS_PATH } from "@/features/transactions/paths";
import type { ActionResult } from "@/lib/result";
import { routes, site, splitShareUrl } from "@/lib/site";
import { runAction } from "@/server/api";
import { assertRateLimit } from "@/server/rate-limit";
import { requireUser } from "@/server/session";
import { toSplitView, type SplitView } from "./calc";
import { deleteSplit, recordSplit, resolveClaim, saveSplit, setParticipantPaid } from "./service";
import { createSplitLink, revokeSplitLink } from "./share";

function revalidate() {
  revalidatePath(routes.app);
  revalidatePath(routes.splits);
  revalidatePath(routes.transactions);
  revalidatePath(BUDGETS_PATH);
  revalidatePath(routes.accounts, "layout");
}

export async function saveSplitAction(id: string | null, input: unknown): Promise<ActionResult<SplitView>> {
  return runAction(async () => {
    const user = await requireUser();
    const row = await saveSplit(user.id, id, input);
    revalidate();
    return toSplitView(row);
  });
}

export async function setPaidAction(input: unknown): Promise<ActionResult<SplitView>> {
  return runAction(async () => {
    const user = await requireUser();
    const row = await setParticipantPaid(user.id, input);
    revalidate();
    return toSplitView(row);
  });
}

/** Confirma o rechaza lo que alguien ha avisado desde el enlace. */
export async function resolveClaimAction(input: unknown): Promise<ActionResult<SplitView>> {
  return runAction(async () => {
    const user = await requireUser();
    const row = await resolveClaim(user.id, input);
    revalidate();
    return toSplitView(row);
  });
}

/** El enlace solo se puede enseñar ahora: después únicamente queda su hash. */
export async function createSplitLinkAction(input: unknown): Promise<ActionResult<{ url: string; expiresAt: number }>> {
  return runAction(async () => {
    const user = await requireUser();
    await assertRateLimit(`split:link:${user.id}`, { limit: 30, windowMs: 60 * 60_000 });
    const { token, expiresAt } = await createSplitLink(user.id, input);
    revalidatePath(routes.splits);
    return { url: splitShareUrl(site.url, token), expiresAt };
  });
}

export async function revokeSplitLinkAction(splitId: string): Promise<ActionResult<void>> {
  return runAction(async () => {
    const user = await requireUser();
    await revokeSplitLink(user.id, String(splitId));
    revalidatePath(routes.splits);
  });
}

export async function recordSplitAction(id: string): Promise<ActionResult<SplitView>> {
  return runAction(async () => {
    const user = await requireUser();
    const row = await recordSplit(user.id, id);
    revalidate();
    return toSplitView(row);
  });
}

export async function deleteSplitAction(id: string): Promise<ActionResult<void>> {
  return runAction(async () => {
    const user = await requireUser();
    await deleteSplit(user.id, id);
    revalidate();
  });
}
