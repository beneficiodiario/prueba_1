import "server-only";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { hashToken } from "@/features/accounts/sharing-store";
import { knownTimeZone } from "@/features/recurring/state";
import { APP_TIME_ZONE } from "@/lib/dates";
import { kv, newId, tables, withUserLock, type KVOp } from "@/lib/db";
import type { CaptureDevice } from "@/lib/db/schema";
import { ApiError, parseOrThrow } from "@/server/api";
import { tr } from "@/server/i18n";
import { DEVICE_NAME_MAX, MAX_CAPTURE_DEVICES } from "./limits";
import type { CaptureDeviceDTO } from "./types";

/**
 * Móviles que apuntan pagos y su código de acceso.
 *
 *  - Un código por móvil: 256 bits al azar, enseñado una sola vez. Aquí solo se guarda su hash.
 *  - `capture:<hash>` dice de quién es. Manda la fila del móvil: un puntero que quedara suelto no abre nada.
 *  - Solo sirve para dejar pagos en la bandeja (`receive.ts`): no inicia sesión ni lee nada.
 */

/** Lo que guarda `capture:<hash>`. */
interface TokenPointer {
  userId: string;
  deviceId: string;
}

const HEADER_RE = /^Bearer ([A-Za-z0-9_-]{43})$/i;

const tokenKey = (tokenHash: string) => `capture:${tokenHash}`;

const removeOps = (device: CaptureDevice): KVOp[] => [
  { op: "del", key: tokenKey(device.tokenHash) },
  tables.captureDevices.deleteOp(device.userId, device.id),
];

/** El móvil para la pantalla: sin el hash de su código. */
export const toDeviceDTO = ({ id, name, platform, createdAt, lastUsedAt }: CaptureDevice): CaptureDeviceDTO => ({ id, name, platform, createdAt, lastUsedAt });

const deviceSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, { error: () => tr("Ponle un nombre.", "Give it a name.") })
    .max(DEVICE_NAME_MAX, { error: () => tr(`Máximo ${DEVICE_NAME_MAX} caracteres.`, `${DEVICE_NAME_MAX} characters maximum.`) }),
  platform: z.enum(["android", "iphone"]),
  timeZone: z.string().max(64).nullish(),
});

/** Conecta un móvil. `token` no se puede volver a consultar. */
export async function createCaptureDevice(userId: string, input: unknown): Promise<{ device: CaptureDeviceDTO; token: string }> {
  const { name, platform, timeZone } = parseOrThrow(deviceSchema, input);
  return withUserLock(userId, "herramientas", async () => {
    if ((await tables.captureDevices.count(userId)) >= MAX_CAPTURE_DEVICES) {
      throw new ApiError(409, tr(`Puedes conectar hasta ${MAX_CAPTURE_DEVICES} móviles. Quita uno que ya no uses.`, `You can connect up to ${MAX_CAPTURE_DEVICES} phones. Remove one you no longer use.`));
    }
    const token = randomBytes(32).toString("base64url");
    const device: CaptureDevice = {
      id: newId(),
      userId,
      name,
      platform,
      tokenHash: hashToken(token),
      timeZone: knownTimeZone(timeZone) ?? APP_TIME_ZONE,
      createdAt: Date.now(),
      lastUsedAt: null,
    };
    await kv.atomic([
      tables.captureDevices.putOp(userId, device),
      { op: "set", key: tokenKey(device.tokenHash), value: { userId, deviceId: device.id } satisfies TokenPointer },
    ]);
    return { device: toDeviceDTO(device), token };
  });
}

/** Retira un móvil: su código deja de valer al momento. Los pagos que ya había dejado siguen en la bandeja. */
export async function removeCaptureDevice(userId: string, id: unknown): Promise<void> {
  const deviceId = parseOrThrow(z.string().min(1).max(64), id);
  await withUserLock(userId, "herramientas", async () => {
    const device = await tables.captureDevices.get(userId, deviceId);
    if (device) await kv.atomic(removeOps(device));
  });
}

/** Sin código, con uno inventado o con uno retirado se responde siempre lo mismo. */
export const unauthorized = () => new ApiError(401, tr("Código de acceso no válido.", "Invalid access code."));

/** El móvil que manda la petición, según su cabecera `Authorization`. Lanza 401 si no es ninguno. */
export async function authenticateDevice(authorization: string | null): Promise<CaptureDevice> {
  const token = HEADER_RE.exec(authorization?.trim() ?? "")?.[1];
  if (!token) throw unauthorized();
  const tokenHash = hashToken(token);
  const pointer = await kv.get<TokenPointer>(tokenKey(tokenHash));
  const device = pointer && (await tables.captureDevices.get(pointer.userId, pointer.deviceId));
  if (device?.tokenHash !== tokenHash) throw unauthorized();
  return device;
}

/** Al restablecer la contraseña. Los pagos que ya habían dejado siguen en la bandeja. */
export const removeAllCaptureDevices = (userId: string): Promise<void> => withUserLock(userId, "herramientas", () => purgeCaptureTokens(userId));

/** Baja de la persona: suelta los códigos, que están FUERA de sus claves. */
export async function purgeCaptureTokens(userId: string): Promise<void> {
  const ops = (await tables.captureDevices.all(userId)).flatMap(removeOps);
  if (ops.length > 0) await kv.atomic(ops);
}
