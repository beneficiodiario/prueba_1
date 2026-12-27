import "server-only";
import { createAdapterFactory, type CleanedWhere } from "better-auth/adapters";
import { APIError } from "better-auth/api";
import type { BetterAuthRateLimitOptions } from "better-auth";
import { kv, type KVOp } from "@/lib/kv";

/**
 * Adaptador de better-auth sobre Redis (cuentas, credenciales y verificaciones).
 *
 *   ba:<modelo>:<id>                     registro en JSON
 *   ba:<modelo>:ids                      conjunto con todos los ids (salvo verificaciones)
 *   ba:<modelo>:by:<campo>:<valor>       índice: ids con ese valor
 *
 * Las búsquedas por un campo indexado (correo, usuario, identificador…) leen solo
 * esos registros; el resto recorre el modelo, que solo ocurre en mantenimiento.
 * Las sesiones no pasan por aquí: van al almacenamiento secundario (`ba:ss:*`).
 */

export type AuthRow = Record<string, unknown>;
type Row = AuthRow;

const INDEXED: Record<string, readonly string[]> = {
  user: ["email"],
  account: ["userId", "accountId"],
  verification: ["identifier"],
  session: ["token", "userId"],
};

/** Las verificaciones caducan solas: no se guardan en el conjunto global de ids. */
const NO_GLOBAL_IDS = new Set(["verification"]);

const recKey = (model: string, id: string) => `ba:${model}:${id}`;
const idsKey = (model: string) => `ba:${model}:ids`;
const norm = (value: unknown) => String(value).trim().toLowerCase();
const idxKey = (model: string, field: string, value: unknown) => `ba:${model}:by:${field}:${norm(value)}`;

function eq(a: unknown, b: unknown, insensitive: boolean): boolean {
  if (insensitive && typeof a === "string" && typeof b === "string") return a.toLowerCase() === b.toLowerCase();
  return a === b;
}

function evalClause(record: Row, clause: CleanedWhere): boolean {
  const { field, value, operator } = clause;
  const mode = (clause as { mode?: string }).mode;
  const current = record[field];
  const insensitive =
    mode === "insensitive" && (typeof value === "string" || (Array.isArray(value) && value.every((v) => typeof v === "string")));
  switch (operator) {
    case "in":
      return Array.isArray(value) && (value as unknown[]).some((v) => eq(current, v, insensitive));
    case "not_in":
      return Array.isArray(value) && !(value as unknown[]).some((v) => eq(current, v, insensitive));
    case "contains":
      return typeof current === "string" && typeof value === "string"
        ? insensitive
          ? current.toLowerCase().includes(value.toLowerCase())
          : current.includes(value)
        : false;
    case "starts_with":
      return typeof current === "string" && typeof value === "string"
        ? insensitive
          ? current.toLowerCase().startsWith(value.toLowerCase())
          : current.startsWith(value)
        : false;
    case "ends_with":
      return typeof current === "string" && typeof value === "string"
        ? insensitive
          ? current.toLowerCase().endsWith(value.toLowerCase())
          : current.endsWith(value)
        : false;
    case "ne":
      if (value === null) return current !== null && current !== undefined;
      return !eq(current, value, insensitive);
    case "gt":
      return value !== null && current !== null && current !== undefined && (current as number | string) > (value as number | string);
    case "gte":
      return value !== null && current !== null && current !== undefined && (current as number | string) >= (value as number | string);
    case "lt":
      return value !== null && current !== null && current !== undefined && (current as number | string) < (value as number | string);
    case "lte":
      return value !== null && current !== null && current !== undefined && (current as number | string) <= (value as number | string);
    default:
      if (value === null) return current === null || current === undefined;
      return eq(current, value, insensitive);
  }
}

export function matches(record: Row, where: CleanedWhere[] | undefined): boolean {
  if (!where || where.length === 0) return true;
  let result = evalClause(record, where[0]);
  for (const clause of where.slice(1)) {
    const next = evalClause(record, clause);
    result = clause.connector === "OR" ? result || next : result && next;
  }
  return result;
}

