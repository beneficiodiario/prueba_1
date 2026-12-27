import { isNativeShell } from "@/components/pwa/hooks";
import { detectPlatform } from "@/components/pwa/platform";
import { removeCaptureDeviceAction } from "./actions";

/**
 * Puente con la app de Android (`PhonePaymentsPlugin.java`), que lee los avisos de pago y los envía ella sola.
 * La web se actualiza al momento y la app instalada no: hay que contar con que no traiga esta parte.
 */

/** Igual que en `PhonePaymentsPlugin.java`. */
const PLUGIN = "PhonePayments";

export interface PhoneStatus {
  /** Móvil conectado cuyo código guarda este teléfono; null = apagado. */
  deviceId: string | null;
  /** Huella de la cuenta que lo activó (`accountTagOf`). */
  account: string | null;
  /** ¿Tiene el permiso de Android para leer notificaciones? */
  access: boolean;
  /** Pagos que esperan a tener conexión. */
  queued: number;
  /** Avisos de Google Wallet que no se han sabido leer, o que el servidor no ha admitido, desde que se activó. */
  unread: number;
}

interface PhonePaymentsPlugin {
  status(): Promise<PhoneStatus>;
  /** Guarda el código cifrado y enciende la lectura de avisos. */
  enable(options: { token: string; deviceId: string; account: string }): Promise<void>;
  /** Apaga la lectura y borra el código y lo que quede por enviar. */
  disable(): Promise<void>;
  /** Abre los ajustes de Android donde se da el permiso. */
  openAccessSettings(): Promise<void>;
}

/**
 * - `app`: la app de Android con esta parte.
 * - `update-app`: la app de Android, pero anterior.
 * - `android` / `iphone` / `other`: un navegador.
 */
export type PhoneKind = "app" | "update-app" | "android" | "iphone" | "other";

let cached: Promise<PhonePaymentsPlugin | null> | null = null;

async function loadPlugin(): Promise<PhonePaymentsPlugin | null> {
  if (!isNativeShell()) return null;
  const { Capacitor, registerPlugin } = await import("@capacitor/core");
  if (Capacitor.getPlatform() !== "android" || !Capacitor.isPluginAvailable(PLUGIN)) return null;
  const plugin = registerPlugin<PhonePaymentsPlugin>(PLUGIN);
  // No se devuelve el plugin tal cual: es un Proxy y `await` lo tomaría por una promesa.
  return {
    status: () => plugin.status(),
    enable: (options) => plugin.enable(options),
    disable: () => plugin.disable(),
    openAccessSettings: () => plugin.openAccessSettings(),
  };
}

/** El plugin, o null fuera de la app o si es de una versión anterior. */
export const phonePlugin = (): Promise<PhonePaymentsPlugin | null> =>
  (cached ??= loadPlugin().catch((error: unknown) => {
    // Un trozo de la web que no se pudo descargar: la próxima vez se vuelve a intentar.
    cached = null;
    throw error;
  }));

export async function detectPhone(): Promise<PhoneKind> {
  const platform = detectPlatform(navigator.userAgent, navigator.maxTouchPoints ?? 0);
  if (platform.android && isNativeShell()) return (await phonePlugin()) ? "app" : "update-app";
  return platform.ios ? "iphone" : platform.android ? "android" : "other";
}

/** Modelo que dice el navegador de un Android, para proponer un nombre. Null si no lo dice («K» en Chrome). */
export function androidModel(ua: string): string | null {
  const model = /Android [^;)]+; ([^;)]+?)(?: Build\/[^;)]*)?(?:; wv)?\)/.exec(ua)?.[1].trim();
  return model && model.length > 1 ? model : null;
}

/** Al abrir la app: si ha entrado otra persona, este móvil deja de mandar pagos a la cuenta anterior. */
export async function syncPhone(account: string): Promise<void> {
  const plugin = await phonePlugin();
  const status = await plugin?.status();
  if (plugin && status?.deviceId && status.account !== account) await plugin.disable();
}

/** Apaga la lectura de avisos en este móvil, sin tocar el servidor. */
export async function forgetPhone(): Promise<void> {
  await (await phonePlugin())?.disable();
}

/** Antes de cerrar sesión: este móvil deja de mandar pagos a esta cuenta. Nunca impide salir ni lo retrasa mucho. */
export async function releasePhone(): Promise<void> {
  const release = async () => {
    const plugin = await phonePlugin();
    const deviceId = (await plugin?.status())?.deviceId;
    if (plugin && deviceId) await Promise.allSettled([removeCaptureDeviceAction(deviceId), plugin.disable()]);
  };
  await Promise.race([release().catch(() => undefined), new Promise((resolve) => setTimeout(resolve, 4000))]);
}
