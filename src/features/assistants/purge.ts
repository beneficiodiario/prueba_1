import "server-only";
import { tables, withUserLock } from "@/lib/db";
import { deleteConsents, deleteTokens } from "./oauth-store";

/** Quita todos los asistentes de una persona, con sus tokens. En la baja se llama con sus cerrojos ya ocupados. */
export async function disconnectAllAssistants(userId: string): Promise<void> {
  const grants = await tables.assistantGrants.all(userId);
  await tables.assistantGrants.clear(userId);
  await deleteConsents(userId, grants.map((grant) => grant.clientId));
  await deleteTokens(userId);
}

/**
 * Al restablecer o cambiar la contraseña. Primero al momento y otra vez con el cerrojo, por si alguien estaba
 * conectando uno justo entonces con una sesión que ya no vale.
 */
export async function cutOffAssistants(userId: string): Promise<void> {
  await disconnectAllAssistants(userId);
  await withUserLock(userId, "herramientas", () => disconnectAllAssistants(userId));
}
