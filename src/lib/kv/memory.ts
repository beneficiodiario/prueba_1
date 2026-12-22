import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { KVError, type KV, type KVOp, type KVSetOptions, type KVValue } from "./types";

type Entry =
  | { t: "s"; v: string; exp?: number }
  | { t: "h"; v: Record<string, string>; exp?: number }
  | { t: "z"; v: string[]; exp?: number };

const enc = (value: KVValue): string => JSON.stringify(value === undefined ? null : value);
const dec = <T>(raw: string | undefined | null): T | null => (raw === undefined || raw === null ? null : (JSON.parse(raw) as T));

function globToRegExp(pattern: string): RegExp {
  const escaped = pattern.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".");
  return new RegExp(`^${escaped}$`);
}

/**
 * Implementación en memoria con la misma semántica que Redis para lo que usa la app.
 * Con `file`, guarda una copia en disco (desarrollo local sin credenciales de Upstash).
 */
export class MemoryKV implements KV {
  readonly driver: "file" | "memory";
  private data = new Map<string, Entry>();
  private timer: NodeJS.Timeout | null = null;

  constructor(private readonly file?: string) {
    this.driver = file ? "file" : "memory";
    if (file && existsSync(file)) {
      try {
        const parsed = JSON.parse(readFileSync(file, "utf8")) as Record<string, Entry>;
        for (const [key, entry] of Object.entries(parsed)) this.data.set(key, entry);
      } catch {
        throw new KVError(`No se puede leer el almacén local (${path.basename(file)}): el fichero está dañado.`, "config");
      }
    }
  }

  /** Vacía el almacén (solo tests). */
  clear(): void {
    this.data.clear();
    this.touch();
  }

  private live(key: string): Entry | undefined {
    const entry = this.data.get(key);
    if (entry?.exp !== undefined && entry.exp <= Date.now()) {
      this.data.delete(key);
      return undefined;
    }
    return entry;
  }

