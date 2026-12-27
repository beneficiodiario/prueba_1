"use server";

import { revalidatePath } from "next/cache";
import type { RuleRun, Tag, TransactionRule } from "@/lib/db/schema";
import type { ActionResult } from "@/lib/result";
import { routes } from "@/lib/site";
import { ApiError, runAction } from "@/server/api";
import { requireUser } from "@/server/session";
import {
  applyRuleToExistingForUser,
  deleteRuleForUser,
  moveRuleForUser,
  previewRuleForUser,
  saveRuleForUser,
  setRuleEnabledForUser,
  undoRuleRunForUser,
  type RuleInput,
} from "./server/rules";
import { createTagForUser, deleteTagForUser, mergeTagForUser, tagTransactionsForUser, updateTagForUser } from "./server/tags";
import type { RulePreview } from "./types";

/** Server Actions de etiquetas y reglas: envoltorios finos sobre `server/` con sesión y revalidación. */

/** Con sesión; `movements` refresca también lo que enseña movimientos (inicio, listas y cuentas). */
function run<T>(movements: boolean, fn: (userId: string) => Promise<T>): Promise<ActionResult<T>> {
  return runAction(async () => {
    const user = await requireUser();
    const result = await fn(user.id);
    revalidatePath(routes.rules);
    revalidatePath(routes.transactions);
    if (movements) {
      revalidatePath(routes.app);
      revalidatePath(routes.accounts, "layout");
    }
    return result;
  });
}

export async function createTagAction(input: { name: string; color?: string }): Promise<ActionResult<Tag>> {
  return run(false, (userId) => createTagForUser(userId, input));
}

export async function updateTagAction(input: { id: string; name: string; color: string }): Promise<ActionResult<Tag>> {
  return run(false, (userId) => updateTagForUser(userId, input));
}

export async function mergeTagAction(input: { id: string; intoId: string }): Promise<ActionResult<{ changed: number }>> {
  return run(false, (userId) => mergeTagForUser(userId, input));
}

export async function deleteTagAction(id: string): Promise<ActionResult<{ changed: number }>> {
  return run(false, (userId) => deleteTagForUser(userId, id));
}

export async function tagTransactionsAction(input: { ids: string[]; add: string[]; remove: string[] }): Promise<ActionResult<{ changed: number; full: number }>> {
  return run(false, (userId) => tagTransactionsForUser(userId, input));
}

/** Guarda la regla y dice a cuántos movimientos ya apuntados cambiaría. No los toca. */
export async function saveRuleAction(id: string | null, input: RuleInput): Promise<ActionResult<{ rule: TransactionRule; preview: RulePreview }>> {
  return run(false, async (userId) => {
    const rule = await saveRuleForUser(userId, ruleId(id), input);
    return { rule, preview: await previewRuleForUser(userId, rule.id) };
  });
}

export async function previewRuleAction(id: string): Promise<ActionResult<RulePreview>> {
  return runAction(async () => previewRuleForUser((await requireUser()).id, requiredId(id)));
}

export async function setRuleEnabledAction(id: string, enabled: boolean): Promise<ActionResult<TransactionRule>> {
  return run(false, (userId) => setRuleEnabledForUser(userId, requiredId(id), enabled));
}

export async function moveRuleAction(id: string, direction: "up" | "down"): Promise<ActionResult<void>> {
  return run(false, (userId) => moveRuleForUser(userId, requiredId(id), direction));
}

export async function deleteRuleAction(id: string): Promise<ActionResult<void>> {
  return run(false, (userId) => deleteRuleForUser(userId, requiredId(id)));
}

export async function applyRuleToExistingAction(id: string): Promise<ActionResult<RuleRun>> {
  return run(true, (userId) => applyRuleToExistingForUser(userId, requiredId(id)));
}

export async function undoRuleRunAction(id: string): Promise<ActionResult<{ restored: number }>> {
  return run(true, (userId) => undoRuleRunForUser(userId, id));
}

/** Una acción la puede llamar cualquiera con cualquier cosa: el id llega como `unknown` de hecho. */
function requiredId(id: unknown): string {
  if (typeof id === "string" && id.length > 0 && id.length <= 64) return id;
  throw new ApiError(400, "Id");
}

const ruleId = (id: unknown): string | null => (id === null || id === undefined ? null : requiredId(id));
