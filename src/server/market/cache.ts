import "server-only";
import { kv, type KVOp } from "@/lib/db";

/**
 * Caché de precios en Redis (claves globales `pc:<clave>`, con caducidad nativa) y
 * política "fresco o caducado": si el dato está dentro del TTL se devuelve; si no,
 * se consulta al proveedor y, si este falla, se sirve el último valor guardado
 * marcado como `stale`.
 *
 * Dos tiempos distintos por entrada:
 *  - frescura (`ttlMs`, TTL.*): cuánto vale sin volver a preguntar al proveedor;
 *  - conservación en Redis (`retentionSeconds`): bastante más larga, para poder
 *    servir el dato caducado cuando el proveedor cae. Lo "definitivo" (cierres
 *    pasados, tipos de cambio históricos) se guarda 400 días, no para siempre, para
 *    que la base de 250 MB no se llene de datos que nadie consulta.
 *
 * Delante de Redis hay una memoria pequeña por proceso (unos segundos) para no releer
 * la misma clave en peticiones seguidas de la misma instancia. Solo se usa cuando su
 * copia sigue fresca para quien pregunta: la corrección nunca depende de ella.
 */

export const TTL = {
  quote: 60_000,
  fxLatest: 60 * 60_000,
  series: 6 * 60 * 60_000,
  seriesLong: 12 * 60 * 60_000,
  splits: 24 * 60 * 60_000,
  forever: Number.POSITIVE_INFINITY,
} as const;

const DAY_S = 24 * 60 * 60;
/** Conservación mínima de cualquier entrada (para servirla caducada si el proveedor cae). */
export const MIN_RETENTION_S = 7 * DAY_S;
/** Conservación de lo "definitivo" (TTL.forever). */
export const FOREVER_RETENTION_S = 400 * DAY_S;

/** Segundos que Redis conserva una entrada con frescura `ttlMs`: ≥ 7 días y ≥ 10 × TTL, ≤ 400 días. */
export function retentionSeconds(ttlMs: number): number {
  if (!Number.isFinite(ttlMs)) return FOREVER_RETENTION_S;
  return Math.min(FOREVER_RETENTION_S, Math.max(MIN_RETENTION_S, Math.ceil((ttlMs * 10) / 1000)));
}

export const CACHE_PREFIX = "pc:";

export interface CacheEntry {
  price: number;
  currency: string;
  meta: Record<string, unknown> | null;
  fetchedAt: number;
}

export type CacheWriteEntry = Omit<CacheEntry, "fetchedAt"> & { fetchedAt?: number };

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function toEntry(raw: unknown): CacheEntry | null {
  if (!isRecord(raw)) return null;
  const { price, currency, meta, fetchedAt } = raw;
  if (typeof price !== "number" || typeof currency !== "string" || typeof fetchedAt !== "number") return null;
  return { price, currency, meta: isRecord(meta) ? meta : null, fetchedAt };
}

// ───────────── memoria por proceso ─────────────

/** Vida máxima de una copia en memoria: suficiente para varias peticiones seguidas. */
const MEMO_MS = 10_000;
/** Las series largas no se guardan en memoria (pesan y casi nunca se repiten). */
const MEMO_MAX_POINTS = 400;

/** LRU en memoria con caducidad (búsquedas y memoria de la caché). */
export class LruCache<V> {
  private map = new Map<string, { value: V; expires: number }>();
  constructor(
    private readonly max: number,
    private readonly ttlMs: number,
  ) {}

  get(key: string, now = Date.now()): V | undefined {
    const hit = this.map.get(key);
    if (!hit) return undefined;
    if (hit.expires <= now) {
      this.map.delete(key);
      return undefined;
    }
    this.map.delete(key);
    this.map.set(key, hit);
    return hit.value;
  }

  set(key: string, value: V, now = Date.now(), ttlMs = this.ttlMs): void {
    this.map.delete(key);
    this.map.set(key, { value, expires: now + Math.min(ttlMs, this.ttlMs) });
    while (this.map.size > this.max) {
      const oldest = this.map.keys().next().value;
      if (oldest === undefined) break;
      this.map.delete(oldest);
    }
  }

  delete(key: string): void {
    this.map.delete(key);
  }

  clear(): void {
    this.map.clear();
  }
}

const memo = new LruCache<CacheEntry>(500, MEMO_MS);

function remember(key: string, entry: CacheEntry): void {
  const points = entry.meta?.points;
  if (Array.isArray(points) && points.length > MEMO_MAX_POINTS) {
    memo.delete(key);
    return;
  }
  memo.set(key, entry);
}

/** Guarda una entrada solo en la memoria del proceso (sin escribir en Redis). */
export function rememberCacheEntry(key: string, entry: CacheWriteEntry): void {
  remember(key, normalize(entry));
}

/** Vacía la memoria por proceso (tests). */
export function clearCacheMemo(): void {
  memo.clear();
}

// ───────────── lectura y escritura ─────────────

export interface CacheRead {
  key: string;
  /** Frescura que exige quien lee: la copia en memoria solo vale si sigue fresca. Sin TTL, cualquier copia reciente. */
  ttlMs?: number;
}

/**
 * Lee varias entradas con UNA orden (`MGET`), salvo las que ya están frescas en la
 * memoria del proceso. Nunca lanza: si Redis falla, devuelve lo que haya en memoria o null.
 */
