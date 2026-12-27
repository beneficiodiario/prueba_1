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
  setInTotal,
  updateMember,
  updateSharedTransaction,
} from "./sharing";
import { setBalanceSince, settleDebt, undoSettlement } from "./sharing-balance";

const HOUR_MS = 60 * 60 * 1000;

function revalidate() {
  revalidatePath(routes.app);
  revalidatePath(routes.accounts, "layout");
}

/** El enlace solo se puede enseñar ahora: después únicamente queda su hash. */
export async function createInviteAction(accountId: string, terms: unknown): Promise<ActionResult<{ url: string; expiresAt: number }>> {
  return runAction(async () => {
    const user = await requireUser();
    await assertRateLimit(`share:create:${user.id}`, { limit: 20, windowMs: HOUR_MS });
    const { token, expiresAt } = await createInvite(user.id, user.name, String(accountId), terms);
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

export async function updateMemberAction(memberId: string, terms: unknown): Promise<ActionResult<void>> {
  return runAction(async () => {
    const user = await requireUser();
    await updateMember(user.id, String(memberId), terms);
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

export async function setInTotalAction(shareId: string, inTotal: boolean): Promise<ActionResult<void>> {
  return runAction(async () => {
    const user = await requireUser();
    await setInTotal(user.id, String(shareId), inTotal === true);
    revalidate();
  });
}

/** `id`: el de la cuenta para su titular; el de su acceso para quien se ha unido. */
export async function settleDebtAction(id: string, debt: unknown): Promise<ActionResult<void>> {
  return runAction(async () => {
    const user = await requireUser();
    await settleDebt(user.id, String(id), debt);
    revalidate();
  });
}

export async function undoSettlementAction(id: string, settlementId: string): Promise<ActionResult<void>> {
  return runAction(async () => {
    const user = await requireUser();
    await undoSettlement(user.id, String(id), String(settlementId));
    revalidate();
  });
}

export async function setBalanceSinceAction(accountId: string, since: string): Promise<ActionResult<void>> {
  return runAction(async () => {
    const user = await requireUser();
    await setBalanceSince(user.id, String(accountId), since);
    revalidate();
  });
}
