import { routes } from "@/lib/site";

/** A dónde pueden llevar los avisos y qué se intercambia con el dispositivo. Módulo compartido: vale en el servidor y en el dispositivo. */

/** Ficha de la app en Google Play: el único destino de fuera de la app. */
export const PLAY_STORE_URL = "https://play.google.com/store/apps/details?id=com.beneficiodiario.controldiario";

/** Pantallas que puede abrir un aviso de los administradores. */
export const NEWS_TARGETS = [
  { id: "inicio", url: routes.app, label: "Inicio" },
  { id: "movimientos", url: routes.transactions, label: "Movimientos" },
  { id: "inversiones", url: routes.investments, label: "Inversiones" },
  { id: "carteras", url: routes.wallets, label: "Carteras" },
  { id: "cuentas", url: routes.accounts, label: "Cuentas" },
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

/** Qué contestó cada cuenta en este dispositivo (localStorage). Sobrevive a cerrar sesión: al volver se respeta. */
export const PUSH_ANSWER_KEY = "velora:avisos-respuesta";
/** Con «Ahora no», cuánto se tarda en volver a proponerlos. */
export const PUSH_LATER_DAYS = 30;

/** Con qué puede avisar este servidor. `web` es la clave pública que pide el navegador. */
export interface PushChannels {
  web: string | null;
  android: boolean;
}

/** Lo que manda un dispositivo para recibir avisos. */
export type DeviceTarget = { channel: "web"; endpoint: string; p256dh: string; auth: string } | { channel: "android"; token: string };
