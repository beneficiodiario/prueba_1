import "server-only";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/**
 * Cifrado de las claves de las conexiones: AES-256-GCM con la clave maestra de `CONNECTIONS_KEY`, que solo está en el
 * entorno del servidor. El id de la clave maestra, el usuario y la conexión van como datos autenticados: lo guardado en
 * una conexión no se puede descifrar puesto en otra.
 *
 * `CONNECTIONS_KEY` son 32 bytes en base64 con un nombre delante ("k1:…"). Para cambiarla se pone la nueva la primera y se
 * deja la anterior detrás ("k2:…,k1:…"): cada conexión se vuelve a cifrar con la nueva en su siguiente lectura.
 */

const KEY_RE = /^([a-z0-9]{1,16}):([A-Za-z0-9+/]{43}=)$/;
const IV_BYTES = 12;
const TAG_BYTES = 16;

interface MasterKey {
  id: string;
  key: Buffer;
}

/** Las claves maestras, la primera es la que cifra. Vacío si falta la variable o alguna está mal escrita. */
function masterKeys(): MasterKey[] {
  const entries = (process.env.CONNECTIONS_KEY ?? "").split(",").map((entry) => entry.trim()).filter(Boolean);
  const keys = entries.flatMap((entry): MasterKey[] => {
    const [, id, key] = KEY_RE.exec(entry) ?? [];
    return id && key ? [{ id, key: Buffer.from(key, "base64") }] : [];
  });
  const unique = new Set(keys.map((k) => k.id)).size === keys.length;
  return keys.length === entries.length && unique ? keys : [];
}

/** Sin clave maestra no se puede guardar ninguna clave: las conexiones no aparecen en ningún sitio. */
export const connectionsEnabled = (): boolean => masterKeys().length > 0;

export interface SecretOwner {
  userId: string;
  connectionId: string;
}

const boundTo = (keyId: string, { userId, connectionId }: SecretOwner) => Buffer.from(JSON.stringify(["velora/conexion", keyId, userId, connectionId]));

export function sealSecret(secrets: Record<string, string>, owner: SecretOwner): string {
  const [master] = masterKeys();
  if (!master) throw new Error("Falta CONNECTIONS_KEY.");
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", master.key, iv, { authTagLength: TAG_BYTES });
  cipher.setAAD(boundTo(master.id, owner));
  const data = Buffer.concat([cipher.update(JSON.stringify(secrets), "utf8"), cipher.final()]);
  return [master.id, iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), data.toString("base64url")].join(".");
}

export interface OpenedSecret {
  secrets: Record<string, string>;
  /** Se cifró con una clave maestra anterior: hay que volver a cifrarlo. */
  outdated: boolean;
}

/** Null si no se puede descifrar: la clave maestra ya no está o lo guardado no es de esta conexión. */
export function openSecret(sealed: string, owner: SecretOwner): OpenedSecret | null {
  const keys = masterKeys();
  const [keyId, iv, tag, data] = sealed.split(".");
  const master = keys.find((k) => k.id === keyId);
  if (!master || !iv || !tag || !data) return null;
  try {
    const decipher = createDecipheriv("aes-256-gcm", master.key, Buffer.from(iv, "base64url"), { authTagLength: TAG_BYTES });
    decipher.setAAD(boundTo(master.id, owner));
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    const text = Buffer.concat([decipher.update(Buffer.from(data, "base64url")), decipher.final()]).toString("utf8");
    return { secrets: JSON.parse(text) as Record<string, string>, outdated: master !== keys[0] };
  } catch {
    return null;
  }
}
