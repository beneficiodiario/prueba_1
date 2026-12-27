import "server-only";
import { forEachUser } from "@/features/notifications/for-each-user";
import { kv, tables } from "@/lib/db";
import type { Connection, ConnectionProvider } from "@/lib/db/schema";
import { langFromLocale } from "@/lib/i18n";
import { describeError } from "@/server/api";
import { withLang } from "@/server/i18n";
import { getUserSettings } from "@/server/settings";
import { needsNewKey } from "../text";
import { readStep } from "./service";
import { CONNECTION_USERS_KEY } from "./traces";
import { connectionsEnabled } from "./vault";

/** Cuentas por pasada: las que llevan más tiempo sin revisarse. El resto, al día siguiente o al abrir la pantalla. */
const MAX_USERS = 40;
/** Lo que puede gastar cada conexión: a diario solo se lee lo del último mes. */
const CONNECTION_MS = 15_000;
const STEP_MS = 8_000;
/** Si ya se ha leído hoy a mano, no se repite. */
const FRESH_MS = 12 * 60 * 60_000;
/** Fallos seguidos con los que se da por caído a un proveedor hasta la próxima pasada. */
const MAX_FAILURES = 3;

export interface ConnectionsReport {
  users: number;
  /** Conexiones leídas enteras y las que han acabado con un problema. */
  read: number;
  failed: number;
  /** Cuentas que se han quedado sin revisar. */
  pending: number;
}

const isDue = (c: Connection) => !needsNewKey(c.problem) && (c.lastReadAt ?? 0) < Date.now() - FRESH_MS;
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Lee hasta acabar o agotar el tiempo. Lo que quede a medias sigue en la próxima lectura. */
async function readToEnd(userId: string, id: string): Promise<Connection["problem"] | "pending"> {
  const deadline = Date.now() + CONNECTION_MS;
  for (;;) {
    const { done, waitMs, connection } = await readStep(userId, id, STEP_MS);
    if (done) return connection.problem;
    if (Date.now() + waitMs >= deadline) return "pending";
    await pause(waitMs);
  }
}

/** Parte de la tarea diaria: trae lo nuevo de cada conexión. Un proveedor caído no gasta el tiempo de los demás. */
export async function runConnectionTasks(budgetMs = 45_000): Promise<ConnectionsReport | null> {
  if (!connectionsEnabled()) return null;
  const reviewed = Object.entries(await kv.hgetall<number>(CONNECTION_USERS_KEY)).sort(([, a], [, b]) => a - b);
  const failures = new Map<ConnectionProvider, number>();
  let read = 0;
  let failed = 0;

  // `forEachUser` empieza por el final.
  const users = reviewed.slice(0, MAX_USERS).map(([userId]) => userId).reverse();
  const { pending } = await forEachUser(users, budgetMs, async (userId) => {
    const connections = await tables.connections.all(userId);
    if (connections.length === 0) return void (await kv.hdel(CONNECTION_USERS_KEY, userId));
    // Antes de leer: si algo falla con esta cuenta, mañana no vuelve a ser la primera.
    await kv.hset(CONNECTION_USERS_KEY, { [userId]: Date.now() });
    const { locale } = await getUserSettings(userId);
    for (const { id, provider } of connections.filter(isDue)) {
      if ((failures.get(provider) ?? 0) >= MAX_FAILURES) continue;
      try {
        // Los nombres y las notas que se guarden, en el idioma de la persona: aquí no hay petición que lo diga.
        const problem = await withLang(langFromLocale(locale), () => readToEnd(userId, id));
        if (problem === null) read += 1;
        else if (problem !== "pending") failed += 1;
        failures.set(provider, problem === "down" ? (failures.get(provider) ?? 0) + 1 : 0);
      } catch (error) {
        failed += 1;
        console.error("[conexiones] una lectura ha fallado:", describeError(error));
      }
    }
  });
  return { users: users.length, read, failed, pending: pending + Math.max(0, reviewed.length - MAX_USERS) };
}
