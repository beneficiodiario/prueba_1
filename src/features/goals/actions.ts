"use server";

import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/lib/result";
import { routes } from "@/lib/site";
import { runAction } from "@/server/api";
import { requireUser } from "@/server/session";
import { addContribution, archiveGoal, deleteContribution, deleteGoal, markGoalCelebrated, restoreGoal, saveGoal } from "./service";

function revalidate() {
  revalidatePath(routes.app);
  // "layout": también el detalle de cada objetivo (/app/objetivos/[id]).
  revalidatePath(routes.goals, "layout");
}

/** Ejecuta el cambio con la persona de la sesión y refresca las pantallas que lo enseñan. */
function change<T>(fn: (userId: string) => Promise<T>): Promise<ActionResult<T>> {
  return runAction(async () => {
    const user = await requireUser();
    const result = await fn(user.id);
    revalidate();
    return result;
  });
}

export async function saveGoalAction(id: string | null, input: unknown): Promise<ActionResult<{ id: string; name: string }>> {
  return change(async (userId) => {
    const { id: goalId, name } = await saveGoal(userId, id, input);
    return { id: goalId, name };
  });
}

export async function addContributionAction(id: string, input: unknown): Promise<ActionResult<void>> {
  return change(async (userId) => {
    await addContribution(userId, id, input);
  });
}

export async function deleteContributionAction(id: string, contributionId: string): Promise<ActionResult<void>> {
  return change(async (userId) => {
    await deleteContribution(userId, id, contributionId);
  });
}

export async function archiveGoalAction(id: string): Promise<ActionResult<void>> {
  return change(async (userId) => {
    await archiveGoal(userId, id);
  });
}

export async function restoreGoalAction(id: string): Promise<ActionResult<void>> {
  return change(async (userId) => {
    await restoreGoal(userId, id);
  });
}

export async function deleteGoalAction(id: string): Promise<ActionResult<void>> {
  return change((userId) => deleteGoal(userId, id));
}

/** Sin refrescar la página: la celebración está en pantalla y se cortaría. */
export async function markGoalCelebratedAction(id: string): Promise<ActionResult<void>> {
  return runAction(async () => {
    const user = await requireUser();
    await markGoalCelebrated(user.id, id);
  });
}
