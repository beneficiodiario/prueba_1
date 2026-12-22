import "server-only";
import { after } from "next/server";
import { sendNotification, WebPushError } from "web-push";
import { tables } from "@/lib/db";
import type { NotificationType, PushDevice, WebPushDevice } from "@/lib/db/schema";
import type { Lang } from "@/lib/i18n";
import { describeError } from "@/server/api";
import { getUserSettings } from "@/server/settings";
import { firebaseAccount, pushEnabled, vapidKeys } from "./config";
import { removeDevices } from "./devices";
import { sendAndroid } from "./fcm";
import type { PushMessage } from "./messages";

/** `gone`: el dispositivo ya no existe y hay que olvidarlo. `off`: el servidor no tiene las claves de ese canal. */
export type Delivery = "sent" | "gone" | "off";

export interface SendTotals {
  sent: number;
  failed: number;
}

const DAY_SECONDS = 24 * 60 * 60;

async function sendWeb({ endpoint, p256dh, auth }: WebPushDevice, message: PushMessage): Promise<Delivery> {
  const keys = vapidKeys();
  if (!keys) return "off";
  try {
    // Va cifrado con las claves del dispositivo: el servicio de avisos del navegador no puede leerlo.
    await sendNotification({ endpoint, keys: { p256dh, auth } }, JSON.stringify(message), { vapidDetails: keys, TTL: DAY_SECONDS, timeout: 10_000 });
    return "sent";
  } catch (error) {
    if (error instanceof WebPushError) {
      if (error.statusCode === 404 || error.statusCode === 410) return "gone";
      throw new Error(`El servicio de avisos ${new URL(endpoint).hostname} respondió HTTP ${error.statusCode}`);
    }
    throw error;
  }
}

function deliver(device: PushDevice, message: PushMessage): Promise<Delivery> {
  if (device.channel === "web") return sendWeb(device, message);
  const account = firebaseAccount();
  return account ? sendAndroid(device, message, account) : Promise.resolve("off");
}

/** Manda un aviso a esos dispositivos de una cuenta y olvida los que ya no existen. No lanza: un aviso perdido no rompe nada. */
export async function sendToDevices(userId: string, devices: PushDevice[], messageFor: (lang: Lang) => PushMessage): Promise<SendTotals> {
  const results = await Promise.allSettled(devices.map((d) => deliver(d, messageFor(d.lang))));
  const gone = devices.filter((_, i) => {
    const r = results[i];
    return r.status === "fulfilled" && r.value === "gone";
  });
  const errors = results.flatMap((r) => (r.status === "rejected" ? [r.reason as unknown] : []));
  for (const error of errors) console.error("[avisos] no se pudo enviar:", describeError(error));
  if (gone.length > 0) await removeDevices(userId, gone.map((d) => d.id)).catch((error: unknown) => console.error("[avisos] no se pudo retirar un dispositivo:", describeError(error)));
  return { sent: results.filter((r) => r.status === "fulfilled" && r.value === "sent").length, failed: errors.length };
}

/** Manda un aviso a los dispositivos de una persona, salvo que haya apagado ese tipo. */
export async function notifyUser(
  userId: string,
  type: NotificationType,
  messageFor: (lang: Lang) => PushMessage,
  only: (device: PushDevice) => boolean = () => true,
): Promise<SendTotals> {
  const [devices, settings] = await Promise.all([tables.pushDevices.all(userId), getUserSettings(userId)]);
  if (settings.mutedNotifications?.includes(type)) return { sent: 0, failed: 0 };
  return sendToDevices(userId, devices.filter(only), messageFor);
}

/** Avisa cuando ya se ha respondido a quien hizo el cambio: ni le hace esperar ni puede estropearle nada. */
export function notifyLater(task: () => Promise<unknown>): void {
  if (!pushEnabled()) return;
  const run = () => task().then(() => undefined, (error: unknown) => console.error("[avisos]", describeError(error)));
  try {
    after(run);
  } catch {
    // Fuera de una petición (pruebas, scripts) no hay respuesta que esperar.
    void run();
  }
}
