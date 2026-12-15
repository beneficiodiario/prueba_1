import "server-only";
import { mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { IMAGES_KEY, IMAGE_INDEX_KEY, LockTimeoutError, kv, userKey, withUserLock, type KVOp } from "@/lib/db";
import { ApiError } from "./api";
import { tr } from "./i18n";

/**
 * Almacén de ficheros privados (fotos de tickets).
 *
 *  - "kv" (por defecto): la foto se guarda en la base de datos Upstash Redis, una clave por
 *    foto (`u:<userId>:img:<fichero>`, imagen en base64) más un índice por usuario
 *    (`u:<userId>:imgs`, hash fichero → bytes guardados). Así funciona en Vercel, donde no hay
 *    disco persistente, y ninguna clave crece sin límite. Un contador global
 *    (`stats:img:bytes`) suma lo que ocupan las fotos de TODA la instalación: al llegar al
 *    presupuesto (`PHOTO_STORAGE_BUDGET_MB`, 150 MB por defecto) no se guardan más fotos y
 *    queda sitio para filas, sesiones y códigos. Foto, índice y contador se escriben y se
 *    borran siempre juntos, en una sola operación atómica.
 *  - "disk" (STORAGE_DRIVER=disk): disco local en `./data/uploads` (UPLOADS_DIR), para
 *    servidores propios con volumen persistente. Se aplican los cupos por usuario; el
 *    presupuesto global no (el disco no es la base de datos).
 *
 * Los cupos por usuario se comprueban y se reservan dentro del cerrojo "fotos" del usuario,
 * así dos subidas a la vez no pueden pasarse del tope. Lo pesado (re-codificar la imagen)
 * va antes, fuera del cerrojo.
 *
 * Las claves tienen la forma "<userId>/<fichero>.<ext>" y se validan siempre.
 */
const KEY_PATTERN = /^([A-Za-z0-9_-]{1,64})\/([A-Za-z0-9_-]{1,64}\.(?:jpg|jpeg|png|webp))$/;

/** Tamaño máximo de un fichero guardado (la subida ya recomprime por debajo). En base64 ocupa ~4/3. */
export const MAX_STORED_FILE_BYTES = 400 * 1024;

/** Contador global de bytes de fotos guardados (base64) en la base de datos. */
export const GLOBAL_PHOTO_BYTES_KEY = "stats:img:bytes";
/** Presupuesto por defecto para fotos en toda la instalación (de los 250 MB del plan gratuito). */
export const DEFAULT_PHOTO_STORAGE_BUDGET_MB = 150;
/** Ámbito del cerrojo por usuario que protege cupos e índice de fotos. */
export const PHOTOS_LOCK_SCOPE = "fotos" as const;
/** Duración del cerrojo de fotos: dentro solo hay 2-3 órdenes, pero una lleva la foto entera. */
const PHOTOS_LOCK_TTL_MS = 30_000;

/** Cerrojo "fotos" del usuario; si está ocupado demasiado tiempo, 409 con un mensaje para la persona. */
async function withPhotosLock<T>(userId: string, fn: () => Promise<T>): Promise<T> {
  try {
    return await withUserLock(userId, PHOTOS_LOCK_SCOPE, fn, { ttlMs: PHOTOS_LOCK_TTL_MS });
  } catch (error) {
    if (error instanceof LockTimeoutError) throw new ApiError(409, tr(error.message, "Another operation is in progress. Try again in a few seconds."));
    throw error;
  }
}

export type StorageDriver = "kv" | "disk";

export function storageDriver(env: NodeJS.ProcessEnv = process.env): StorageDriver {
  return env.STORAGE_DRIVER?.trim().toLowerCase() === "disk" ? "disk" : "kv";
}

/** Presupuesto global de fotos en bytes (`PHOTO_STORAGE_BUDGET_MB`; un valor no válido usa el de por defecto). */
export function photoStorageBudgetBytes(env: NodeJS.ProcessEnv = process.env): number {
  const raw = env.PHOTO_STORAGE_BUDGET_MB?.trim();
  const mb = raw ? Number(raw) : NaN;
  return Math.floor((Number.isFinite(mb) && mb > 0 ? mb : DEFAULT_PHOTO_STORAGE_BUDGET_MB) * 1024 * 1024);
}

/** Lo que ocupa guardado un fichero de `rawBytes` bytes (longitud en base64). */
export function storedSize(rawBytes: number): number {
  return 4 * Math.ceil(rawBytes / 3);
}

/** Cupos por usuario que aplica `saveFile`. */
export interface StorageQuota {
  /** Número máximo de ficheros guardados. */
  maxFiles: number;
  /** Bytes máximos guardados (medidos como `storedSize`, es decir, en base64). */
  maxBytes: number;
}

export type StorageQuotaReason = "files" | "bytes" | "global";

const quotaMessages = (): Record<StorageQuotaReason, string> => ({
  files: tr(
    "Has llegado al máximo de fotos guardadas. Borra algunas antiguas para poder guardar más.",
    "You’ve reached the limit of saved photos. Delete some old ones to save more.",
  ),
  bytes: tr(
    "Tus fotos guardadas ya ocupan el máximo permitido. Borra algunas antiguas para poder guardar más.",
    "Your saved photos already take up the maximum space allowed. Delete some old ones to save more.",
  ),
  global: tr(
    "Ahora mismo no queda espacio para guardar más fotos. Inténtalo más adelante.",
    "There’s no space left for more photos right now. Try again later.",
  ),
});

/** No cabe otro fichero: cupo del usuario (409) o presupuesto global de la instalación (503). */
export class StorageQuotaError extends ApiError {
  constructor(public readonly reason: StorageQuotaReason) {
    super(reason === "global" ? 503 : 409, quotaMessages()[reason]);
    this.name = "StorageQuotaError";
  }
}

export interface StorageUsage {
  /** Ficheros guardados. */
  files: number;
  /** Bytes guardados (base64). */
  bytes: number;
}

/** Clave de una foto en la base de datos. */
function imageKey(userId: string, file: string): string {
  return `${userKey(userId, IMAGES_KEY)}:${file}`;
}

function indexKey(userId: string): string {
  return userKey(userId, IMAGE_INDEX_KEY);
}

function parseKey(key: string): { userId: string; file: string } {
  const match = KEY_PATTERN.exec(key);
  if (!match) throw new ApiError(400, tr("Ruta de fichero no válida.", "Invalid file path."));
  return { userId: match[1], file: match[2] };
}

function root(): string {
  // Ruta configurable en tiempo de ejecución: no debe arrastrar todo el proyecto al empaquetado.
  return path.resolve(/*turbopackIgnore: true*/ process.cwd(), process.env.UPLOADS_DIR?.trim() || "./data/uploads");
}

function diskPath(key: string): string {
  parseKey(key);
  const full = path.resolve(/*turbopackIgnore: true*/ root(), key);
  if (!full.startsWith(root() + path.sep)) throw new ApiError(400, tr("Ruta de fichero no válida.", "Invalid file path."));
  return full;
}

function safeUserDir(userId: string): string {
  return userId.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 64);
}