/** Ids candidatos para una consulta: por id, por índice o, si no hay otra forma, todos. */
async function candidateIds(model: string, where: CleanedWhere[] | undefined): Promise<{ ids: string[]; from: string | null }> {
  const clauses = where ?? [];
  const onlyAnd = clauses.every((c, i) => i === 0 || c.connector !== "OR");
  if (onlyAnd) {
    for (const clause of clauses) {
      const isEq = clause.operator === "eq" || clause.operator === undefined;
      if (clause.field === "id" && isEq && typeof clause.value === "string") return { ids: [clause.value], from: null };
      if (clause.field === "id" && clause.operator === "in" && Array.isArray(clause.value)) {
        return { ids: (clause.value as unknown[]).map(String), from: null };
      }
    }
    for (const clause of clauses) {
      const isEq = clause.operator === "eq" || clause.operator === undefined;
      if (isEq && typeof clause.value === "string" && INDEXED[model]?.includes(clause.field)) {
        const key = idxKey(model, clause.field, clause.value);
        return { ids: await kv.smembers(key), from: key };
      }
    }
  }
  if (NO_GLOBAL_IDS.has(model)) return { ids: [], from: null };
  const key = idsKey(model);
  return { ids: await kv.smembers(key), from: key };
}

export async function find(model: string, where: CleanedWhere[] | undefined): Promise<Row[]> {
  const { ids, from } = await candidateIds(model, where);
  if (ids.length === 0) return [];
  const records = await kv.mget<Row>(ids.map((id) => recKey(model, id)));
  const stale: string[] = [];
  const out: Row[] = [];
  records.forEach((record, i) => {
    if (record === null) stale.push(ids[i]);
    else if (matches(record, where)) out.push(record);
  });
  // Limpieza perezosa de índices que apuntan a registros ya caducados o borrados.
  if (stale.length && from) await kv.srem(from, ...stale).catch(() => 0);
  return out;
}

/** Segundos de vida de un registro que caduca (verificaciones): hasta `expiresAt` más un margen. */
function ttlFor(record: Row): number | undefined {
  const raw = record.expiresAt;
  const ms = raw instanceof Date ? raw.getTime() : typeof raw === "string" || typeof raw === "number" ? new Date(raw).getTime() : NaN;
  if (!Number.isFinite(ms)) return undefined;
  return Math.max(60, Math.ceil((ms - Date.now()) / 1000) + 3600);
}

function writeOps(model: string, record: Row, previous: Row | null): KVOp[] {
  const id = String(record.id);
  const ttl = model === "verification" ? ttlFor(record) : undefined;
  const ops: KVOp[] = [{ op: "set", key: recKey(model, id), value: record, ...(ttl ? { ex: ttl } : {}) }];
  if (!previous && !NO_GLOBAL_IDS.has(model)) ops.push({ op: "sadd", key: idsKey(model), member: id });
  for (const field of INDEXED[model] ?? []) {
    const before = previous?.[field];
    const after = record[field];
    if (previous && before !== undefined && before !== null && norm(before) !== norm(after ?? "")) {
      ops.push({ op: "srem", key: idxKey(model, field, before), member: id });
    }
    if (after !== undefined && after !== null && (!previous || norm(before ?? "") !== norm(after))) {
      const key = idxKey(model, field, after);
      ops.push({ op: "sadd", key, member: id });
      if (ttl) ops.push({ op: "expire", key, seconds: Math.max(ttl, 7 * 24 * 3600) });
    }
  }
  return ops;
}

