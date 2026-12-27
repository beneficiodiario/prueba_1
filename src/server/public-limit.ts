/**
 * Límite por IP de las páginas públicas sin sesión (`/u/*`, `/r/*` con sus imágenes para
 * compartir, `/unirse/*`, `/reparto/*` y `/api/public/*`). Vive EN MEMORIA de cada instancia: no gasta ninguna orden de
 * Redis, que es justo lo que protege (y la CPU de pintar páginas e imágenes). Lo aplica
 * `src/proxy.ts` antes de llegar a la página. Módulo puro (sin "server-only": vale en el proxy).
 *
 * 120 peticiones por minuto e IP: una visita normal son 1-4 (página, foto y alguna cuenta) y la vista
 * previa de una red social, 2-3 (página e imagen). Las operadoras móviles sacan a muchas personas por
 * la misma IP, así que un perfil popular necesita ese margen; un bucle o un rastreo masivo se corta igual.
 */
export const PUBLIC_HITS_PER_MINUTE = 120;
/** Tope del enlace de un gasto dividido, venga de donde venga. Por encima del de una IP: una sola no puede dejarlo sin servicio. */
export const LINK_HITS_PER_MINUTE = 300;
const WINDOW_MS = 60_000;
/** Por encima de esto se limpian las ventanas caducadas; si aun así sobran, se vacía (nunca crece sin tope). */
const MAX_TRACKED = 10_000;

const buckets = new Map<string, { count: number; resetAt: number }>();

/** Rutas a las que se aplica. */
export function isPublicLimitedPath(pathname: string): boolean {
  return pathname.startsWith("/u/") || pathname.startsWith("/r/") || pathname.startsWith("/unirse/") || pathname.startsWith("/reparto/") || pathname.startsWith("/api/public/");
}

/** Cuenta una visita a una de esas páginas: por IP y, si es un gasto dividido, también por enlace. */
export function takePublicVisit(pathname: string, ip: string, now: number = Date.now()): { ok: boolean; retryAfterSec: number } {
  const byIp = takePublicHit(ip, now);
  return byIp.ok && pathname.startsWith("/reparto/") ? takePublicHit(pathname, now, LINK_HITS_PER_MINUTE) : byIp;
}

/** Cuenta una petición de esa IP. `ok: false` si pasa del límite (con los segundos que faltan). */
export function takePublicHit(key: string, now: number = Date.now(), limit: number = PUBLIC_HITS_PER_MINUTE): { ok: boolean; retryAfterSec: number } {
  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    if (buckets.size >= MAX_TRACKED) {
      for (const [k, b] of buckets) if (b.resetAt <= now) buckets.delete(k);
      if (buckets.size >= MAX_TRACKED) buckets.clear();
    }
    buckets.set(key, { count: 1, resetAt: now + WINDOW_MS });
    return { ok: true, retryAfterSec: 0 };
  }
  bucket.count += 1;
  if (bucket.count > limit) {
    return { ok: false, retryAfterSec: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)) };
  }
  return { ok: true, retryAfterSec: 0 };
}

/** Solo tests. */
export function resetPublicLimit(): void {
  buckets.clear();
}
