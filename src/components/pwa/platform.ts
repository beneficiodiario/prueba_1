/**
 * Detección de plataforma para la instalación de la app (funciones puras, sin `window`).
 * Probadas en platform.test.ts.
 */

/** Marca que la carcasa nativa de Capacitor añade al user agent (capacitor.config.ts → appendUserAgent). */
export const NATIVE_UA_MARKER = "ControlDiarioApp";

export interface PlatformInfo {
  /** iPhone, iPad o iPod (incluido iPadOS, que se presenta como Mac). */
  ios: boolean;
  android: boolean;
  /** Safari de iOS: el único navegador donde se explica "Compartir → Añadir a pantalla de inicio". */
  iosSafari: boolean;
  /** Navegador integrado de otra app (Instagram, Facebook, TikTok…): no permite instalar. */
  inAppBrowser: boolean;
  /** Dentro de la app nativa de ControlDiario (Capacitor). */
  nativeShell: boolean;
  mobile: boolean;
}

const IN_APP = /FBAN|FBAV|FB_IAB|Instagram|Line\/|MicroMessenger|TikTok|musical_ly|Snapchat|Twitter|LinkedInApp|Pinterest|GSA\//i;

/**
 * @param ua `navigator.userAgent`
 * @param maxTouchPoints `navigator.maxTouchPoints` (para distinguir iPadOS de un Mac)
 */
export function detectPlatform(ua: string, maxTouchPoints = 0): PlatformInfo {
  const iPadOS = /Macintosh/.test(ua) && maxTouchPoints > 1;
  const ios = /iPhone|iPad|iPod/.test(ua) || iPadOS;
  const android = /Android/i.test(ua);
  const nativeShell = ua.includes(NATIVE_UA_MARKER);
  const inAppBrowser = IN_APP.test(ua);
  const otherIosBrowser = /CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|YaBrowser|DuckDuckGo|Brave/i.test(ua);
  const iosSafari = ios && /Safari\//.test(ua) && /Version\//.test(ua) && !otherIosBrowser && !inAppBrowser && !nativeShell;
  const mobile = ios || android || /Mobi/i.test(ua);
  return { ios, android, iosSafari, inAppBrowser, nativeShell, mobile };
}

/** ¿Debe registrarse el service worker? Solo en producción (o forzado) y en contexto seguro. */
export function shouldRegisterServiceWorker(opts: {
  nodeEnv: string | undefined;
  enableFlag: string | undefined;
  supported: boolean;
  secureContext: boolean;
}): boolean {
  if (!opts.supported || !opts.secureContext) return false;
  return opts.nodeEnv === "production" || opts.enableFlag === "1";
}
