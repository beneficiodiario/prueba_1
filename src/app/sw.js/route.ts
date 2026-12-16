import { readFileSync } from "node:fs";
import path from "node:path";
import { stampServiceWorker } from "@/components/pwa/sw-source";

// Se genera una sola vez, al compilar: si cambiara entre peticiones, la app avisaría sin parar.
export const dynamic = "force-static";

/** Service worker. Las cabeceras (tipo, sin caché, ámbito) están en next.config.ts. */
export function GET(): Response {
  const source = readFileSync(path.join(process.cwd(), "src/components/pwa/sw.js"), "utf8");
  return new Response(stampServiceWorker(source, process.env.VERCEL_GIT_COMMIT_SHA), {
    headers: { "Content-Type": "application/javascript; charset=utf-8" },
  });
}
