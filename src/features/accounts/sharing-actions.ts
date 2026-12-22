"use server";

import { revalidatePath } from "next/cache";
import { notifyJoined, notifyMemberMovement } from "@/features/notifications/shared";
import type { TransactionDTO } from "@/features/transactions/types";
import type { ActionResult } from "@/lib/result";
import { accountInviteUrl, routes, site } from "@/lib/site";
import { runAction } from "@/server/api";
import { assertRateLimit } from "@/server/rate-limit";
import { requireUser } from "@/server/session";
import {
  acceptInvite,
  createInvite,
  createSharedTransaction,
  deleteSharedTransaction,
  leaveSharedAccount,
  removeMember,
  revokeInvite,
  updateSharedTransaction,
} from "./sharing";

const HOUR_MS = 60 * 60 * 1000;

function revalidate() {
  revalidatePath(routes.app);
  revalidatePath(routes.accounts, "layout");
}

/** El enlace solo se puede enseñar ahora: después únicamente queda su hash. */
export async function createInviteAction(accountId: string): Promise<ActionResult<{ url: string; expiresAt: number }>> {
  return runAction(async () => {
    const user = await requireUser();
    await assertRateLimit(`share:create:${user.id}`, { limit: 20, windowMs: HOUR_MS });
    const { token, expiresAt } = await createInvite(user.id, user.name, String(accountId));
    revalidate();
    return { url: accountInviteUrl(site.url, token), expiresAt };
  });
}

export async function revokeInviteAction(accountId: string): Promise<ActionResult<void>> {
  return runAction(async () => {
    const user = await requireUser();
    await revokeInvite(user.id, String(accountId));
    revalidate();
  });
}

export async function removeMemberAction(memberId: string): Promise<ActionResult<void>> {
  return runAction(async () => {
    const user = await requireUser();
    await removeMember(user.id, String(memberId));
    revalidate();
  });
}

export async function acceptInviteAction(token: string, name: string): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const user = await requireUser();
    await assertRateLimit(`share:accept:${user.id}`, { limit: 20, windowMs: HOUR_MS });
    const since = Date.now();
    const id = await acceptInvite(user.id, token, name);
    notifyJoined(user.id, id, since);
    revalidate();
    return { id };
  });
}

export async function createSharedTransactionAction(shareId: string, input: unknown): Promise<ActionResult<TransactionDTO>> {
  return runAction(async () => {
    const user = await requireUser();
    const tx = await createSharedTransaction(user.id, String(shareId), input);
    notifyMemberMovement(user.id, String(shareId), tx);
    revalidate();
    return tx;
  });
}

export async function updateSharedTransactionAction(shareId: string, id: string, input: unknown): Promise<ActionResult<TransactionDTO>> {
  return runAction(async () => {
    const user = await requireUser();
    const tx = await updateSharedTransaction(user.id, String(shareId), String(id), input);
    revalidate();
    return tx;
  });
}

export async function deleteSharedTransactionAction(shareId: string, id: string): Promise<ActionResult<void>> {
  return runAction(async () => {
    const user = await requireUser();
    await deleteSharedTransaction(user.id, String(shareId), String(id));
    revalidate();
  });
}

export async function leaveSharedAccountAction(shareId: string): Promise<ActionResult<void>> {
  return runAction(async () => {
    const user = await requireUser();
    await leaveSharedAccount(user.id, String(shareId));
    revalidate();
  });
}
