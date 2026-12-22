import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import { kv, tables, withUserLock, type KVOp } from "@/lib/db";
import type { PushDevice } from "@/lib/db/schema";
import type { Lang } from "@/lib/i18n";
import { parseOrThrow } from "@/server/api";
import type { DeviceTarget } from "./catalog";

/**
 * Dispositivos que reciben avisos. Cada uno pertenece a UNA cuenta: `push:dev:<id>` dice a cuál, y si
 * otra persona activa los avisos en el mismo navegador, el dispositivo deja de avisar a la anterior.
 * `push:users` es el índice de cuentas con algún dispositivo, para no recorrerlas todas cada día.
 */

const USERS_KEY = "push:users";
const ownerKey = (id: string) => `push:dev:${id}`;
/** Con más, se retira el más antiguo: suele ser un navegador que ya no se usa. */
export const MAX_DEVICES = 10;

/**
 * Servicios de avisos de los navegadores. El servidor hace una petición a la dirección que manda el
 * dispositivo, así que solo se admiten estos: con cualquier otra se le podría usar para llamar a terceros.
 */
const PUSH_SERVICES = [
  /^(fcm\.googleapis|jmt17\.google)\.com$/, // Chrome, Brave, Opera, Samsung Internet
  /\.push\.services\.mozilla\.com$/, // Firefox
  /\.push\.apple\.com$/, // Safari
  /\.notify\.windows\.com$/, // Edge
];

export function isPushEndpoint(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.port && !url.username && !url.password && PUSH_SERVICES.some((host) => host.test(url.hostname));
  } catch {
    return false;
  }
}

const targetSchema: z.ZodType<DeviceTarget> = z.discriminatedUnion("channel", [
  z.object({
    channel: z.literal("web"),
    endpoint: z.string().max(2000).refine(isPushEndpoint),
    p256dh: z.string().regex(/^[\w-]{87}=?$/),
    auth: z.string().regex(/^[\w-]{22}(==)?$/),
  }),
  z.object({ channel: z.literal("android"), token: z.string().regex(/^[\w:.%-]{32,4096}$/) }),
]);

/** Huella de la dirección de envío. El dispositivo la calcula igual (`push-client.ts`). */
export function deviceIdOf(target: DeviceTarget): string {
  return createHash("sha256").update(target.channel === "web" ? target.endpoint : target.token).digest("hex").slice(0, 32);
}

/** Etiqueta de la cuenta para el dispositivo: le permite notar que ha entrado otra persona sin guardar su id. */
export const accountTagOf = (userId: string) => createHash("sha256").update(`push:${userId}`).digest("hex").slice(0, 12);

export async function registerDevice(userId: string, input: unknown, details: { lang: Lang; label: string }): Promise<PushDevice> {
  const target = parseOrThrow(targetSchema, input);
  const id = deviceIdOf(target);
  const previousOwner = await kv.get<string>(ownerKey(id));
  if (previousOwner && previousOwner !== userId) await removeDevices(previousOwner, [id]);
  return withUserLock(userId, "herramientas", async () => {
    const devices = await tables.pushDevices.all(userId);
    const others = devices.filter((d) => d.id !== id).sort((a, b) => b.createdAt - a.createdAt);
    const createdAt = devices.find((d) => d.id === id)?.createdAt ?? Date.now();
    const device: PushDevice = { ...target, id, userId, label: details.label, lang: details.lang, createdAt };
    await kv.atomic([
      ...others.slice(MAX_DEVICES - 1).flatMap(removeOps),
      tables.pushDevices.putOp(userId, device),
      { op: "set", key: ownerKey(id), value: userId },
      { op: "sadd", key: USERS_KEY, member: userId },
    ]);
    return device;
  });
}

const removeOps = (device: Pick<PushDevice, "id" | "userId">): KVOp[] => [tables.pushDevices.deleteOp(device.userId, device.id), { op: "del", key: ownerKey(device.id) }];

/** Quita los dispositivos de una cuenta que cumplan la condición, o los de esa lista. */
export async function removeDevices(userId: string, which: string[] | ((device: PushDevice) => boolean)): Promise<void> {
  const matches = typeof which === "function" ? which : (device: PushDevice) => which.includes(device.id);
  await withUserLock(userId, "herramientas", async () => {
    const devices = await tables.pushDevices.all(userId);
    const gone = devices.filter(matches);
    if (gone.length === 0) return;
    await kv.atomic([...gone.flatMap(removeOps), ...(gone.length === devices.length ? [{ op: "srem" as const, key: USERS_KEY, member: userId }] : [])]);
  });
}

/** Lo suelta de la cuenta que lo tenga. Vale sin ser esa persona: quien conoce la dirección completa tiene el dispositivo. */
export async function releaseTarget(input: unknown): Promise<void> {
  const id = deviceIdOf(parseOrThrow(targetSchema, input));
  const owner = await kv.get<string>(ownerKey(id));
  if (owner) await removeDevices(owner, [id]);
}

export const usersWithDevices = (): Promise<string[]> => kv.smembers(USERS_KEY);

/**
 * Olvida todos los dispositivos de una cuenta. Sin cerrojo: al darse de baja ya están tomados todos, y al
 * restablecer la contraseña esperarlo podría hacer fallar un cambio que ya está hecho.
 */
export async function removeAllDevices(userId: string): Promise<void> {
  const devices = await tables.pushDevices.all(userId);
  await kv.atomic([...devices.flatMap(removeOps), { op: "srem", key: USERS_KEY, member: userId }]);
}
