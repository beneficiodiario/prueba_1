"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { ActionResult } from "@/lib/result";
import { routes } from "@/lib/site";
import { parseOrThrow, runAction } from "@/server/api";
import { assertRateLimit } from "@/server/rate-limit";
import { requireUser } from "@/server/session";
import { BROKER_IMPORT_PATH } from "./paths";
import { importBrokerFile, previewBrokerFile, undoBrokerImport } from "./server/import";
import { changeKey, connect, decide, disconnect, readStep } from "./server/service";
import type { ConnectionView, Decision, ImportPreview, ImportSummary, ReadStep } from "./types";

/**
 * Las claves solo viajan hacia aquí: ninguna acción las devuelve. Cada una limita cuántas veces se puede usar, por la persona
 * y por los proveedores, que cortan el acceso a quien pregunta demasiado.
 */

const idSchema = z.string().min(1).max(64);
const MINUTE = 60_000;

function revalidate() {
  for (const path of [routes.app, routes.investments, routes.connections, BROKER_IMPORT_PATH]) revalidatePath(path);
  revalidatePath(`${routes.investments}/[id]`, "page");
}

export async function connectAction(provider: string, secrets: Record<string, string>): Promise<ActionResult<ConnectionView>> {
  return runAction(async () => {
    const user = await requireUser();
    // También frena a quien quiera probar claves ajenas.
    await assertRateLimit(`connections:key:${user.id}`, { limit: 10, windowMs: 10 * MINUTE });
    const view = await connect(user.id, provider, secrets);
    revalidatePath(routes.connections);
    return view;
  });
}

export async function changeKeyAction(id: string, secrets: Record<string, string>): Promise<ActionResult<ConnectionView>> {
  return runAction(async () => {
    const user = await requireUser();
    await assertRateLimit(`connections:key:${user.id}`, { limit: 10, windowMs: 10 * MINUTE });
    const view = await changeKey(user.id, parseOrThrow(idSchema, id), secrets);
    revalidatePath(routes.connections);
    return view;
  });
}

/** Un paso de la lectura: la pantalla los encadena hasta que `done`. */
export async function readConnectionAction(id: string): Promise<ActionResult<ReadStep>> {
  return runAction(async () => {
    const user = await requireUser();
    await assertRateLimit(`connections:read:${user.id}`, { limit: 90, windowMs: 10 * MINUTE });
    const step = await readStep(user.id, parseOrThrow(idSchema, id));
    if (step.done) revalidate();
    return step;
  });
}

export async function decideAction(id: string, decisions: Decision[]): Promise<ActionResult<ConnectionView>> {
  return runAction(async () => {
    const user = await requireUser();
    await assertRateLimit(`connections:decide:${user.id}`, { limit: 60, windowMs: 10 * MINUTE });
    const view = await decide(user.id, parseOrThrow(idSchema, id), decisions);
    revalidate();
    return view;
  });
}

export async function disconnectAction(id: string, keep: boolean): Promise<ActionResult<null>> {
  return runAction(async () => {
    const user = await requireUser();
    await disconnect(user.id, parseOrThrow(idSchema, id), parseOrThrow(z.boolean(), keep));
    revalidate();
    return null;
  });
}

/** Cada archivo consulta la fuente de precios una vez por valor: el tope del día es para que nadie la sature. */
async function assertFileLimits(userId: string): Promise<void> {
  await assertRateLimit(`connections:file:${userId}`, { limit: 30, windowMs: 10 * MINUTE });
  await assertRateLimit(`connections:file-day:${userId}`, { limit: 100, windowMs: 24 * 60 * MINUTE });
}

export async function previewImportAction(file: unknown): Promise<ActionResult<ImportPreview>> {
  return runAction(async () => {
    const user = await requireUser();
    await assertFileLimits(user.id);
    return previewBrokerFile(user.id, file);
  });
}

export async function importFileAction(input: unknown): Promise<ActionResult<ImportSummary>> {
  return runAction(async () => {
    const user = await requireUser();
    await assertFileLimits(user.id);
    const summary = await importBrokerFile(user.id, input);
    revalidate();
    return summary;
  });
}

export async function undoImportAction(id: string): Promise<ActionResult<{ removed: number }>> {
  return runAction(async () => {
    const user = await requireUser();
    const result = await undoBrokerImport(user.id, id);
    revalidate();
    return result;
  });
}
