import type { NotificationType } from "@/lib/db/schema";
import type { Lang } from "@/lib/i18n";
import { routes } from "@/lib/site";

/** Qué avisos hay y a dónde pueden llevar. Módulo compartido: vale en el servidor y en el dispositivo. */

export const NOTIFICATION_TYPES = ["recurring", "shared", "budgets", "summary", "reminder", "investor", "news"] as const satisfies readonly NotificationType[];

/** El de Investor llega del servidor, y solo a quien lo tiene (`investorHint` en Ajustes): esto lo descarga todo el mundo. */
export const NOTIFICATION_TEXTS: Record<Exclude<NotificationType, "investor">, { title: Record<Lang, string>; hint: Record<Lang, string> }> = {
  recurring: {
    title: { es: "Cargos recurrentes", en: "Recurring payments" },
    hint: { es: "El día antes de que se cobren.", en: "The day before they’re charged." },
  },
  shared: {
    title: { es: "Cuentas compartidas", en: "Shared accounts" },
    hint: { es: "Cuando alguien se une o apunta un movimiento.", en: "When someone joins or adds a transaction." },
  },
  budgets: {
    title: { es: "Presupuestos", en: "Budgets" },
    hint: { es: "Al llegar al 85 % y al pasarte. Se revisan cada mañana.", en: "When you reach 85% and when you go over. Checked every morning." },
  },
  summary: {
    title: { es: "Resumen del mes", en: "Monthly summary" },
    hint: { es: "El primer día del mes siguiente.", en: "On the first day of the following month." },
  },
  reminder: {
    title: { es: "Recordatorio para apuntar", en: "Reminder to add expenses" },
    hint: { es: "Tras una semana sin apuntar nada. Dos seguidos como mucho.", en: "After a week without adding anything. Two in a row at most." },
  },
  news: {
    title: { es: "Novedades de Velora", en: "Velora news" },
    hint: { es: "Versiones nuevas y avisos importantes de la app.", en: "New versions and important app notices." },
  },
};

/** Ficha de la app en Google Play: el único destino de fuera de la app. */
export const PLAY_STORE_URL = "https://play.google.com/store/apps/details?id=com.beneficiodiario.controldiario";

/** Pantallas que puede abrir un aviso de los administradores. */
export const NEWS_TARGETS = [
  { id: "inicio", url: routes.app, label: "Inicio" },
  { id: "movimientos", url: routes.transactions, label: "Movimientos" },
  { id: "inversiones", url: routes.investments, label: "Inversiones" },
  { id: "carteras", url: routes.wallets, label: "Carteras" },
  { id: "cuentas", url: routes.accounts, label: "Cuentas" },
  { id: "plan", url: routes.plan, label: "Planes" },
  { id: "links", url: routes.links, label: "Links de interés" },
  { id: "ajustes", url: routes.settings, label: "Ajustes" },
  { id: "play", url: PLAY_STORE_URL, label: "Ficha en Google Play" },
] as const;

export const NEWS_PATH = `${routes.settings}/avisos`;
export const NEWS_TITLE_MAX = 60;
export const NEWS_BODY_MAX = 160;

export type NewsAudience = "all" | "web" | "android";

/** Lo que recuerda el dispositivo (localStorage): su id, la huella de la cuenta y el idioma de sus avisos. */
export const PUSH_STORAGE_KEY = "velora:avisos";

/** Con qué puede avisar este servidor. `web` es la clave pública que pide el navegador. */
export interface PushChannels {
  web: string | null;
  android: boolean;
}

/** Lo que manda un dispositivo para recibir avisos. */
export type DeviceTarget = { channel: "web"; endpoint: string; p256dh: string; auth: string } | { channel: "android"; token: string };
