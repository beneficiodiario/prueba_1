"use server";

import { revalidatePath } from "next/cache";
import type { MoneyAccount, MoneyTransfer } from "@/lib/db/schema";
import type { ActionResult } from "@/lib/result";
import { routes } from "@/lib/site";
import { runAction } from "@/server/api";
import { requireUser } from "@/server/session";
import { createTransfer, deleteAccount, deleteTransfer, saveAccount } from "./service";

function revalidate() {
  revalidatePath(routes.app);
  revalidatePath(routes.transactions);
  // "layout": también el extracto de cada cuenta (/app/cuentas/[id]).
  revalidatePath(routes.accounts, "layout");
}

export async function saveAccountAction(id: string | null, input: unknown): Promise<ActionResult<MoneyAccount>> {
  return runAction(async () => {
    const user = await requireUser();
    const row = await saveAccount(user.id, id, input);
    revalidate();
    return row;
  });
}

export async function deleteAccountAction(id: string): Promise<ActionResult<{ unlinked: number; stoppedSharing: boolean }>> {
  return runAction(async () => {
    const user = await requireUser();
    const result = await deleteAccount(user.id, id);
    revalidate();
    return result;
  });
}

export async function createTransferAction(input: unknown): Promise<ActionResult<MoneyTransfer>> {
  return runAction(async () => {
    const user = await requireUser();
    const row = await createTransfer(user.id, input);
    revalidate();
    return row;
  });
}

export async function deleteTransferAction(id: string): Promise<ActionResult<void>> {
  return runAction(async () => {
    const user = await requireUser();
    await deleteTransfer(user.id, id);
    revalidate();
  });
}
