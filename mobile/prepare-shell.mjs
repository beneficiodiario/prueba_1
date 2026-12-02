// Prepara la carpeta web empaquetada en las apps nativas (webDir = mobile/www).
//
// - mobile/www/index.html   → pantalla de arranque (redirige al servidor configurado)
// - mobile/www/offline.html → copia de public/offline.html (server.errorPath de Capacitor)
//
// En ambas se inyecta la URL del servidor (CAP_SERVER_URL) para que "Reintentar"
// vuelva a la web desplegada. Se ejecuta antes de `cap sync` (npm run cap:sync).
// Debe coincidir con la lógica de serverUrl() en capacitor.config.ts.

import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const out = path.join(root, "mobile", "www");
// Debe coincidir con PRODUCTION_URL de src/lib/site.ts.
const DEFAULT_SERVER_URL = "https://app.beneficiodiario.com";
const MARKER = "<!-- caudal:shell-config -->";

function serverUrl() {
  const raw = process.env.CAP_SERVER_URL?.trim() || DEFAULT_SERVER_URL;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" && url.protocol !== "http:") return undefined;
    return url.origin;
  } catch {
    return undefined;
  }
}

function inject(html, url) {
  if (!html.includes(MARKER)) throw new Error("Falta el marcador " + MARKER);
  const script = url ? `<script>window.__CAUDAL_SERVER_URL__ = ${JSON.stringify(url)};</script>` : MARKER;
  return html.replace(MARKER, script);
}

const url = serverUrl();
await mkdir(out, { recursive: true });

const index = await readFile(path.join(root, "mobile", "shell", "index.html"), "utf8");
await writeFile(path.join(out, "index.html"), inject(index, url));

const offline = await readFile(path.join(root, "public", "offline.html"), "utf8");
await writeFile(path.join(out, "offline.html"), inject(offline, url));

console.log(
  url
    ? `mobile/www listo → ${url}`
    : "mobile/www listo SIN servidor: la URL de CAP_SERVER_URL no es válida.",
);
