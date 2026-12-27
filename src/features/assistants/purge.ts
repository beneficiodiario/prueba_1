import "server-only";
import { tables } from "@/lib/db";
import { deleteConsents, deleteTokens } from "./oauth-store";

/** Quita todos los asistentes de una persona, con sus tokens: al darse de baja y al restablecer la contraseña. */
export async function disconnectAllAssistants(userId: string): Promise<void> {
  const grants = await tables.assistantGrants.all(userId);
  await tables.assistantGrants.clear(userId);
  await deleteConsents(userId, grants.map((grant) => grant.clientId));
  await deleteTokens(userId);
}
