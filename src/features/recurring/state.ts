import "server-only";
import { requestTimeZone } from "@/features/daily/server/time-zone";
import { RECURRING_STATE_KEY, kv, userKey } from "@/lib/db";
import type { RecurringExpense, RecurringState } from "@/lib/db/schema";
import { APP_TIME_ZONE, todayISO, type ISODate } from "@/lib/dates";
import { isFinished } from "./calc";
import { AUTO_USERS_KEY } from "./traces";

/** Lo que los recurrentes recuerdan de cada persona. Se escribe siempre con el cerrojo «herramientas» puesto. */

const MAX_DISMISSED = 200;
const stateKey = (userId: string) => userKey(userId, RECURRING_STATE_KEY);

export async function readRecurringState(userId: string): Promise<RecurringState> {
  return (await kv.get<RecurringState>(stateKey(userId))) ?? {};
}

/** Huso IANA que entiende el servidor, o null. */
export function knownTimeZone(zone: unknown): string | null {
  if (typeof zone !== "string" || zone.length > 64) return null;
  try {
    return new Intl.DateTimeFormat("en-GB", { timeZone: zone }).resolvedOptions().timeZone;
  } catch {
    return null;
  }
}

/** Qué día es para la persona, según el último dispositivo que lo dijo. */
export const todayOf = ({ timeZone }: RecurringState): ISODate => todayISO(knownTimeZone(timeZone) ?? APP_TIME_ZONE);

/** Qué día es para quien hace la petición: el de su dispositivo si lo sabemos y, si no, el de su conexión. */
export async function requestToday(userId: string): Promise<ISODate> {
  const state = await readRecurringState(userId);
  return state.timeZone ? todayOf(state) : todayISO(await requestTimeZone());
}

/**
 * Pone al día el índice de la tarea diaria y el huso guardado. Sin nada que se apunte solo, la persona
 * sale del índice y su huso se olvida.
 */
export async function trackAutomatic(userId: string, rows: readonly RecurringExpense[], today: ISODate, timeZone: string | null): Promise<void> {
  const state = await readRecurringState(userId);
  if (rows.some((row) => row.mode === "auto" && !row.pausedOn && !isFinished(row, today))) {
    await kv.sadd(AUTO_USERS_KEY, userId);
    if (timeZone && timeZone !== state.timeZone) await kv.set(stateKey(userId), { ...state, timeZone } satisfies RecurringState);
    return;
  }
  await kv.srem(AUTO_USERS_KEY, userId);
  if (state.timeZone) await kv.set(stateKey(userId), { ...state, timeZone: undefined } satisfies RecurringState);
}

export async function rememberDismissed(userId: string, key: string): Promise<void> {
  const state = await readRecurringState(userId);
  const dismissed = [...(state.dismissed ?? []).filter((k) => k !== key), key].slice(-MAX_DISMISSED);
  await kv.set(stateKey(userId), { ...state, dismissed } satisfies RecurringState);
}
