import type { CapacitorConfig } from "@capacitor/cli";
import { PRODUCTION_URL, site } from "./src/lib/site";

/**
 * Apps nativas de Velora (Android e iOS) con Capacitor.
 *
 * Velora se renderiza en el servidor (sesión, base de datos, API), así que no
 * se puede exportar como ficheros estáticos: la app nativa es una "carcasa"
 * fina que carga la web desplegada por HTTPS (`server.url`). Por defecto, la de producción
 * (app.beneficiodiario.com); el inicio de sesión es el código de 6 cifras por correo, que
 * funciona dentro del WebView sin OAuth. Un único código,
 * actualizaciones al instante sin pasar por las tiendas.
 *
 *   CAP_SERVER_URL=https://otro.dominio.com npm run cap:sync   (por defecto: https://app.beneficiodiario.com)
 *
 * Desarrollo local (solo en tu máquina, nunca para publicar):
 *   Emulador Android → CAP_SERVER_URL=http://10.0.2.2:3000
 *   Móvil en tu red  → CAP_SERVER_URL=http://192.168.1.50:3000
 * Con una URL http:// se activa `cleartext` y la depuración del WebView.
 *
 * Para cambiar el identificador de la app (p. ej. `com.tuempresa.caudal`),
 * edita `appId` ANTES de publicar por primera vez: ver docs/movil.md.
 */

function serverUrl(): string | undefined {
  const raw = process.env.CAP_SERVER_URL?.trim() || PRODUCTION_URL;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" && url.protocol !== "http:") return undefined;
    return url.origin;
  } catch {
    return undefined;
  }
}

const url = serverUrl();
const isDevServer = url?.startsWith("http://") ?? false;
const host = url ? new URL(url).host : undefined;

const config: CapacitorConfig = {
  appId: "com.beneficiodiario.controldiario",
  appName: site.name,
  // Pantalla de arranque/sin conexión empaquetada en la app (ver mobile/www).
  webDir: "mobile/www",
  backgroundColor: site.themeColor.dark,
  loggingBehavior: "debug",
  // Permite a la web saber que corre dentro de la app nativa (ver src/components/pwa/platform.ts).
  appendUserAgent: "ControlDiarioApp",
  server: {
    url,
    cleartext: isDevServer,
    androidScheme: "https",
    // Página local si el servidor no responde (sin red, servidor caído).
    errorPath: "offline.html",
    // Solo el propio dominio (y X, por si se activa algún día). El acceso social no está
    // habilitado; Google bloquea su OAuth dentro de WebViews ("disallowed_useragent"),
    // por eso no se incluye. Ver docs/movil.md.
    allowNavigation: [
      ...(host ? [host] : []),
      "x.com",
      "*.x.com",
      "twitter.com",
      "*.twitter.com",
    ],
  },
  plugins: {
    // Con la app abierta, Android no enseña los avisos salvo que se pida.
    PushNotifications: { presentationOptions: ["alert", "sound"] },
  },
  android: {
    backgroundColor: site.themeColor.dark,
    allowMixedContent: false,
    webContentsDebuggingEnabled: isDevServer,
  },
  ios: {
    backgroundColor: site.themeColor.dark,
    contentInset: "never",
    webContentsDebuggingEnabled: isDevServer,
    limitsNavigationsToAppBoundDomains: false,
  },
};

export default config;
