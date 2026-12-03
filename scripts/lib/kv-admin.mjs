/**
 * Utilidades para los scripts de administración (grant-reward, moderar-perfil).
 *
 * - Lee las credenciales de Upstash de `.env.local` (en la raíz del proyecto) o del entorno,
 *   sin imprimirlas nunca.
 * - Usa el mismo prefijo de claves que la app (`KV_PREFIX`, por defecto "caudal"); se puede
 *   forzar con `--prefix <prefijo>`. OJO: si tu `.env.local` apunta a un prefijo de pruebas,
 *   para tocar producción hay que pasar `--prefix caudal`.
 * - Los valores se guardan como JSON, igual que hace la app (src/lib/kv/upstash.ts).
 */
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

/** Variables de `.env.local` (las del entorno mandan, como en Next). */
export function loadEnv() {
  const file = path.join(ROOT, ".env.local");
  const env = {};
  if (existsSync(file)) {
    for (const rawLine of readFileSync(file, "utf8").split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith("#")) continue;
      const match = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
      if (!match) continue;
      let value = match[2].trim();
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
        value = value.slice(1, -1);
      } else {
        value = value.replace(/\s+#.*$/, "");
      }
      env[match[1]] = value;
    }
  }
  return { ...env, ...process.env };
}

/** Argumentos: posicionales y opciones (`--dry-run`, `--prefix x`). */
export function parseArgs(argv) {
  const positional = [];
  const flags = new Set();
  const options = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--prefix") options.prefix = argv[++i];
    else if (arg.startsWith("--")) flags.add(arg);
    else positional.push(arg);
  }
  return { positional, flags, options };
}

export function connect(env, prefixOverride) {
  const url = env.BD_DB_KV_REST_API_URL || env.KV_REST_API_URL || env.UPSTASH_REDIS_REST_URL;
  const token = env.BD_DB_KV_REST_API_TOKEN || env.KV_REST_API_TOKEN || env.UPSTASH_REDIS_REST_TOKEN;
  if (!url?.trim() || !token?.trim()) {
    throw new Error("Faltan las credenciales de Upstash (BD_DB_KV_REST_API_URL y BD_DB_KV_REST_API_TOKEN) en .env.local.");
  }
  const base = url.trim().replace(/\/+$/, "");
  const raw = (prefixOverride ?? env.KV_PREFIX ?? "caudal").trim().replace(/:+$/, "");
  const prefix = `${raw || "caudal"}:`;

  async function post(pathname, body) {
    const response = await fetch(`${base}${pathname}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token.trim()}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const json = await response.json().catch(() => null);
    if (!response.ok || !json) throw new Error(`Upstash respondió ${response.status}.`);
    return json;
  }

  const unwrap = (item) => {
    if (item && item.error) throw new Error(`Upstash: ${String(item.error).slice(0, 160)}`);
    return item?.result;
  };

  const dec = (raw) => {
    if (raw === null || raw === undefined) return null;
    try {
      return JSON.parse(raw);
    } catch {
      return raw;
    }
  };

  const k = (key) => `${prefix}${key}`;
  const run = async (...command) => unwrap(await post("", command));

  return {
    prefix,
    key: k,
    run,
    get: async (key) => dec(await run("GET", k(key))),
    smembers: async (key) => (await run("SMEMBERS", k(key))) ?? [],
    /** Varias órdenes en un bloque MULTI/EXEC (claves ya con prefijo). */
    multi: async (commands) => {
      const result = await post("/multi-exec", commands);
      if (!Array.isArray(result)) throw new Error("Respuesta de Upstash inesperada.");
      return result.map(unwrap);
    },
    /** El mismo cerrojo que usa la app (`withUserLock(userId, "perfil")`). */
    async withProfileLock(userId, fn) {
      const lock = k(`lock:u:${userId}:perfil`);
      const token = JSON.stringify(`admin:${randomUUID()}`);
      let taken = false;
      for (let attempt = 0; attempt < 20 && !taken; attempt++) {
        taken = (await run("SET", lock, token, "EX", 15, "NX")) === "OK";
        if (!taken) await new Promise((resolve) => setTimeout(resolve, 250));
      }
      if (!taken) throw new Error("El perfil está ocupado por otra operación. Inténtalo de nuevo en unos segundos.");
      try {
        return await fn();
      } finally {
        await run("EVAL", "if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) else return 0 end", 1, lock, token).catch(() => 0);
      }
    },
  };
}

/** Id de la cuenta con ese correo (índice de better-auth `ba:user:by:email:<correo>`). */
export async function findUserIdByEmail(db, email) {
  const normalized = String(email).trim().toLowerCase();
  const ids = await db.smembers(`ba:user:by:email:${normalized}`);
  for (const id of ids) {
    const user = await db.get(`ba:user:${id}`);
    if (user && String(user.email).trim().toLowerCase() === normalized) return id;
  }
  return null;
}

/** Marcos del catálogo (leídos de src/features/profile/catalog.ts, para no duplicar la lista). */
export function readFrameCatalog() {
  const source = readFileSync(path.join(ROOT, "src", "features", "profile", "catalog.ts"), "utf8");
  const frames = new Map();
  for (const match of source.matchAll(/\{\s*id:\s*"([a-z0-9-]+)",\s*name:\s*"([^"]+)",\s*group:\s*"([a-z]+)"/g)) {
    frames.set(match[1], { id: match[1], name: match[2], group: match[3] });
  }
  if (frames.size === 0) throw new Error("No se ha podido leer el catálogo de marcos.");
  return frames;
}

export function fail(message) {
  console.error(`\n  ${message}\n`);
  process.exit(1);
}
