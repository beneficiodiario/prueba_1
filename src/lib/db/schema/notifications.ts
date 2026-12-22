/** Avisos push: qué dispositivos los reciben y qué se ha enviado ya. */

export type NotificationType = "recurring" | "shared" | "budgets" | "summary" | "reminder" | "investor" | "news";

interface PushDeviceBase {
  /** Huella de la dirección de envío (ver `deviceIdOf`): la misma en el servidor y en el dispositivo. */
  id: string;
  userId: string;
  /** "Chrome en Windows", "App de Android"… */
  label: string;
  /** Idioma de los avisos en este dispositivo. */
  lang: "es" | "en";
  createdAt: number;
}

export interface WebPushDevice extends PushDeviceBase {
  channel: "web";
  /** Dirección que da el servicio de avisos del navegador, y las claves con las que se cifra el texto. */
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface AndroidPushDevice extends PushDeviceBase {
  channel: "android";
  /** Token de Firebase Cloud Messaging. */
  token: string;
}

export type PushDevice = WebPushDevice | AndroidPushDevice;

/** Lo que ya se ha avisado, para no repetirlo. */
export interface PushState {
  /** Último día ("YYYY-MM-DD") con la revisión diaria hecha. */
  lastDay?: string;
  /** Nivel avisado de cada categoría este mes: 1 = cerca del límite, 2 = superado. */
  budgets?: { month: string; levels: Record<string, 1 | 2> };
  /** Último mes ("YYYY-MM") cuyo resumen se ha enviado. */
  summaryMonth?: string;
  /** Recordatorios enviados desde lo último que se apuntó, y el día en que se contaba y el del último envío ("YYYY-MM-DD"). */
  reminders?: { since: string; count: number; sentOn: string };
}
