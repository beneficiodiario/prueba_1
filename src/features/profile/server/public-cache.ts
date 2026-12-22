import "server-only";
import type { Referrer } from "./referrals";

/**
 * Caché EN MEMORIA (por instancia) de lo que se enseña sin sesión: perfil público por dirección,
 * su foto, y quién invita por código. Guarda también los "no existe" (negativos), para que repetir
 * una dirección desconocida no cueste órdenes de Redis.
 *
 * Caduca a los 45 s: si una persona hace privado su perfil, quita la foto o borra la cuenta, la
 * instancia que lo atiende lo olvida al momento (`forgetPublic`) y las demás, como mucho a los
 * 45 s. Pocas entradas (las fotos pesan hasta ~60 KB): el tope de memoria es de unos pocos MB.
 */
export const PUBLIC_CACHE_TTL_MS = 45_000;

export class TtlLru<V> {
  private readonly entries = new Map<string, { value: V; expiresAt: number }>();

  constructor(
    private readonly max: number,
    private readonly ttlMs: number,
  ) {}

  /** `undefined` si no está (o ha caducado); el valor guardado (que puede ser null) si está. */
  get(key: string): V | undefined {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt <= Date.now()) {
      this.entries.delete(key);
      return undefined;
    }
    // Más reciente al final.
    this.entries.delete(key);
    this.entries.set(key, entry);
    return entry.value;
  }

  set(key: string, value: V, ttlMs: number = this.ttlMs): void {
    this.entries.delete(key);
    this.entries.set(key, { value, expiresAt: Date.now() + ttlMs });
    while (this.entries.size > this.max) {
      const oldest = this.entries.keys().next().value;
      if (oldest === undefined) break;
      this.entries.delete(oldest);
    }
  }

  delete(key: string): void {
    this.entries.delete(key);
  }

  clear(): void {
    this.entries.clear();
  }
}

/** Dirección → perfil público (o null). El tipo lo pone quien lo usa. */
export const publicProfileCache = new TtlLru<unknown>(500, PUBLIC_CACHE_TTL_MS);
/** Dirección → foto pública `{ version, bytes }` (o null). */
export const publicAvatarCache = new TtlLru<{ version: number; bytes: Buffer } | null>(100, PUBLIC_CACHE_TTL_MS);
/** Código o dirección de un enlace de invitación → quién invita (o null si no es de nadie). */
export const referrerCache = new TtlLru<Referrer | null>(500, PUBLIC_CACHE_TTL_MS);

/**
 * Olvida en esta instancia lo cacheado de esas direcciones y códigos. Se llama al guardar un
 * perfil, cambiar o quitar la foto, y en la baja.
 */
export function forgetPublic(...items: ({ handle?: string | null; referralCode?: string | null } | null | undefined)[]): void {
  for (const item of items) {
    if (!item) continue;
    if (item.handle) {
      publicProfileCache.delete(item.handle);
      publicAvatarCache.delete(item.handle);
      referrerCache.delete(item.handle);
    }
    if (item.referralCode) referrerCache.delete(item.referralCode);
  }
}

/** Solo tests. */
export function clearPublicCaches(): void {
  publicProfileCache.clear();
  publicAvatarCache.clear();
  referrerCache.clear();
}
