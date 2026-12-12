"use server";

import { revalidatePath } from "next/cache";
import type { CollectionCard } from "@/lib/db/schema";
import type { ActionResult } from "@/lib/result";
import { routes } from "@/lib/site";
import { runAction } from "@/server/api";
import { requireUser } from "@/server/session";
import { addCard, deleteCard, updateCard } from "./service";

function revalidate() {
  revalidatePath(routes.app);
  revalidatePath(routes.collection);
}

export async function addCardAction(input: unknown): Promise<ActionResult<CollectionCard>> {
  return runAction(async () => {
    const user = await requireUser();
    const row = await addCard(user.id, input);
    revalidate();
    return row;
  });
}

export async function updateCardAction(id: string, input: unknown): Promise<ActionResult<CollectionCard>> {
  return runAction(async () => {
    const user = await requireUser();
    const row = await updateCard(user.id, id, input);
    revalidate();
    return row;
  });
}

export async function deleteCardAction(id: string): Promise<ActionResult<void>> {
  return runAction(async () => {
    const user = await requireUser();
    await deleteCard(user.id, id);
    revalidate();
  });
}
