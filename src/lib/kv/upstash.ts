import { KVError, type KV, type KVOp, type KVSetOptions, type KVValue } from "./types";

type Arg = string | number;
type Command = Arg[];

const enc = (value: KVValue): string => JSON.stringify(value === undefined ? null : value);

function dec<T>(raw: unknown): T | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== "string") return raw as T;
  try {
    return JSON.parse(raw) as T;
  } catch {
    // Valor escrito por otra herramienta sin serializar: se devuelve tal cual.
    return raw as unknown as T;
  }
}

const INCR_WITH_TTL = `local c = redis.call('INCR', KEYS[1]) if c == 1 and tonumber(ARGV[1]) > 0 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end return c`;
const COMPARE_AND_DELETE = `if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) else return 0 end`;
/** INCRBY con suelo: si el resultado queda por debajo de ARGV[2], se deja en ARGV[2] (conserva la caducidad). */
const INCRBY_WITH_MIN = `local v = redis.call('INCRBY', KEYS[1], ARGV[1]) local m = tonumber(ARGV[2]) if v < m then redis.call('SET', KEYS[1], m, 'KEEPTTL') return m end return v`;
/** HSET solo si el campo ya existe: 1 si lo sustituyó, -1 si no existía. */
const HSET_IF_EXISTS = `if redis.call('HEXISTS', KEYS[1], ARGV[1]) == 1 then redis.call('HSET', KEYS[1], ARGV[1], ARGV[2]) return 1 else return -1 end`;
/** Campos por orden HSET (los valores pueden ser grandes). */
const HSET_CHUNK = 50;
/** Tope propio por petición, por debajo de los 10 MB que admite Upstash. */
const MAX_REQUEST_CHARS = 9 * 1024 * 1024;

/**
 * Cliente mínimo de Upstash Redis por REST (sin dependencias).
 * Cada llamada es una petición HTTPS: sirve en funciones sin servidor, sin
 * conexiones abiertas. Nunca registra ni incluye valores en los errores.
 */
export class UpstashKV implements KV {
  readonly driver = "upstash" as const;
  private readonly base: string;

