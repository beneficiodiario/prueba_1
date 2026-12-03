import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV !== "production";

/**
 * Política de seguridad de contenidos.
 * - 'wasm-unsafe-eval' y blob: son necesarios para el OCR en el dispositivo (Tesseract WASM + worker).
 * - No se permite ningún origen de terceros para scripts.
 */
const csp = [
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

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(), payment=(), usb=()" },
  // HSTS solo en producción: en desarrollo (http://localhost, o https://localhost con certificado
  // local) fijaría HTTPS para localhost y sus subdominios en el navegador durante dos años.
  ...(isDev ? [] : [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" }]),
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  // Ninguna respuesta (fotos de tickets, exportaciones, API) se puede incrustar desde otro origen.
  { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
];

const nextConfig: NextConfig = {
  // Modelo de render clásico: las páginas que leen cookies son dinámicas por petición.
  cacheComponents: false,
  poweredByHeader: false,
  reactStrictMode: true,
  // Paquetes con binarios nativos: se cargan desde node_modules en el servidor.
  serverExternalPackages: ["sharp"],
  // Las imágenes para compartir del perfil y de la invitación se generan en cada visita y leen
  // la fuente y el logo de disco: hay que incluirlos a mano en la función desplegada (el rastreo
  // automático no detecta la fuente, y sin ella la imagen responde 500 en Vercel).
  outputFileTracingIncludes: Object.fromEntries(
    ["/u/**", "/r/**"].map((routes) => [
      routes,
      ["./node_modules/@fontsource/outfit/files/outfit-latin-{500,800}-normal.woff", "./public/brand/logo-bd.png"],
    ]),
  ),
  experimental: {
    serverActions: { bodySizeLimit: "8mb" },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // El logo, los iconos y las imágenes para compartir son públicos: redes sociales y
      // clientes de correo tienen que poder mostrarlos desde otro origen.
      // Igual la foto de un perfil PÚBLICO (la ruta ya responde 404 si el perfil es privado).
      ...[
        "/brand/:path*",
        "/icons/:path*",
        "/opengraph-image",
        "/twitter-image",
        "/api/public/avatar/:handle",
        // Imágenes para compartir del perfil público y de la invitación.
        "/u/:handle/opengraph-image",
        "/u/:handle/twitter-image",
        "/r/:code/opengraph-image",
        "/r/:code/twitter-image",
      ].map((source) => ({
        source,
        headers: [{ key: "Cross-Origin-Resource-Policy", value: "cross-origin" }],
      })),
      {
        source: "/sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
      {
        source: "/tesseract/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
    ];
  },
};

export default nextConfig;
