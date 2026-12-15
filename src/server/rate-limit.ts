import { tr } from "@/server/i18n";
import "server-only";
import { kv } from "@/lib/kv";
import { ApiError } from "./api";

export interface RateLimitOptions {
  limit: number;
  windowMs: number;
  /**
   * true (por defecto): el contador vive en Redis y vale para todas las instancias del
   * servidor (imprescindible en funciones sin servidor). false: contador en memoria de
   * este proceso, sin coste, para límites holgados de peticiones muy frecuentes.
   */
  shared?: boolean;
}

export interface RateLimitResult {
  ok: boolean;
  retryAfterSec: number;
}

const local = new Map<string, { count: number; resetAt: number }>();

function localLimit(key: string, opts: RateLimitOptions): RateLimitResult {
  const now = Date.now();
  const bucket = local.get(key);
  if (!bucket || bucket.resetAt <= now) {
    local.set(key, { count: 1, resetAt: now + opts.windowMs });
    if (local.size > 5000) {
      for (const [k, b] of local) if (b.resetAt <= now) local.delete(k);
    }
    return { ok: true, retryAfterSec: 0 };
  }
  bucket.count += 1;
  if (bucket.count > opts.limit) return { ok: false, retryAfterSec: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)) };
  return { ok: true, retryAfterSec: 0 };
}

/**
 * Límite de uso por ventana fija. Con `shared` usa un contador atómico en Redis
 * (una sola orden); si Redis no responde, cae al contador local en vez de bloquear
 * a todo el mundo.
 */
export async function rateLimit(key: string, opts: RateLimitOptions): Promise<RateLimitResult> {
  if (opts.shared === false) return localLimit(key, opts);
  const windowSec = Math.max(1, Math.ceil(opts.windowMs / 1000));
  const bucket = Math.floor(Date.now() / (windowSec * 1000));
  try {
    const count = await kv.incr(`rl:${key}:${bucket}`, { ex: windowSec + 5 });
    if (count > opts.limit) {
      const resetAt = (bucket + 1) * windowSec * 1000;
      return { ok: false, retryAfterSec: Math.max(1, Math.ceil((resetAt - Date.now()) / 1000)) };
    }
    return { ok: true, retryAfterSec: 0 };
  } catch {
    return localLimit(key, opts);
  }
}

/** Lanza ApiError(429) si se supera el límite. ¡Hay que esperarla con `await`! */
export async function assertRateLimit(key: string, opts: RateLimitOptions): Promise<void> {
  const result = await rateLimit(key, opts);
  if (!result.ok) {
    throw new ApiError(429, tr(`Demasiadas peticiones. Espera ${result.retryAfterSec} s e inténtalo de nuevo.`, `Too many requests. Wait ${result.retryAfterSec} s and try again.`));
  }
}
