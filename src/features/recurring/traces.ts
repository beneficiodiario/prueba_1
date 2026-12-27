import "server-only";
import { kv } from "@/lib/db";

/** Lo que los recurrentes guardan fuera de `u:<id>:*`. Aparte para que la baja de la cuenta lo borre sin cargar el servicio. */

/** Quién tiene algún recurrente que se apunta solo, para la tarea diaria. */
export const AUTO_USERS_KEY = "recurring:auto";

export async function purgeRecurringTraces(userId: string): Promise<void> {
  await kv.srem(AUTO_USERS_KEY, userId);
}
