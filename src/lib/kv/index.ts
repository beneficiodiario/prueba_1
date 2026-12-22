import "server-only";
import path from "node:path";
import { MemoryKV } from "./memory";
import { KVError, type KV, type KVOp } from "./types";
import { UpstashKV } from "./upstash";

export { KVError, type KV, type KVOp, type KVSetOptions, type KVValue } from "./types";
export { MemoryKV } from "./memory";

/**
 * Credenciales de Upstash Redis. Vercel las crea solas al conectar el almacén al
 * proyecto; con el prefijo personalizado "BD_DB" se llaman BD_DB_KV_REST_API_URL y
 * BD_DB_KV_REST_API_TOKEN. También se aceptan los nombres sin prefijo.
 */
export function upstashCredentials(env: NodeJS.ProcessEnv = process.env): { url: string; token: string } | null {
  const url = env.BD_DB_KV_REST_API_URL || env.KV_REST_API_URL || env.UPSTASH_REDIS_REST_URL;
  const token = env.BD_DB_KV_REST_API_TOKEN || env.KV_REST_API_TOKEN || env.UPSTASH_REDIS_REST_TOKEN;
  return url?.trim() && token?.trim() ? { url: url.trim(), token: token.trim() } : null;
}

export type KVDriver = "upstash" | "file" | "memory";

export function resolveDriver(env: NodeJS.ProcessEnv = process.env): KVDriver {
  const forced = env.KV_DRIVER?.trim().toLowerCase();
  if (forced === "upstash" || forced === "file" || forced === "memory") return forced;
  return upstashCredentials(env) ? "upstash" : "file";
}

/**
 * Prefijo de todas las claves: separa entornos que comparten la misma base (p. ej. local y producción).
 * `KV_PREFIX` manda siempre. Sin él, las vistas previas de Vercel (VERCEL_ENV=preview), que
 * reciben las mismas credenciales que producción, usan `caudal:preview` para no tocar sus datos.
 */
export function resolvePrefix(env: NodeJS.ProcessEnv = process.env): string {
  const fallback = env.VERCEL_ENV?.trim().toLowerCase() === "preview" ? "caudal:preview" : "caudal";
  const raw = (env.KV_PREFIX ?? fallback).trim().replace(/:+$/, "");
  return `${raw || fallback}:`;
}

function createBase(): KV {
  const driver = resolveDriver();
  if (driver === "upstash") {
    const credentials = upstashCredentials();
    if (!credentials) {
      throw new KVError(
        "Falta la conexión con la base de datos: define BD_DB_KV_REST_API_URL y BD_DB_KV_REST_API_TOKEN (Upstash Redis).",
        "config",
      );
    }
    return new UpstashKV(credentials.url, credentials.token);
  }
  if (driver === "memory") return new MemoryKV();
  if (process.env.VERCEL) {
    throw new KVError(
      "En Vercel no hay disco persistente: conecta el almacén Upstash Redis al proyecto (variables BD_DB_KV_REST_API_URL y BD_DB_KV_REST_API_TOKEN).",
      "config",
    );
  }
  return new MemoryKV(path.resolve(/*turbopackIgnore: true*/ process.cwd(), process.env.KV_FILE?.trim() || "./data/kv.json"));
}

/** Envuelve un almacén anteponiendo el prefijo a todas las claves. */
export function withPrefix(base: KV, prefix: string): KV {
  const k = (key: string) => `${prefix}${key}`;
  const op = (o: KVOp): KVOp => ({ ...o, key: k(o.key) });
  return {
    driver: base.driver,
    get: (key) => base.get(k(key)),
    mget: (keys) => base.mget(keys.map(k)),
    set: (key, value, opts) => base.set(k(key), value, opts),
    getdel: (key) => base.getdel(k(key)),
    del: (...keys) => base.del(...keys.map(k)),
    exists: (key) => base.exists(k(key)),
    expire: (key, seconds) => base.expire(k(key), seconds),
    incr: (key, opts) => base.incr(k(key), opts),
    incrby: (key, by, opts) => base.incrby(k(key), by, opts),
    compareAndDelete: (key, expected) => base.compareAndDelete(k(key), expected),
    hget: (key, field) => base.hget(k(key), field),
    hmget: (key, fields) => base.hmget(k(key), fields),
    hgetall: (key) => base.hgetall(k(key)),
    hvals: (key) => base.hvals(k(key)),
    hkeys: (key) => base.hkeys(k(key)),
    hlen: (key) => base.hlen(k(key)),
    hset: (key, entries) => base.hset(k(key), entries),
    hsetnx: (key, field, value) => base.hsetnx(k(key), field, value),
    hsetIfExists: (key, field, value) => base.hsetIfExists(k(key), field, value),
    hdel: (key, ...fields) => base.hdel(k(key), ...fields),
    hincrby: (key, field, by) => base.hincrby(k(key), field, by),
    sadd: (key, ...members) => base.sadd(k(key), ...members),
    srem: (key, ...members) => base.srem(k(key), ...members),
    smembers: (key) => base.smembers(k(key)),
    keys: async (pattern) => (await base.keys(k(pattern))).map((key) => key.slice(prefix.length)),
    atomic: (ops) => base.atomic(ops.map(op)),
  };
}

const globalForKV = globalThis as unknown as { __caudalKV?: { base: KV; kv: KV } };

function instance(): { base: KV; kv: KV } {
  if (!globalForKV.__caudalKV) {
    const base = createBase();
    globalForKV.__caudalKV = { base, kv: withPrefix(base, resolvePrefix()) };
  }
  return globalForKV.__caudalKV;
}

/**
 * El almacén de la aplicación. Se crea al primer uso (así importar este módulo
 * durante la compilación no exige credenciales).
 */
export const kv: KV = new Proxy({} as KV, {
  get(_target, property: string | symbol) {
    const target = instance().kv as unknown as Record<string | symbol, unknown>;
    const value = target[property];
    return typeof value === "function" ? (value as (...args: unknown[]) => unknown).bind(target) : value;
  },
});

/** Vacía el almacén en memoria (solo tests). */
export function resetMemoryKV(): void {
  const { base } = instance();
  if (base instanceof MemoryKV) base.clear();
  else throw new KVError("resetMemoryKV solo puede usarse con el almacén en memoria.", "config");
}

/** Fuerza la escritura a disco del almacén local (al cerrar el proceso o en tests). */
export function flushLocalKV(): void {
  const base = globalForKV.__caudalKV?.base;
  if (base instanceof MemoryKV) base.flush();
}
