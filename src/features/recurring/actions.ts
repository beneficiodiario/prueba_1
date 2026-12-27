"use server";

import { revalidatePath } from "next/cache";
import type { RecurringExpense } from "@/lib/db/schema";
import type { ActionResult } from "@/lib/result";
import { routes } from "@/lib/site";
import { runAction } from "@/server/api";
import { requireUser } from "@/server/session";
import { confirmCharge, deleteRecurring, dismissSuggestion, pauseRecurring, saveRecurring, skipCharge, undoCharge } from "./service";
import { knownTimeZone, requestToday } from "./state";

function revalidate() {
  revalidatePath(routes.app);
  revalidatePath(routes.recurring);
  revalidatePath(routes.agenda);
}

/** Con lo que toca Movimientos cambian también los saldos. */
function revalidateMovements() {
  revalidate();
  revalidatePath(routes.transactions);
  revalidatePath(routes.accounts, "layout");
}

/** `timeZone`: el del dispositivo. Solo se guarda si algo se apunta solo. */
export async function saveRecurringAction(id: string | null, input: unknown, timeZone: string | null = null): Promise<ActionResult<RecurringExpense>> {
  return runAction(async () => {
    const user = await requireUser();
    const row = await saveRecurring(user.id, id, input, { today: await requestToday(user.id), timeZone: knownTimeZone(timeZone) });
    revalidateMovements();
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

export async function pauseRecurringAction(id: string, paused: boolean): Promise<ActionResult<void>> {
  return runAction(async () => {
    const user = await requireUser();
    await pauseRecurring(user.id, id, paused, { today: await requestToday(user.id) });
    revalidateMovements();
  });
}

export async function confirmChargeAction(id: string, input: unknown): Promise<ActionResult<void>> {
  return runAction(async () => {
    const user = await requireUser();
    await confirmCharge(user.id, id, input, await requestToday(user.id));
    revalidateMovements();
  });
}

export async function skipChargeAction(id: string, date: string): Promise<ActionResult<void>> {
  return runAction(async () => {
    const user = await requireUser();
    await skipCharge(user.id, id, { date }, await requestToday(user.id));
    revalidate();
  });
}

export async function undoChargeAction(id: string, date: string): Promise<ActionResult<void>> {
  return runAction(async () => {
    const user = await requireUser();
    await undoCharge(user.id, id, { date }, await requestToday(user.id));
    revalidateMovements();
  });
}

export async function dismissSuggestionAction(key: string): Promise<ActionResult<void>> {
  return runAction(async () => {
    const user = await requireUser();
    await dismissSuggestion(user.id, key);
    revalidatePath(routes.recurring);
  });
}
