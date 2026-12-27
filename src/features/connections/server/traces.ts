import "server-only";
import { kv } from "@/lib/db";

/** Lo que las conexiones guardan fuera de `u:<id>:*`. Aparte para que la baja de la cuenta lo borre sin cargar el servicio. */

/** Quién tiene conexiones y cuándo se revisaron por última vez, para la tarea diaria. */
export const CONNECTION_USERS_KEY = "connections:users";

export async function purgeConnectionTraces(userId: string): Promise<void> {
  await kv.hdel(CONNECTION_USERS_KEY, userId);
}