// ── Unicidad ──────────────────────────────────────────────────────────────────
//
// Redis no tiene restricciones UNIQUE: dos altas simultáneas con el mismo correo pasarían
// las dos la comprobación previa de better-auth y crearían dos usuarios. Antes de escribir,
// cada registro "reclama" su clave única con SET NX (ba:user:uniq:email:<correo>,
// ba:account:uniq:<proveedor>:<id de cuenta>); quien llega segundo recibe el mismo error
// que better-auth da a un correo ya registrado, y no escribe nada.

interface UniqueRule {
  key(record: Row): string | null;
  conflict(): APIError;
}

const UNIQUE: Record<string, UniqueRule> = {
  user: {
    key: (r) => (typeof r.email === "string" && r.email.trim() ? `ba:user:uniq:email:${norm(r.email)}` : null),
    conflict: () =>
      new APIError("UNPROCESSABLE_ENTITY", {
        code: "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL",
        message: "User already exists. Use another email.",
      }),
  },
  account: {
    key: (r) =>
      r.providerId !== undefined && r.providerId !== null && r.accountId !== undefined && r.accountId !== null
        ? `ba:account:uniq:${String(r.providerId)}:${String(r.accountId)}`
        : null,
    conflict: () =>
      new APIError("UNPROCESSABLE_ENTITY", { code: "LINKED_ACCOUNT_ALREADY_EXISTS", message: "Linked account already exists" }),
  },
};

interface Claim {
  id: string;
  at: number;
}

/** Una reclamación sin registro detrás (p. ej. una escritura que falló) se libera pasado este tiempo. */
const STALE_CLAIM_MS = 60_000;

async function claimUnique(model: string, rule: UniqueRule, key: string, id: string): Promise<void> {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    if (await kv.set(key, { id, at: Date.now() } satisfies Claim, { nx: true })) return;
    const current = await kv.get<Claim>(key);
    if (!current) continue; // se liberó entre medias: otro intento
    if (current.id === id) return;
    // Huérfana: vieja y su registro ya no existe o ya no tiene ese valor. Si no, es un duplicado.
    if (Date.now() - current.at < STALE_CLAIM_MS) throw rule.conflict();
    const owner = await kv.get<Row>(recKey(model, current.id));
    if (owner && rule.key(owner) === key) throw rule.conflict();
    await kv.compareAndDelete(key, current);
  }
  throw rule.conflict();
}

async function releaseUnique(key: string, id: string): Promise<void> {
  const current = await kv.get<Claim>(key);
  if (current?.id === id) await kv.compareAndDelete(key, current);
}

/** Escribe un registro (nuevo o actualizado) respetando las claves únicas de su modelo. */
async function writeRecord(model: string, record: Row, previous: Row | null): Promise<void> {
  const rule = UNIQUE[model];
  const id = String(record.id);
  const nextKey = rule?.key(record) ?? null;
  const prevKey = rule && previous ? rule.key(previous) : null;
  const claimed = rule && nextKey && nextKey !== prevKey ? nextKey : null;
  if (rule && claimed) await claimUnique(model, rule, claimed, id);
  try {
    await kv.atomic(writeOps(model, record, previous));
  } catch (error) {
    if (claimed) await releaseUnique(claimed, id).catch(() => undefined);
    throw error;
  }
  // Cambio de correo: primero se reclama el nuevo y, ya escrito, se suelta el anterior.
  if (claimed && prevKey) await releaseUnique(prevKey, id).catch(() => undefined);
}

async function deleteRecord(model: string, record: Row): Promise<void> {
  await kv.atomic(deleteOps(model, record));
  const key = UNIQUE[model]?.key(record);
  if (key) await releaseUnique(key, String(record.id)).catch(() => undefined);
}

function deleteOps(model: string, record: Row): KVOp[] {
  const id = String(record.id);
  const ops: KVOp[] = [{ op: "del", key: recKey(model, id) }];
  if (!NO_GLOBAL_IDS.has(model)) ops.push({ op: "srem", key: idsKey(model), member: id });
  for (const field of INDEXED[model] ?? []) {
    const value = record[field];
    if (value !== undefined && value !== null) ops.push({ op: "srem", key: idxKey(model, field, value), member: id });
  }
  return ops;
}

