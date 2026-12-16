"use server";

import { revalidatePath } from "next/cache";
import { BUDGETS_PATH } from "@/features/transactions/paths";
import type { SplitExpense } from "@/lib/db/schema";
import type { ActionResult } from "@/lib/result";
import { routes } from "@/lib/site";
import { runAction } from "@/server/api";
import { requireUser } from "@/server/session";
import { deleteSplit, recordSplit, saveSplit, setParticipantPaid } from "./service";

function revalidate() {
  revalidatePath(routes.app);
  revalidatePath(routes.splits);
  revalidatePath(routes.transactions);
  revalidatePath(BUDGETS_PATH);
  revalidatePath(routes.accounts, "layout");
}

export async function saveSplitAction(id: string | null, input: unknown): Promise<ActionResult<SplitExpense>> {
  return runAction(async () => {
    const user = await requireUser();
    const row = await saveSplit(user.id, id, input);
    revalidate();
    return row;
  });
}

export async function setPaidAction(input: unknown): Promise<ActionResult<SplitExpense>> {
  return runAction(async () => {
    const user = await requireUser();
    const row = await setParticipantPaid(user.id, input);
    revalidate();
    return row;
  });
}

export async function recordSplitAction(id: string): Promise<ActionResult<SplitExpense>> {
  return runAction(async () => {
    const user = await requireUser();
    const row = await recordSplit(user.id, id);
    revalidate();
    return row;
  });
}

export async function deleteSplitAction(id: string): Promise<ActionResult<void>> {
  return runAction(async () => {
    const user = await requireUser();
    await deleteSplit(user.id, id);
    revalidate();
  });
}
