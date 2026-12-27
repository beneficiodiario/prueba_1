"use server";

import { revalidatePath } from "next/cache";
import type { Property } from "@/lib/db/schema";
import type { ActionResult } from "@/lib/result";
import { routes } from "@/lib/site";
import { runAction } from "@/server/api";
import { requireUser } from "@/server/session";
import { deleteProperty, deleteValuation, saveDebt, saveProperty, saveRental, saveValuation, setAutoValue } from "./service";

function change<T>(fn: (userId: string) => Promise<T>): Promise<ActionResult<T>> {
  return runAction(async () => {
    const user = await requireUser();
    const result = await fn(user.id);
    revalidatePath(routes.app);
    revalidatePath(routes.properties, "layout");
    return result;
  });
}

export async function savePropertyAction(id: string | null, input: unknown): Promise<ActionResult<Property>> {
  return change((userId) => saveProperty(userId, id, input));
}

export async function deletePropertyAction(id: string): Promise<ActionResult<void>> {
  return change((userId) => deleteProperty(userId, id));
}

export async function setAutoValueAction(id: string, autoValue: boolean): Promise<ActionResult<Property>> {
  return change((userId) => setAutoValue(userId, id, autoValue));
}

export async function saveValuationAction(id: string, input: unknown): Promise<ActionResult<Property>> {
  return change((userId) => saveValuation(userId, id, input));
}

export async function deleteValuationAction(id: string, date: string): Promise<ActionResult<Property>> {
  return change((userId) => deleteValuation(userId, id, date));
}

export async function saveDebtAction(id: string, input: unknown): Promise<ActionResult<Property>> {
  return change((userId) => saveDebt(userId, id, input));
}

export async function saveRentalAction(id: string, input: unknown): Promise<ActionResult<Property>> {
  return change((userId) => saveRental(userId, id, input));
}