/** Construye la clave de un fichero del usuario. */
export function storageKey(userId: string, fileId: string, ext: "jpg" | "png" | "webp" = "jpg"): string {
  const safeUser = safeUserDir(userId);
  const safeFile = fileId.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 64);
  return `${safeUser}/${safeFile}.${ext}`;
}

/** Tamaños guardados por fichero (índice en Redis o ficheros en disco). */
async function userFileSizes(userId: string): Promise<Record<string, number>> {
  if (storageDriver() === "disk") {
    const dir = path.join(/*turbopackIgnore: true*/ root(), safeUserDir(userId));
    let names: string[];
    try {
      names = await readdir(dir);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return {};
      throw error;
    }
    const out: Record<string, number> = {};
    for (const name of names) {
      if (!KEY_PATTERN.test(`${safeUserDir(userId)}/${name}`)) continue;
      const info = await stat(path.join(dir, name)).catch(() => null);
      if (info?.isFile()) out[name] = storedSize(info.size);
    }
    return out;
  }
  const index = await kv.hgetall<number>(indexKey(userId));
  const out: Record<string, number> = {};
  for (const [file, size] of Object.entries(index)) out[file] = Math.max(0, Math.trunc(Number(size)) || 0);
  return out;
}

function sumSizes(sizes: Record<string, number>): number {
  return Object.values(sizes).reduce((total, size) => total + size, 0);
}

/** Ficheros y bytes guardados de un usuario. Con Redis, una orden (HGETALL del índice, valores pequeños). */
export async function getUserStorageUsage(userId: string): Promise<StorageUsage> {
  const sizes = await userFileSizes(userId);
  return { files: Object.keys(sizes).length, bytes: sumSizes(sizes) };
}

/** Bytes de fotos guardados en toda la instalación (nunca negativo; si lo fuera, se corrige). */
export async function getGlobalPhotoBytes(): Promise<number> {
  const raw = Number(await kv.get(GLOBAL_PHOTO_BYTES_KEY)) || 0;
  if (raw >= 0) return raw;
  return kv.incrby(GLOBAL_PHOTO_BYTES_KEY, 0, { min: 0 });
}

/**
 * Guarda un fichero. Comprueba y reserva el cupo dentro del cerrojo "fotos" del usuario y,
 * con Redis, escribe foto + índice + contador global en una sola operación atómica.
 * Lanza `StorageQuotaError` si no cabe (`quota` del usuario o presupuesto global).
 * Sustituir un fichero existente solo cuenta la diferencia de tamaño.
 */