  private touch(): void {
    if (!this.file || this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.flush();
    }, 150);
    this.timer.unref?.();
  }

  /** Escribe la copia en disco (sustitución atómica del fichero). */
  flush(): void {
    if (!this.file) return;
    const now = Date.now();
    const out: Record<string, Entry> = {};
    for (const [key, entry] of this.data) if (entry.exp === undefined || entry.exp > now) out[key] = entry;
    mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.${process.pid}.tmp`;
    writeFileSync(tmp, JSON.stringify(out));
    renameSync(tmp, this.file);
  }

  private hash(key: string, create: boolean): Record<string, string> | undefined {
    const entry = this.live(key);
    if (entry) {
      if (entry.t !== "h") throw new KVError("WRONGTYPE: la clave no es un hash");
      return entry.v;
    }
    if (!create) return undefined;
    const fresh: Entry = { t: "h", v: {} };
    this.data.set(key, fresh);
    return fresh.v;
  }

  private setOf(key: string, create: boolean): string[] | undefined {
    const entry = this.live(key);
    if (entry) {
      if (entry.t !== "z") throw new KVError("WRONGTYPE: la clave no es un conjunto");
      return entry.v;
    }
    if (!create) return undefined;
    const fresh: Entry = { t: "z", v: [] };
    this.data.set(key, fresh);
    return fresh.v;
  }

  private str(key: string): string | undefined {
    const entry = this.live(key);
    if (!entry) return undefined;
    if (entry.t !== "s") throw new KVError("WRONGTYPE: la clave no es un valor simple");
    return entry.v;
  }

  async get<T>(key: string): Promise<T | null> {
    return dec<T>(this.str(key));
  }

  async mget<T>(keys: string[]): Promise<(T | null)[]> {
    return keys.map((key) => dec<T>(this.str(key)));
  }

  async set(key: string, value: KVValue, opts: KVSetOptions = {}): Promise<boolean> {
    if (opts.nx && this.live(key)) return false;
    this.data.set(key, { t: "s", v: enc(value), ...(opts.ex ? { exp: Date.now() + opts.ex * 1000 } : {}) });
    this.touch();
    return true;
  }

  async getdel<T>(key: string): Promise<T | null> {
    const raw = this.str(key);
    if (raw === undefined) return null;
    this.data.delete(key);
    this.touch();
    return dec<T>(raw);
  }

  async del(...keys: string[]): Promise<number> {
    let n = 0;
    for (const key of keys) if (this.live(key) && this.data.delete(key)) n++;
    if (n) this.touch();
    return n;
  }

  async exists(key: string): Promise<boolean> {
    return this.live(key) !== undefined;
  }

  async expire(key: string, seconds: number): Promise<boolean> {
    const entry = this.live(key);
    if (!entry) return false;
    entry.exp = Date.now() + seconds * 1000;
    this.touch();
    return true;
  }

  async incr(key: string, opts: { ex?: number } = {}): Promise<number> {
    const current = this.str(key);
    const next = (current === undefined ? 0 : Number(JSON.parse(current))) + 1;
    const previous = this.data.get(key);
    this.data.set(key, {
      t: "s",
      v: enc(next),
      ...(current === undefined ? (opts.ex ? { exp: Date.now() + opts.ex * 1000 } : {}) : previous?.exp ? { exp: previous.exp } : {}),
    });
    this.touch();
    return next;
  }

  /** Suma síncrona (sin `await`): la comparten `incrby` y `atomic`. Conserva la caducidad. */
  private addTo(key: string, by: number, min?: number): number {
    if (!Number.isSafeInteger(by)) throw new KVError("INCRBY: el incremento debe ser un entero.");
    const current = this.str(key);
    const value = current === undefined ? 0 : Number(JSON.parse(current));
    if (!Number.isSafeInteger(value)) throw new KVError("INCRBY: el valor no es un entero.");
    let next = value + by;
    if (min !== undefined && next < min) next = min;
    const previous = this.data.get(key);
    this.data.set(key, { t: "s", v: enc(next), ...(current !== undefined && previous?.exp ? { exp: previous.exp } : {}) });
    return next;
  }

  async incrby(key: string, by: number, opts: { min?: number } = {}): Promise<number> {
    const next = this.addTo(key, by, opts.min);
    this.touch();
    return next;
  }

  async compareAndDelete(key: string, expected: KVValue): Promise<boolean> {
    if (this.str(key) !== enc(expected)) return false;
    this.data.delete(key);
    this.touch();
    return true;
  }

  async hget<T>(key: string, field: string): Promise<T | null> {
    return dec<T>(this.hash(key, false)?.[field]);
  }

  async hmget<T>(key: string, fields: string[]): Promise<(T | null)[]> {
    const h = this.hash(key, false);
    return fields.map((field) => dec<T>(h?.[field]));
  }

  async hgetall<T>(key: string): Promise<Record<string, T>> {
    const out: Record<string, T> = {};
    for (const [field, raw] of Object.entries(this.hash(key, false) ?? {})) out[field] = JSON.parse(raw) as T;
    return out;
  }

  async hvals<T>(key: string): Promise<T[]> {
    return Object.values(this.hash(key, false) ?? {}).map((raw) => JSON.parse(raw) as T);
  }

  async hkeys(key: string): Promise<string[]> {
    return Object.keys(this.hash(key, false) ?? {});
  }

  async hlen(key: string): Promise<number> {
    return Object.keys(this.hash(key, false) ?? {}).length;
  }

  async hset(key: string, entries: Record<string, KVValue>): Promise<void> {
    const fields = Object.entries(entries);
    if (fields.length === 0) return;
    const h = this.hash(key, true)!;
    for (const [field, value] of fields) h[field] = enc(value);
    this.touch();
  }

  async hsetnx(key: string, field: string, value: KVValue): Promise<boolean> {
    const h = this.hash(key, true)!;
    if (field in h) return false;
    h[field] = enc(value);
    this.touch();
    return true;
  }

  async hsetIfExists(key: string, field: string, value: KVValue): Promise<boolean> {
    const h = this.hash(key, false);
    if (!h || !(field in h)) return false;
    h[field] = enc(value);
    this.touch();
    return true;
  }

  async hincrby(key: string, field: string, by: number): Promise<number> {
    if (!Number.isSafeInteger(by)) throw new KVError("HINCRBY: el incremento debe ser un entero.");
    const h = this.hash(key, true)!;
    const value = field in h ? Number(JSON.parse(h[field])) : 0;
    if (!Number.isSafeInteger(value)) throw new KVError("HINCRBY: el valor no es un entero.");
    h[field] = enc(value + by);
    this.touch();
    return value + by;
  }

  async hdel(key: string, ...fields: string[]): Promise<number> {
    const h = this.hash(key, false);
    if (!h) return 0;
    let n = 0;
    for (const field of fields) {
      if (field in h) {
        delete h[field];
        n++;
      }
    }
    if (Object.keys(h).length === 0) this.data.delete(key);
    if (n) this.touch();
    return n;
  }

  async sadd(key: string, ...members: string[]): Promise<number> {
    const s = this.setOf(key, true)!;
    let n = 0;
    for (const member of members) {
      if (!s.includes(member)) {
        s.push(member);
        n++;
      }
    }
    if (n) this.touch();
    return n;
  }

  async srem(key: string, ...members: string[]): Promise<number> {
    const s = this.setOf(key, false);
    if (!s) return 0;
    let n = 0;
    for (const member of members) {
      const i = s.indexOf(member);
      if (i !== -1) {
        s.splice(i, 1);
        n++;
      }
    }
    if (s.length === 0) this.data.delete(key);
    if (n) this.touch();
    return n;
  }

  async smembers(key: string): Promise<string[]> {
    return [...(this.setOf(key, false) ?? [])];
  }

  async keys(pattern: string): Promise<string[]> {
    const re = globToRegExp(pattern);
    const out: string[] = [];
    for (const key of this.data.keys()) if (re.test(key) && this.live(key)) out.push(key);
    return out;
  }

  async atomic(ops: KVOp[]): Promise<void> {
    // Un solo hilo y sin `await` entre medias: el grupo completo es atómico.
    for (const op of ops) {
      switch (op.op) {
        case "set":
          this.data.set(op.key, { t: "s", v: enc(op.value), ...(op.ex ? { exp: Date.now() + op.ex * 1000 } : {}) });
          break;
        case "del":
          this.data.delete(op.key);
          break;
        case "hset":
          this.hash(op.key, true)![op.field] = enc(op.value);
          break;
        case "hmset":
          for (const [field, value] of Object.entries(op.entries)) this.hash(op.key, true)![field] = enc(value);
          break;
        case "hdel": {
          const h = this.hash(op.key, false);
          if (h) {
            delete h[op.field];
            if (Object.keys(h).length === 0) this.data.delete(op.key);
          }
          break;
        }
        case "sadd": {
          const s = this.setOf(op.key, true)!;
          if (!s.includes(op.member)) s.push(op.member);
          break;
        }
        case "srem": {
          const s = this.setOf(op.key, false);
          if (s) {
            const i = s.indexOf(op.member);
            if (i !== -1) s.splice(i, 1);
            if (s.length === 0) this.data.delete(op.key);
          }
          break;
        }
        case "expire": {
          const entry = this.live(op.key);
          if (entry) entry.exp = Date.now() + op.seconds * 1000;
          break;
        }
        case "incrby":
          this.addTo(op.key, op.by);
          break;
      }
    }
    this.touch();
  }
}