export async function readCacheMany(reads: (CacheRead | string)[], now = Date.now()): Promise<(CacheEntry | null)[]> {
  const out: (CacheEntry | null)[] = new Array(reads.length).fill(null);
  const pending: { i: number; key: string }[] = [];
  reads.forEach((r, i) => {
    const { key, ttlMs } = typeof r === "string" ? { key: r, ttlMs: undefined } : r;
    const hit = memo.get(key, now);
    if (hit && (ttlMs === undefined || now - hit.fetchedAt < ttlMs)) out[i] = hit;
    else pending.push({ i, key });
  });
  if (pending.length === 0) return out;
  const unique = [...new Set(pending.map((p) => p.key))];
  try {
    const raw = await kv.mget<unknown>(unique.map((k) => `${CACHE_PREFIX}${k}`));
    const found = new Map<string, CacheEntry>();
    unique.forEach((k, j) => {
      const entry = toEntry(raw[j]);
      if (entry) {
        found.set(k, entry);
        remember(k, entry);
      }
    });
    for (const p of pending) out[p.i] = found.get(p.key) ?? null;
  } catch {
    // Redis no responde: la caché es una optimización. Se usa la copia en memoria aunque no esté fresca.
    for (const p of pending) out[p.i] = memo.get(p.key, now) ?? null;
  }
  return out;
}

export async function readCache(key: string): Promise<CacheEntry | null> {
  return (await readCacheMany([key]))[0];
}

export interface CacheWrite {
  key: string;
  entry: CacheWriteEntry;
  /** Frescura del dato; decide cuánto lo conserva Redis. Por defecto, definitivo (400 días). */
  ttlMs?: number;
}

function normalize(entry: CacheWriteEntry): CacheEntry {
  return {
    price: Number.isFinite(entry.price) ? entry.price : 0,
    currency: entry.currency,
    meta: entry.meta ?? null,
    fetchedAt: entry.fetchedAt ?? Date.now(),
  };
}

/**
 * Guarda varias entradas en UNA petición (`MULTI/EXEC` con un `SET … EX` por clave;
 * una sola entrada → un `SET`). Nunca lanza: la caché no debe romper la respuesta.
 */
export async function writeCacheMany(writes: CacheWrite[]): Promise<void> {
  const byKey = new Map<string, CacheWrite>();
  for (const w of writes) byKey.set(w.key, w);
  if (byKey.size === 0) return;
  const ops: KVOp[] = [];
  for (const w of byKey.values()) {
    const entry = normalize(w.entry);
    remember(w.key, entry);
    ops.push({ op: "set", key: `${CACHE_PREFIX}${w.key}`, value: entry, ex: retentionSeconds(w.ttlMs ?? TTL.forever) });
  }
  try {
    if (ops.length === 1) {
      const [op] = ops;
      if (op.op === "set") await kv.set(op.key, op.value, { ex: op.ex });
    } else {
      await kv.atomic(ops);
    }
  } catch {
    // La caché es una optimización: un fallo al escribir no debe romper la respuesta.
  }
}

export async function writeCache(key: string, entry: CacheWriteEntry, ttlMs: number = TTL.forever): Promise<void> {
  await writeCacheMany([{ key, entry, ttlMs }]);
}

export interface CachedResult<T> {
  value: T;
  fetchedAt: number;
  stale: boolean;
}

/** Valor fresco de una entrada (o null si no hay, no se entiende o ya caducó). */
export function freshFrom<T>(hit: CacheEntry | null, ttlMs: number, decode: (e: CacheEntry) => T | null, now: number): T | null {
  if (!hit || !(now - hit.fetchedAt < ttlMs)) return null;
  return decode(hit);
}

/** Valor caducado de respaldo (cuando el proveedor no ha respondido). */
export function staleFrom<T>(hit: CacheEntry | null, decode: (e: CacheEntry) => T | null): CachedResult<T> | null {
  if (!hit) return null;
  const value = decode(hit);
  return value === null ? null : { value, fetchedAt: hit.fetchedAt, stale: true };
}

/**
 * Lee `key`; si está fresca la devuelve. Si no, llama a `fetcher` (que debe lanzar
 * en caso de error o devolver null si el dato no existe), guarda y devuelve.
 * Ante un error del proveedor devuelve el valor caducado con `stale: true`, o null.
 * Coste: 1 lectura y, solo si se refresca, 1 escritura.
 */
export async function cached<T>(opts: {
  key: string;
  ttlMs: number;
  fetcher: () => Promise<T | null>;
  encode: (value: T) => Omit<CacheEntry, "fetchedAt">;
  decode: (entry: CacheEntry) => T | null;
  now?: number;
}): Promise<CachedResult<T> | null> {
  const now = opts.now ?? Date.now();
  const [hit] = await readCacheMany([{ key: opts.key, ttlMs: opts.ttlMs }], now);
  const fresh = freshFrom(hit, opts.ttlMs, opts.decode, now);
  if (fresh !== null && hit) return { value: fresh, fetchedAt: hit.fetchedAt, stale: false };
  try {
    const value = await opts.fetcher();
    if (value !== null) {
      await writeCache(opts.key, { ...opts.encode(value), fetchedAt: now }, opts.ttlMs);
      return { value, fetchedAt: now, stale: false };
    }
  } catch {
    // Proveedor caído: se intenta servir lo último que haya.
  }
  return staleFrom(hit, opts.decode);
}
