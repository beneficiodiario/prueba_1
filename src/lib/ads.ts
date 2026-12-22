import { routes } from "./site";

/**
 * Anuncios de Google AdSense: solo en las guías públicas, que son las únicas páginas con contenido
 * propio de lectura. Nunca con la sesión iniciada (el script de Google compartiría origen con los
 * datos de la cuenta), ni dentro de la app nativa (AdSense no admite un WebView sin su SDK).
 *
 * Se encienden con ADSENSE_SLOT, el número del bloque creado en AdSense. Sin él no se carga nada.
 * Antes de ponerlo: docs/adsense.md.
 */

/** Identificador público del editor: el mismo que en public/ads.txt y en beneficiodiario.com. */
export const ADSENSE_CLIENT = "ca-pub-9078026717479448";

/** Cabecera interna con la que `proxy.ts` avisa a la página de que esta visita lleva anuncios. */
export const ADS_NONCE_HEADER = "x-ads-nonce";

const GUIDE_PATHS: readonly string[] = Object.values(routes.guides);

export const isAdPath = (pathname: string): boolean => GUIDE_PATHS.includes(pathname);

/** Número del bloque de anuncios, o null si están apagados. */
export function adSlot(): string | null {
  const slot = process.env.ADSENSE_SLOT?.trim() ?? "";
  return /^\d{6,20}$/.test(slot) ? slot : null;
}