export async function saveFile(key: string, data: Buffer | Uint8Array, opts: { quota?: StorageQuota } = {}): Promise<void> {
  const { userId, file } = parseKey(key);
  if (data.byteLength > MAX_STORED_FILE_BYTES) throw new ApiError(413, tr("El fichero es demasiado grande.", "The file is too large."));
  const size = storedSize(data.byteLength);
  await withPhotosLock(userId, async () => {
    const sizes = await userFileSizes(userId);
    const previous = sizes[file] ?? 0;
    const isNew = !(file in sizes);
    if (opts.quota) {
      if (isNew && Object.keys(sizes).length + 1 > opts.quota.maxFiles) throw new StorageQuotaError("files");
      if (sumSizes(sizes) - previous + size > opts.quota.maxBytes) throw new StorageQuotaError("bytes");
    }
    if (storageDriver() === "disk") {
      const full = diskPath(key);
      await mkdir(path.dirname(full), { recursive: true });
      await writeFile(full, data);
      return;
    }
    // Presupuesto global: se lee dentro del cerrojo del usuario. Entre usuarios distintos dos
    // subidas simultáneas pueden pasarse como mucho en lo que ocupan ellas (< 1 MB cada una),
    // muy por debajo del margen que deja el presupuesto (100 MB).
    const delta = size - previous;
    if (delta > 0 && (await getGlobalPhotoBytes()) + delta > photoStorageBudgetBytes()) {
      throw new StorageQuotaError("global");
    }
    const ops: KVOp[] = [
      { op: "set", key: imageKey(userId, file), value: Buffer.from(data).toString("base64") },
      { op: "hset", key: indexKey(userId), field: file, value: size },
    ];
    if (delta !== 0) ops.push({ op: "incrby", key: GLOBAL_PHOTO_BYTES_KEY, by: delta });
    await kv.atomic(ops);
  });
}

export async function readStoredFile(key: string): Promise<Buffer | null> {
  const { userId, file } = parseKey(key);
  if (storageDriver() === "disk") {
    try {
      return await readFile(diskPath(key));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw error;
    }
  }
  const base64 = await kv.get<string>(imageKey(userId, file));
  return typeof base64 === "string" ? Buffer.from(base64, "base64") : null;
}

/**
 * Borra un fichero y devuelve sus bytes al contador global, en una sola operación atómica.
 * Va bajo el cerrojo "fotos": dos borrados a la vez del mismo fichero no restan dos veces.
 * El tamaño sale del índice: no hace falta descargar la foto.
 */
export async function deleteFile(key: string): Promise<void> {
  const { userId, file } = parseKey(key);
  if (storageDriver() === "disk") {
    await rm(diskPath(key), { force: true });
    return;
  }
  await withPhotosLock(userId, async () => {
    const size = Math.max(0, Math.trunc(Number(await kv.hget<number>(indexKey(userId), file))) || 0);
    const ops: KVOp[] = [
      { op: "del", key: imageKey(userId, file) },
      { op: "hdel", key: indexKey(userId), field: file },
    ];
    if (size > 0) ops.push({ op: "incrby", key: GLOBAL_PHOTO_BYTES_KEY, by: -size });
    await kv.atomic(ops);
  });
}

/** Número de ficheros guardados de un usuario (con Redis, una orden HLEN). */
export async function countUserFiles(userId: string): Promise<number> {
  if (storageDriver() === "disk") return (await getUserStorageUsage(userId)).files;
  return kv.hlen(indexKey(userId));
}

/**
 * Borra todos los ficheros de un usuario (baja de la cuenta) y devuelve sus bytes al
 * contador global, en una sola operación atómica. No toma el cerrojo "fotos": la baja ya
 * lo tiene ocupado (ver `purgeUserData`).
 */
export async function deleteUserFiles(userId: string): Promise<void> {
  const safeUser = safeUserDir(userId);
  if (!safeUser) return;
  if (storageDriver() === "disk") {
    await rm(path.join(/*turbopackIgnore: true*/ root(), safeUser), { recursive: true, force: true });
    return;
  }
  const sizes = await userFileSizes(userId);
  const files = Object.keys(sizes);
  const total = sumSizes(sizes);
  const ops: KVOp[] = [
    ...files.map((file) => ({ op: "del" as const, key: imageKey(userId, file) })),
    { op: "del", key: indexKey(userId) },
  ];
  if (total > 0) ops.push({ op: "incrby", key: GLOBAL_PHOTO_BYTES_KEY, by: -total });
  await kv.atomic(ops);
  // Si el contador se hubiera desajustado por debajo (datos tocados a mano), nunca queda negativo.
  if (total > 0) await kv.incrby(GLOBAL_PHOTO_BYTES_KEY, 0, { min: 0 });
}