function pick(record: Row, select: string[] | undefined): Row {
  if (!select || select.length === 0) return record;
  return Object.fromEntries(Object.entries(record).filter(([key]) => select.includes(key)));
}

function compare(a: unknown, b: unknown): number {
  if (a === null || a === undefined) return b === null || b === undefined ? 0 : -1;
  if (b === null || b === undefined) return 1;
  if (typeof a === "number" && typeof b === "number") return a - b;
  if (typeof a === "boolean" && typeof b === "boolean") return a === b ? 0 : a ? 1 : -1;
  return String(a).localeCompare(String(b));
}

export const kvAuthAdapter = () =>
  createAdapterFactory({
    config: {
      adapterId: "caudal-kv",
      adapterName: "Velora KV (Upstash Redis)",
      usePlural: false,
      supportsJSON: true,
      // Las fechas viajan como texto ISO (ordenables); better-auth las convierte al leer.
      supportsDates: false,
      supportsBooleans: true,
      supportsNumericIds: false,
      transaction: false,
    },
    adapter: () => ({
      async create({ model, data }) {
        const record = data as Row;
        await writeRecord(model, record, null);
        return record as never;
      },
      async findOne({ model, where, select }) {
        const [first] = await find(model, where);
        return (first ? pick(first, select) : null) as never;
      },
      async findMany({ model, where, limit, select, sortBy, offset }) {
        let rows = await find(model, where);
        if (sortBy) {
          const direction = sortBy.direction === "desc" ? -1 : 1;
          rows = [...rows].sort((a, b) => direction * compare(a[sortBy.field], b[sortBy.field]));
        }
        if (offset !== undefined) rows = rows.slice(offset);
        if (limit !== undefined) rows = rows.slice(0, limit);
        return rows.map((row) => pick(row, select)) as never;
      },
      async count({ model, where }) {
        return (await find(model, where)).length;
      },
      async update({ model, where, update }) {
        const [current] = await find(model, where);
        if (!current) return null;
        const next = { ...current, ...(update as Row), id: current.id };
        await writeRecord(model, next, current);
        return next as never;
      },
      async updateMany({ model, where, update }) {
        const rows = await find(model, where);
        for (const current of rows) {
          await writeRecord(model, { ...current, ...(update as Row), id: current.id }, current);
        }
        return rows.length;
      },
      async delete({ model, where }) {
        const rows = await find(model, where);
        for (const row of rows) await deleteRecord(model, row);
      },
      async deleteMany({ model, where }) {
        const rows = await find(model, where);
        for (const row of rows) await deleteRecord(model, row);
        return rows.length;
      },
      async consumeOne({ model, where }) {
        const [target] = await find(model, where);
        if (!target) return null;
        // GETDEL: aunque dos peticiones lleguen a la vez, solo una consume el registro.
        const taken = await kv.getdel<Row>(recKey(model, String(target.id)));
        if (!taken) return null;
        await deleteRecord(model, taken);
        return taken as never;
      },
      async incrementOne({ model, where, increment, set }) {
        const [current] = await find(model, where);
        if (!current) return null;
        const next: Row = { ...current };
        for (const [field, delta] of Object.entries(increment as Record<string, number>)) {
          next[field] = (typeof next[field] === "number" ? (next[field] as number) : 0) + delta;
        }
        if (set) Object.assign(next, set as Row);
        next.id = current.id;
        await writeRecord(model, next, current);
        return next as never;
      },
    }),
  });

/** Almacenamiento secundario de better-auth: sesiones y contadores de intentos, con caducidad. */
export const kvSecondaryStorage = {
  get: (key: string) => kv.get<string>(`ba:ss:${key}`),
  getAndDelete: (key: string) => kv.getdel<string>(`ba:ss:${key}`),
  increment: (key: string, ttl: number) => kv.incr(`ba:ss:${key}`, { ex: ttl }),
  set: async (key: string, value: string, ttl?: number) => {
    await kv.set(`ba:ss:${key}`, value, ttl ? { ex: ttl } : {});
  },
  delete: async (key: string) => {
    await kv.del(`ba:ss:${key}`);
  },
};

