/**
 * Almacén clave-valor (Redis). Es la base de datos de la aplicación.
 *
 * Todos los valores son JSON: se serializan al escribir y se interpretan al leer,
 * así un texto "123" vuelve como texto y no como número.
 * Tres implementaciones con el mismo comportamiento:
 *  - upstash: Upstash Redis por REST (producción en Vercel y demo local);
 *  - file:    en memoria con copia en ./data/kv.json (desarrollo sin credenciales);
 *  - memory:  en memoria, sin disco (tests).
 */

export type KVValue = unknown;

export interface KVSetOptions {
  /** Caducidad en segundos. */
  ex?: number;
  /** Solo escribe si la clave no existe. */
  nx?: boolean;
}

/** Escritura que puede agruparse en una operación atómica (MULTI/EXEC). */
export type KVOp =
  | { op: "set"; key: string; value: KVValue; ex?: number }
  | { op: "del"; key: string }
  | { op: "hset"; key: string; field: string; value: KVValue }
  /** Muchos campos de un mismo hash en pocas órdenes (con `hset`, cada campo es una orden). */
  | { op: "hmset"; key: string; entries: Record<string, KVValue> }
  | { op: "hdel"; key: string; field: string }
  | { op: "sadd"; key: string; member: string }
  | { op: "srem"; key: string; member: string }
  | { op: "expire"; key: string; seconds: number }
  /** Suma `by` (puede ser negativo) a un contador entero. Sin tope inferior: ver `KV.incrby`. */
  | { op: "incrby"; key: string; by: number };

export interface KV {
  readonly driver: "upstash" | "file" | "memory";

  // ── Valores simples ────────────────────────────────────────────────────────
  get<T = unknown>(key: string): Promise<T | null>;
  mget<T = unknown>(keys: string[]): Promise<(T | null)[]>;
  /** Devuelve false solo cuando se pidió `nx` y la clave ya existía. */
  set(key: string, value: KVValue, opts?: KVSetOptions): Promise<boolean>;
  /** Lee y borra en un solo paso (un único lector la obtiene). */
  getdel<T = unknown>(key: string): Promise<T | null>;
  del(...keys: string[]): Promise<number>;
  exists(key: string): Promise<boolean>;
  expire(key: string, seconds: number): Promise<boolean>;
  /** Suma 1 de forma atómica. Con `ex`, la caducidad se fija solo al crear el contador. */
  incr(key: string, opts?: { ex?: number }): Promise<number>;
  /**
   * Suma `by` (entero, puede ser negativo) de forma atómica y devuelve el nuevo valor.
   * Con `min`, el resultado nunca baja de ese valor (si bajara, se deja en `min`).
   */
  incrby(key: string, by: number, opts?: { min?: number }): Promise<number>;
  /** Borra la clave solo si su valor es el esperado (para soltar cerrojos). */
  compareAndDelete(key: string, expected: KVValue): Promise<boolean>;

  // ── Hashes (una "tabla" por usuario: campo = id de fila) ────────────────────
  hget<T = unknown>(key: string, field: string): Promise<T | null>;
  hmget<T = unknown>(key: string, fields: string[]): Promise<(T | null)[]>;
  hgetall<T = unknown>(key: string): Promise<Record<string, T>>;
  hvals<T = unknown>(key: string): Promise<T[]>;
  hkeys(key: string): Promise<string[]>;
  hlen(key: string): Promise<number>;
  hset(key: string, entries: Record<string, KVValue>): Promise<void>;
  /** Escribe el campo solo si no existe. Devuelve true si lo creó. */
  hsetnx(key: string, field: string, value: KVValue): Promise<boolean>;
  /**
   * Sustituye el campo solo si ya existe (en un solo paso). Devuelve false si no existía:
   * así una actualización nunca resucita una fila que otra petición acaba de borrar.
   */
  hsetIfExists(key: string, field: string, value: KVValue): Promise<boolean>;
  hdel(key: string, ...fields: string[]): Promise<number>;
  /** Suma `by` (entero) a un campo de forma atómica, creándolo si falta, y devuelve el nuevo valor. */
  hincrby(key: string, field: string, by: number): Promise<number>;

  // ── Conjuntos (índices) ─────────────────────────────────────────────────────
  sadd(key: string, ...members: string[]): Promise<number>;
  srem(key: string, ...members: string[]): Promise<number>;
  smembers(key: string): Promise<string[]>;

  // ── Mantenimiento ───────────────────────────────────────────────────────────
  /** Claves que casan con un patrón glob ("u:123:*"). Solo para mantenimiento: recorre el almacén. */
  keys(pattern: string): Promise<string[]>;
  /**
   * Aplica varias escrituras en una sola petición, como un bloque MULTI/EXEC de Redis.
   *
   * Lo que SÍ garantiza:
   *  - aislamiento: ningún otro cliente ve el estado intermedio ni intercala órdenes entre medias;
   *  - si la petición no llega a ejecutarse (red, credenciales, orden mal formada que Redis
   *    rechaza al encolarla), no se aplica ninguna escritura.
   *
   * Lo que NO garantiza: deshacer. Redis no tiene "rollback": si una orden falla AL EJECUTARSE
   * (p. ej. WRONGTYPE porque la clave es de otro tipo), las demás del bloque sí se aplican y
   * esta función lanza el error. Los tipos de cada clave son fijos en la app, así que en la
   * práctica solo puede pasar con datos dañados. Tampoco hay lecturas condicionadas: las
   * comprobaciones previas (cupos, existencia) deben ir bajo `withUserLock` si importan.
   * Una sola petición: cuidado con el límite de tamaño de Upstash (10 MB).
   */
  atomic(ops: KVOp[]): Promise<void>;
}

/** Error del almacén (red, credenciales, respuesta inesperada). Nunca incluye valores. */
export class KVError extends Error {
  constructor(
    message: string,
    public readonly code: "network" | "auth" | "protocol" | "config" = "protocol",
  ) {
    super(message);
    this.name = "KVError";
  }
}
