"use server";

import { revalidatePath } from "next/cache";
import type { RecurringExpense } from "@/lib/db/schema";
import type { ActionResult } from "@/lib/result";
import { routes } from "@/lib/site";
import { runAction } from "@/server/api";
import { requireUser } from "@/server/session";
import { deleteRecurring, payRecurring, saveRecurring } from "./service";

function revalidate() {
  revalidatePath(routes.app);
  revalidatePath(routes.recurring);
}

export async function saveRecurringAction(id: string | null, input: unknown): Promise<ActionResult<RecurringExpense>> {
  return runAction(async () => {
    const user = await requireUser();
    const row = await saveRecurring(user.id, id, input);
    revalidate();
    return row;
  });
}

export async function deleteRecurringAction(id: string): Promise<ActionResult<void>> {
  return runAction(async () => {
    const user = await requireUser();
    await deleteRecurring(user.id, id);
    revalidate();
  });
}

export async function payRecurringAction(id: string): Promise<ActionResult<{ date: string }>> {
  return runAction(async () => {
    const user = await requireUser();
    const result = await payRecurring(user.id, id);
    revalidate();
    revalidatePath(routes.transactions);
    revalidatePath(routes.accounts, "layout");
    return { date: result.date };
  });
}