type RateLimitStorage = NonNullable<BetterAuthRateLimitOptions["customStorage"]>;

/** Reglas con este máximo o más son la regla general (100/min): no protegen nada sensible. */
const LOCAL_ONLY_MIN_MAX = 100;
const LOCAL_MAX_ENTRIES = 10_000;

interface LocalBucket {
  count: number;
  resetAt: number;
  blocked: boolean;
}

/**
 * Límite de intentos con dos niveles, para no gastar comandos de Redis (el plan gratuito
 * de Upstash da 500.000 al mes):
 *  - Rutas sensibles (reglas propias, p. ej. 4 códigos/min): el contador vive en Redis, así
 *    vale para todas las instancias. Pero en cuanto ESTA instancia sabe que un cubo (IP + ruta)
 *    ha superado su límite, rechaza el resto de esa ventana sin volver a preguntar a Redis:
 *    un script que insiste no cuesta más comandos.
 *  - Resto de rutas (regla general de 100/min): se cuenta solo en memoria de la instancia.
 *    Es un freno contra abusos, no una protección de credenciales, y así no cuesta nada.
 * `/get-session` ni siquiera llega aquí (está exenta en `customRules`).
 */
export function createKvRateLimitStorage(now: () => number = Date.now): RateLimitStorage {
  const local = new Map<string, LocalBucket>();

  const prune = (t: number) => {
    if (local.size < LOCAL_MAX_ENTRIES) return;
    for (const [key, bucket] of local) if (t >= bucket.resetAt) local.delete(key);
    if (local.size < LOCAL_MAX_ENTRIES) return;
    // Aún lleno: se descartan los más antiguos (orden de inserción).
    let excess = local.size - LOCAL_MAX_ENTRIES + 1;
    for (const key of local.keys()) {
      local.delete(key);
      if (--excess <= 0) break;
    }
  };

  return {
    async consume(key, rule) {
      const t = now();
      const windowMs = rule.window * 1000;
      let bucket = local.get(key);
      if (bucket && t >= bucket.resetAt) {
        local.delete(key);
        bucket = undefined;
      }
      if (bucket?.blocked) {
        return { allowed: false, retryAfter: Math.max(1, Math.ceil((bucket.resetAt - t) / 1000)) };
      }

      if (rule.max >= LOCAL_ONLY_MIN_MAX) {
        if (!bucket) {
          prune(t);
          local.set(key, { count: 1, resetAt: t + windowMs, blocked: false });
          return { allowed: true, retryAfter: null };
        }
        if (bucket.count >= rule.max) {
          bucket.blocked = true;
          return { allowed: false, retryAfter: Math.max(1, Math.ceil((bucket.resetAt - t) / 1000)) };
        }
        bucket.count += 1;
        return { allowed: true, retryAfter: null };
      }

      const count = await kvSecondaryStorage.increment(key, rule.window);
      if (count === 1) {
        // Esta instancia abrió la ventana en Redis: se sabe cuándo termina.
        prune(t);
        local.set(key, { count, resetAt: t + windowMs, blocked: false });
      }
      if (count <= rule.max) return { allowed: true, retryAfter: null };
      // Superado: se recuerda aquí hasta que acabe la ventana (si no se conoce su inicio,
      // como mucho una ventana completa desde ahora).
      const resetAt = bucket && !bucket.blocked ? bucket.resetAt : t + windowMs;
      prune(t);
      local.set(key, { count, resetAt, blocked: true });
      return { allowed: false, retryAfter: Math.max(1, Math.ceil((resetAt - t) / 1000)) };
    },
  };
}
