"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { NATIVE_UA_MARKER } from "@/components/pwa/platform";
import { parseUserAgent } from "@/features/settings/user-agent";
import { tables, withUserLock } from "@/lib/db";
import type { NotificationType } from "@/lib/db/schema";
import type { ActionResult } from "@/lib/result";
import { routes } from "@/lib/site";
import { ApiError, parseOrThrow, runAction } from "@/server/api";
import { currentLang, tr } from "@/server/i18n";
import { assertRateLimit } from "@/server/rate-limit";
import { requireUser } from "@/server/session";
import { getUserSettings, updateUserSettings } from "@/server/settings";
import { sendNews, type NewsReport } from "./broadcast";
import { NOTIFICATION_TYPES } from "./catalog";
import { isPushAdmin, pushChannels } from "./config";
import { registerDevice, releaseTarget, removeDevices } from "./devices";
import { testMessage } from "./messages";
import { sendToDevices } from "./send";

const HOUR_MS = 60 * 60_000;
const idSchema = z.string().max(64);

/** Activa los avisos en el dispositivo que llama, o pone al día su dirección y su idioma. */
export async function registerDeviceAction(target: unknown): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const user = await requireUser();
    await assertRateLimit(`push:register:${user.id}`, { limit: 30, windowMs: HOUR_MS });
    const ua = (await headers()).get("user-agent") ?? "";
    const device = await registerDevice(user.id, target, {
      lang: currentLang(),
      label: ua.includes(NATIVE_UA_MARKER) ? tr("App de Velora en Android", "Velora app on Android") : parseUserAgent(ua, currentLang()).label,
    });
    if (!(device.channel === "web" ? pushChannels().web : pushChannels().android)) {
      await removeDevices(user.id, [device.id]);
      throw new ApiError(503, tr("Los avisos no están disponibles ahora mismo.", "Notifications aren’t available right now."));
    }
    revalidatePath(routes.settings);
    return { id: device.id };
  });
}

/** Quita un dispositivo de la cuenta. */
export async function removeDeviceAction(id: unknown): Promise<ActionResult<void>> {
  return runAction(async () => {
    const user = await requireUser();
    await removeDevices(user.id, [parseOrThrow(idSchema, id)]);
    revalidatePath(routes.settings);
  });
}

/** Deja de avisar en todos los dispositivos de la cuenta menos en este (`id`, o null si aquí no están activados). */
export async function removeOtherDevicesAction(id: unknown): Promise<ActionResult<void>> {
  return runAction(async () => {
    const user = await requireUser();
    const keep = parseOrThrow(idSchema.nullable(), id);
    await removeDevices(user.id, (device) => device.id !== keep);
    revalidatePath(routes.settings);
  });
}

/** Suelta este dispositivo de la cuenta que lo tuviera antes: ha entrado otra persona. */
export async function releaseDeviceAction(target: unknown): Promise<ActionResult<void>> {
  return runAction(async () => {
    const user = await requireUser();
    await assertRateLimit(`push:register:${user.id}`, { limit: 30, windowMs: HOUR_MS });
    await releaseTarget(target);
  });
}

export async function sendTestAction(id: unknown): Promise<ActionResult<void>> {
  return runAction(async () => {
    const user = await requireUser();
    await assertRateLimit(`push:test:${user.id}`, { limit: 10, windowMs: HOUR_MS });
    const device = await tables.pushDevices.get(user.id, parseOrThrow(idSchema, id));
    const { sent } = device ? await sendToDevices(user.id, [device], testMessage) : { sent: 0 };
    if (sent === 0) {
      revalidatePath(routes.settings);
      throw new ApiError(502, tr("No se ha podido enviar. Apaga los avisos en este dispositivo y vuelve a activarlos.", "It couldn’t be sent. Turn notifications off on this device and turn them on again."));
    }
  });
}

const preferenceSchema = z.object({ type: z.enum(NOTIFICATION_TYPES), enabled: z.boolean() });

/** Enciende o apaga un tipo de aviso en toda la cuenta. */
export async function setNotificationTypeAction(input: unknown): Promise<ActionResult<{ muted: NotificationType[] }>> {
  return runAction(async () => {
    const user = await requireUser();
    const { type, enabled } = parseOrThrow(preferenceSchema, input);
    // Con cerrojo: dos interruptores tocados seguidos no se pisan.
    const settings = await withUserLock(user.id, "herramientas", async () => {
      const muted = new Set((await getUserSettings(user.id)).mutedNotifications);
      if (enabled) muted.delete(type);
      else muted.add(type);
      return updateUserSettings(user.id, { mutedNotifications: [...muted] });
    });
    revalidatePath(routes.settings);
    return { muted: settings.mutedNotifications ?? [] };
  });
}

/** Aviso de los administradores a todo el mundo, o de prueba solo a sus propios dispositivos. */
export async function sendNewsAction(input: unknown, mode: "test" | "send"): Promise<ActionResult<NewsReport>> {
  return runAction(async () => {
    const user = await requireUser();
    if (!isPushAdmin(user)) throw new ApiError(403, tr("No tienes permiso para enviar avisos.", "You don’t have permission to send notifications."));
    await assertRateLimit(`push:news:${mode === "send" ? "send" : "test"}:${user.id}`, { limit: mode === "send" ? 5 : 20, windowMs: HOUR_MS });
    return sendNews(user.id, input, mode === "send" ? "send" : "test");
  });
}
