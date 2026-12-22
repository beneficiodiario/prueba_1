const isDev = process.env.NODE_ENV !== "production";

/**
 * Política de seguridad de contenidos de toda la app: ningún origen de terceros para scripts.
 * 'wasm-unsafe-eval' y blob: son necesarios para el OCR en el dispositivo (Tesseract WASM + worker).
 */
export const APP_CSP = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'${isDev ? " 'unsafe-eval'" : ""} blob:`,
  "worker-src 'self' blob:",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  `connect-src 'self' data: blob:${isDev ? " ws: wss:" : ""}`,
  "media-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self' https://accounts.google.com https://x.com https://twitter.com",
  "frame-ancestors 'none'",
].join("; ");

/**
 * Política de una guía que muestra anuncios. Es la única que admite el código de AdSense: con
 * nonce y 'strict-dynamic', porque Google cambia de dominios y no admite listas de orígenes
 * (https://support.google.com/adsense/answer/16283098). No la uses en ninguna otra página.
 */
export const adsCsp = (nonce: string): string =>
  [
    `script-src 'nonce-${nonce}' 'unsafe-inline' 'unsafe-eval' 'strict-dynamic' https: http:`,
    "object-src 'none'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
  ].join("; ");
