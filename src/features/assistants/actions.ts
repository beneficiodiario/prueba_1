"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import * as z from "zod";
import type { ActionResult } from "@/lib/result";
import { routes } from "@/lib/site";
import { ApiError, parseOrThrow, runAction } from "@/server/api";
import { tr } from "@/server/i18n";
import { assertRateLimit } from "@/server/rate-limit";
import { getSession, requireUser } from "@/server/session";
import { connectAssistant, disconnectAssistant, rejectAssistant } from "./grants";

const querySchema = z.string().min(1).max(4096);
const decisionSchema = z.object({
  query: querySchema,
  scopes: z.array(z.string().max(64)).max(20),
  /** Cuenta que enseñaba la pantalla: si en otra pestaña se ha entrado con otra, no se conecta la equivocada. */
  account: z.string().max(64),
});

/** Conecta el asistente con los permisos marcados. Devuelve la dirección a la que hay que volver. */
export async function allowAssistantAction(input: unknown): Promise<ActionResult<{ url: string }>> {
  return runAction(async () => {
    const user = await requireUser();
    const session = await getSession();
    await assertRateLimit(`mcp-connect:${user.id}`, { limit: 30, windowMs: 60 * 60_000 });
    const { query, scopes, account } = parseOrThrow(decisionSchema, input);
    if (!session || account !== user.id) {
      throw new ApiError(409, tr("Has cambiado de cuenta. Recarga la página y revisa a cuál lo conectas.", "You've switched accounts. Reload the page and check which one you're connecting."));
    }
    const url = await connectAssistant(session.session, await headers(), { query, scopes });
    revalidatePath(routes.assistants);
    return { url };
  });
}

/** Dice que no al asistente. No se guarda nada. */
export async function denyAssistantAction(query: unknown): Promise<ActionResult<{ url: string }>> {
  return runAction(async () => {
    await requireUser();
    return { url: await rejectAssistant(await headers(), parseOrThrow(querySchema, query)) };
  });
}

/** Retira el acceso de un asistente al momento. */
export async function disconnectAssistantAction(id: unknown): Promise<ActionResult<void>> {
  return runAction(async () => {
    const user = await requireUser();
    await disconnectAssistant(user.id, parseOrThrow(z.string().min(1).max(64), id));
    revalidatePath(routes.assistants);
  });
}