  constructor(
    url: string,
    private readonly token: string,
    private readonly timeoutMs = 10_000,
  ) {
    this.base = url.replace(/\/+$/, "");
    if (!/^https:\/\//i.test(this.base)) throw new KVError("La URL de Upstash debe empezar por https://", "config");
  }

  private async post(path: "" | "/pipeline" | "/multi-exec", body: unknown, retry: boolean): Promise<unknown> {
    let lastError: unknown;
    for (let attempt = 0; attempt < (retry ? 3 : 1); attempt++) {
      if (attempt > 0) await new Promise((r) => setTimeout(r, 150 * attempt));
      let response: Response;
      try {
        response = await fetch(`${this.base}${path}`, {
          method: "POST",
          headers: { Authorization: `Bearer ${this.token}`, "Content-Type": "application/json" },
          body: JSON.stringify(body),
          cache: "no-store",
          signal: AbortSignal.timeout(this.timeoutMs),
        });
      } catch (error) {
        lastError = error;
        continue;
      }
      if (response.status === 401 || response.status === 403) {
        throw new KVError("Upstash ha rechazado las credenciales (revisa la URL y el token).", "auth");
      }
      if (response.status >= 500 || response.status === 429) {
        lastError = new KVError(`Upstash respondió ${response.status}.`, "network");
        continue;
      }
      let json: unknown;
      try {
        json = await response.json();
      } catch {
        throw new KVError("Respuesta de Upstash ilegible.", "protocol");
      }
      if (!response.ok) {
        const detail = typeof json === "object" && json && "error" in json ? String((json as { error: unknown }).error).slice(0, 160) : "";
        throw new KVError(`Upstash respondió ${response.status}${detail ? `: ${detail}` : ""}.`, "protocol");
      }
      return json;
    }
    throw lastError instanceof KVError ? lastError : new KVError("No se pudo conectar con Upstash.", "network");
  }

  private static unwrap(item: unknown): unknown {
    if (typeof item === "object" && item !== null) {
      if ("error" in item && (item as { error?: unknown }).error) {
        throw new KVError(`Upstash: ${String((item as { error: unknown }).error).slice(0, 160)}`, "protocol");
      }
      if ("result" in item) return (item as { result: unknown }).result;
    }
    throw new KVError("Respuesta de Upstash inesperada.", "protocol");
  }

  /** Una orden. Las lecturas se reintentan ante fallos de red; las escrituras no. */
  private async run(command: Command, readOnly = false): Promise<unknown> {
    return UpstashKV.unwrap(await this.post("", command, readOnly));
  }

  async get<T>(key: string): Promise<T | null> {
    return dec<T>(await this.run(["GET", key], true));
  }

  async mget<T>(keys: string[]): Promise<(T | null)[]> {
    if (keys.length === 0) return [];
    const out: (T | null)[] = [];
    // Tandas de 200 para no superar el tamaño máximo de petición.
    for (let i = 0; i < keys.length; i += 200) {
      const result = (await this.run(["MGET", ...keys.slice(i, i + 200)], true)) as unknown[];
      for (const raw of result) out.push(dec<T>(raw));
    }
    return out;
  }

  async set(key: string, value: KVValue, opts: KVSetOptions = {}): Promise<boolean> {
    const command: Command = ["SET", key, enc(value)];
    if (opts.ex) command.push("EX", Math.max(1, Math.ceil(opts.ex)));
    if (opts.nx) command.push("NX");
    return (await this.run(command)) === "OK";
  }

  async getdel<T>(key: string): Promise<T | null> {
    return dec<T>(await this.run(["GETDEL", key]));
  }

  async del(...keys: string[]): Promise<number> {
    if (keys.length === 0) return 0;
    let n = 0;
    for (let i = 0; i < keys.length; i += 200) n += Number(await this.run(["DEL", ...keys.slice(i, i + 200)]));
    return n;
  }

  async exists(key: string): Promise<boolean> {
    return Number(await this.run(["EXISTS", key], true)) > 0;
  }

  async expire(key: string, seconds: number): Promise<boolean> {
    return Number(await this.run(["EXPIRE", key, Math.max(1, Math.ceil(seconds))])) === 1;
  }

  async incr(key: string, opts: { ex?: number } = {}): Promise<number> {
    return Number(await this.run(["EVAL", INCR_WITH_TTL, 1, key, opts.ex ? Math.max(1, Math.ceil(opts.ex)) : 0]));
  }

  async incrby(key: string, by: number, opts: { min?: number } = {}): Promise<number> {
    if (!Number.isSafeInteger(by)) throw new KVError("INCRBY: el incremento debe ser un entero.", "protocol");
    if (opts.min === undefined) return Number(await this.run(["INCRBY", key, by]));
    return Number(await this.run(["EVAL", INCRBY_WITH_MIN, 1, key, by, Math.trunc(opts.min)]));
  }

  async compareAndDelete(key: string, expected: KVValue): Promise<boolean> {
    return Number(await this.run(["EVAL", COMPARE_AND_DELETE, 1, key, enc(expected)])) === 1;
  }

  async hget<T>(key: string, field: string): Promise<T | null> {
    return dec<T>(await this.run(["HGET", key, field], true));
  }

  async hmget<T>(key: string, fields: string[]): Promise<(T | null)[]> {
    if (fields.length === 0) return [];
    const out: (T | null)[] = [];
    for (let i = 0; i < fields.length; i += 200) {
      const result = (await this.run(["HMGET", key, ...fields.slice(i, i + 200)], true)) as unknown[];
      for (const raw of result) out.push(dec<T>(raw));
    }
    return out;
  }

  async hgetall<T>(key: string): Promise<Record<string, T>> {
    const flat = ((await this.run(["HGETALL", key], true)) as unknown[] | null) ?? [];
    const out: Record<string, T> = {};
    for (let i = 0; i + 1 < flat.length; i += 2) out[String(flat[i])] = dec<T>(flat[i + 1]) as T;
    return out;
  }

  async hvals<T>(key: string): Promise<T[]> {
    const values = ((await this.run(["HVALS", key], true)) as unknown[] | null) ?? [];
    return values.map((raw) => dec<T>(raw) as T);
  }

  async hkeys(key: string): Promise<string[]> {
    return (((await this.run(["HKEYS", key], true)) as unknown[] | null) ?? []).map(String);
  }

  async hlen(key: string): Promise<number> {
    return Number(await this.run(["HLEN", key], true));
  }

  /** Órdenes HSET en tandas pequeñas (los valores pueden ser grandes). */
  private static hsetCommands(key: string, entries: Record<string, KVValue>): Command[] {
    const fields = Object.entries(entries);
    const commands: Command[] = [];
    for (let i = 0; i < fields.length; i += HSET_CHUNK) {
      const command: Command = ["HSET", key];
      for (const [field, value] of fields.slice(i, i + HSET_CHUNK)) command.push(field, enc(value));
      commands.push(command);
    }
    return commands;
  }

  async hset(key: string, entries: Record<string, KVValue>): Promise<void> {
    const commands = UpstashKV.hsetCommands(key, entries);
    if (commands.length === 0) return;
    if (commands.length === 1) {
      await this.run(commands[0]);
      return;
    }
    // Varias tandas: una sola transacción, para que nadie vea la mitad escrita.
    await this.exec(commands);
  }

  async hsetnx(key: string, field: string, value: KVValue): Promise<boolean> {
    return Number(await this.run(["HSETNX", key, field, enc(value)])) === 1;
  }

  async hsetIfExists(key: string, field: string, value: KVValue): Promise<boolean> {
    return Number(await this.run(["EVAL", HSET_IF_EXISTS, 1, key, field, enc(value)])) === 1;
  }

  async hdel(key: string, ...fields: string[]): Promise<number> {
    if (fields.length === 0) return 0;
    let n = 0;
    for (let i = 0; i < fields.length; i += 200) n += Number(await this.run(["HDEL", key, ...fields.slice(i, i + 200)]));
    return n;
  }

  async hincrby(key: string, field: string, by: number): Promise<number> {
    if (!Number.isSafeInteger(by)) throw new KVError("HINCRBY: el incremento debe ser un entero.", "protocol");
    return Number(await this.run(["HINCRBY", key, field, by]));
  }

  async sadd(key: string, ...members: string[]): Promise<number> {
    if (members.length === 0) return 0;
    return Number(await this.run(["SADD", key, ...members]));
  }

  async srem(key: string, ...members: string[]): Promise<number> {
    if (members.length === 0) return 0;
    return Number(await this.run(["SREM", key, ...members]));
  }

  async smembers(key: string): Promise<string[]> {
    return (((await this.run(["SMEMBERS", key], true)) as unknown[] | null) ?? []).map(String);
  }

  async keys(pattern: string): Promise<string[]> {
    const out: string[] = [];
    let cursor = "0";
    do {
      const [next, batch] = (await this.run(["SCAN", cursor, "MATCH", pattern, "COUNT", 500], true)) as [string, string[]];
      cursor = String(next);
      out.push(...batch);
    } while (cursor !== "0");
    return [...new Set(out)];
  }

  /** Envía las órdenes como una transacción MULTI/EXEC (una sola petición). */
  private async exec(commands: Command[]): Promise<void> {
    if (commands.length === 0) return;
    const body = JSON.stringify(commands);
    if (body.length > MAX_REQUEST_CHARS) {
      throw new KVError("La operación es demasiado grande para una sola petición a la base de datos.", "protocol");
    }
    const result = await this.post("/multi-exec", commands, false);
    if (!Array.isArray(result)) {
      UpstashKV.unwrap(result);
      return;
    }
    for (const item of result) UpstashKV.unwrap(item);
  }

  async atomic(ops: KVOp[]): Promise<void> {
    if (ops.length === 0) return;
    const commands: Command[] = ops.flatMap((op) => (op.op === "hmset" ? UpstashKV.hsetCommands(op.key, op.entries) : [UpstashKV.writeCommand(op)]));
    await this.exec(commands);
  }

  private static writeCommand(op: Exclude<KVOp, { op: "hmset" }>): Command {
    switch (op.op) {
      case "set":
        return op.ex ? ["SET", op.key, enc(op.value), "EX", Math.max(1, Math.ceil(op.ex))] : ["SET", op.key, enc(op.value)];
      case "del":
        return ["DEL", op.key];
      case "hset":
        return ["HSET", op.key, op.field, enc(op.value)];
      case "hdel":
        return ["HDEL", op.key, op.field];
      case "sadd":
        return ["SADD", op.key, op.member];
      case "srem":
        return ["SREM", op.key, op.member];
      case "expire":
        return ["EXPIRE", op.key, Math.max(1, Math.ceil(op.seconds))];
      case "incrby":
        if (!Number.isSafeInteger(op.by)) throw new KVError("INCRBY: el incremento debe ser un entero.", "protocol");
        return ["INCRBY", op.key, op.by];
    }
  }
}
