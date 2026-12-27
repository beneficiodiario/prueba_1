import sharp from "sharp";
import { randomUUID } from "node:crypto";
import { deflateSync } from "node:zlib";
import { addDays, todayISO } from "@/lib/dates";
import { mergeCategories } from "@/lib/categories";
import type { KV } from "@/lib/kv";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { saveRuleForUser } from "@/features/rules/server/rules";
import { createTagForUser } from "@/features/rules/server/tags";
import { createTestUser, setupTestDb, tables } from "@/test/db";
import { ApiError } from "@/server/api";
import { countUserFiles, deleteFile, MAX_STORED_FILE_BYTES, readStoredFile, saveFile, storageKey } from "@/server/storage";
import { sanitizeAiReceipt } from "../ai-sanitize";
import { renderReceipt } from "../test-utils/synth-receipt";
import { detectImageType, MAX_RECEIPT_BYTES, normalizeReceiptImage, STORED_LONG_EDGE } from "./image";
import {
  deleteReceipt,
  deleteReceiptsForTransaction,
  getReceiptImage,
  listRecentReceipts,
  MAX_RECEIPT_PHOTOS_PER_USER,
  MAX_STORED_OCR_CHARS,
  saveScannedReceipt as saveReceipt,
} from "./service";
import { MAX_BODY_BYTES, readReceiptUpload } from "./upload";
import * as transactions from "@/server/transactions";

vi.mock("@/server/transactions", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/server/transactions")>();
  return { ...original, createTransaction: vi.fn(original.createTransaction) };
});

/**
 * `getUserCategories` lo está portando a Redis otra persona. Si su módulo aún no carga
 * (importa el ORM antiguo), se usa una versión equivalente sobre `tables.categories`;
 * en cuanto esté portado, el test usa la real.
 */
vi.mock("@/features/transactions/queries", async (importOriginal) => {
  try {
    return await importOriginal<typeof import("@/features/transactions/queries")>();
  } catch {
    const { tables: t } = await import("@/lib/db");
    return {
      getUserCategories: async (userId: string) =>
        mergeCategories((await t.categories.all(userId)).sort((a, b) => a.createdAt - b.createdAt)),
    };
  }
});

beforeAll(async () => {
  await setupTestDb();
});

afterEach(() => {
  vi.restoreAllMocks();
});

/** Guarda un ticket que tiene que quedar con su foto. */
async function saveScannedReceipt(...args: Parameters<typeof saveReceipt>) {
  const { receiptId, transactionId } = await saveReceipt(...args);
  if (!receiptId) throw new Error("El ticket se ha guardado sin foto.");
  return { receiptId, transactionId };
}

/** JPEG de 3000×2000 con EXIF (orientación 6 = girar 90°) y datos de cámara. */
async function photoWithExif(): Promise<Buffer> {
  return sharp({ create: { width: 3000, height: 2000, channels: 3, background: "#f4f1ea" } })
    .jpeg()
    .withMetadata({ orientation: 6, exif: { IFD0: { Make: "PhoneMaker", Model: "Phone X" } } })
    .toBuffer();
}

/** Ruido aleatorio a todo color: el peor caso posible para JPEG. */
async function noisyPhoto(width: number, height: number, quality: number): Promise<Buffer> {
  const px = Buffer.alloc(width * height * 3);
  let seed = 12345;
  for (let i = 0; i < px.length; i++) {
    seed = (seed * 1103515245 + 12345) >>> 0;
    px[i] = seed >>> 24;
  }
  return sharp(px, { raw: { width, height, channels: 3 } }).jpeg({ quality }).toBuffer();
}

const fields = (over: Record<string, unknown> = {}) => ({
  amountCents: 1250,
  currency: "EUR",
  date: "2026-11-20",
  time: "11:20",
  categoryId: "restaurantes",
  merchant: "Bar Pepe",
  paymentMethod: "card" as const,
  taxCents: 114,
  engine: "tesseract" as const,
  ocrText: "BAR PEPE\nTOTAL 12,50",
  parsed: {
    merchant: "Bar Pepe",
    date: "2026-11-20",
    totalCents: 1250,
    taxCents: 114,
    currency: "EUR",
    categoryId: "restaurantes",
    paymentMethod: "card" as const,
    items: [],
    confidence: 0.9,
  },
  ...over,
});

/** Cuenta las órdenes que llegan al almacén (envolviendo el driver en memoria). */
function kvBase(): KV {
  const base = (globalThis as unknown as { __caudalKV?: { base: KV } }).__caudalKV?.base;
  if (!base) throw new Error("El almacén aún no está creado.");
  return base;
}

function countCommands(): { total: () => number; byName: () => Record<string, number> } {
  const base = kvBase();
  const calls: Record<string, number> = {};
  const names = [
    "get", "mget", "set", "getdel", "del", "exists", "expire", "incr", "incrby", "compareAndDelete",
    "hget", "hmget", "hgetall", "hvals", "hkeys", "hlen", "hset", "hsetnx", "hsetIfExists", "hdel",
    "sadd", "srem", "smembers", "keys", "atomic",
  ] as const;
  for (const name of names) {
    const original = base[name] as (...args: unknown[]) => unknown;
    vi.spyOn(base, name).mockImplementation(((...args: unknown[]) => {
      calls[name] = (calls[name] ?? 0) + 1;
      return original.apply(base, args);
    }) as never);
  }
  return { total: () => Object.values(calls).reduce((a, b) => a + b, 0), byName: () => ({ ...calls }) };
}

describe("validación y re-codificación de la imagen", () => {
  it("detecta el tipo real por magic bytes", async () => {
    const png = await sharp({ create: { width: 4, height: 4, channels: 3, background: "#fff" } }).png().toBuffer();
    const webp = await sharp({ create: { width: 4, height: 4, channels: 3, background: "#fff" } }).webp().toBuffer();
    expect(detectImageType(await photoWithExif())).toBe("jpeg");
    expect(detectImageType(png)).toBe("png");
    expect(detectImageType(webp)).toBe("webp");
    const heic = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from("ftypheic"), Buffer.alloc(16)]);
    expect(detectImageType(heic)).toBe("heic");
    expect(detectImageType(Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'></svg>"))).toBeNull();
    expect(detectImageType(Buffer.from("%PDF-1.7 ......"))).toBeNull();
  });

  it("gira según EXIF, reduce a 1400 px y elimina los metadatos", async () => {
    const out = await normalizeReceiptImage(await photoWithExif());
    expect(detectImageType(out.data)).toBe("jpeg");
    expect(STORED_LONG_EDGE).toBe(1400);
    expect(out.width).toBe(933);
    expect(out.height).toBe(1400);
    const meta = await sharp(out.data).metadata();
    expect(meta.exif).toBeUndefined();
    expect(meta.orientation).toBeUndefined();
    expect(out.sizeBytes).toBe(out.data.length);
  });

  it("rechaza ficheros que no son imágenes, vacíos o demasiado grandes (4 MB)", async () => {
    expect(MAX_RECEIPT_BYTES).toBe(4 * 1024 * 1024);
    await expect(normalizeReceiptImage(Buffer.from("hola, no soy una foto"))).rejects.toMatchObject({ status: 415 });
    await expect(normalizeReceiptImage(new Uint8Array())).rejects.toMatchObject({ status: 400 });
    await expect(normalizeReceiptImage(new Uint8Array(MAX_RECEIPT_BYTES + 1))).rejects.toMatchObject({
      status: 413,
      message: expect.stringContaining("4 MB"),
    });
    // Cabecera JPEG válida pero contenido corrupto.
    const corrupt = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 7)]);
    await expect(normalizeReceiptImage(corrupt)).rejects.toBeInstanceOf(ApiError);
  });

  it("lee la subida multipart y valida el tipo de contenido", async () => {
    const form = new FormData();
    form.set("image", new Blob([new Uint8Array(await photoWithExif())], { type: "image/jpeg" }), "ticket.jpg");
    form.set("fields", JSON.stringify({ amountCents: 100 }));
    const upload = await readReceiptUpload(new Request("http://localhost/api/receipts", { method: "POST", body: form }));
    expect(upload.image.length).toBeGreaterThan(100);
    expect(upload.fields).toEqual({ amountCents: 100 });

    const json = new Request("http://localhost/api/receipts", { method: "POST", body: "{}", headers: { "content-type": "application/json" } });
    await expect(readReceiptUpload(json)).rejects.toMatchObject({ status: 415 });

    const noImage = new FormData();
    noImage.set("fields", "{}");
    await expect(readReceiptUpload(new Request("http://localhost/x", { method: "POST", body: noImage }))).rejects.toMatchObject({ status: 400 });
  });

  it("el cuerpo admitido cabe en el límite de Vercel (4,5 MB)", () => {
    expect(MAX_BODY_BYTES).toBeLessThan(4.5 * 1024 * 1024);
  });
});

describe("tamaño de la foto guardada", () => {
  it("un ticket realista queda muy por debajo de 300 KB", async () => {
    const lines = Array.from({ length: 60 }, (_, i) => `PRODUCTO ${String(i).padStart(2, "0")} ........ ${(i * 1.37).toFixed(2)}`);
    const photo = await renderReceipt(["SUPERMERCADO EL SOL", "C/ MAYOR 12 MADRID", ...lines, "TOTAL 123,45"], {
      fontSize: 44,
      noise: 14,
      shadow: true,
      rotate: 1.2,
      table: true,
      jpeg: 92,
    });
    const out = await normalizeReceiptImage(photo);
    console.info(`[medida] ticket sintético: entrada ${Math.round(photo.length / 1024)} KB → guardado ${Math.round(out.sizeBytes / 1024)} KB (${out.width}×${out.height})`);
    expect(out.sizeBytes).toBeLessThanOrEqual(300 * 1024);
    expect(Math.max(out.width, out.height)).toBe(1400);
  });

  it("una foto de ruido (peor caso) baja calidad/tamaño hasta caber y sigue siendo un JPEG válido", async () => {
    const photo = await noisyPhoto(1800, 1350, 80);
    expect(photo.length).toBeLessThanOrEqual(MAX_RECEIPT_BYTES);
    const out = await normalizeReceiptImage(photo);
    console.info(`[medida] ruido 1800×1350: entrada ${Math.round(photo.length / 1024)} KB → guardado ${Math.round(out.sizeBytes / 1024)} KB (${out.width}×${out.height})`);
    expect(MAX_STORED_FILE_BYTES).toBe(400 * 1024);
    expect(out.sizeBytes).toBeLessThanOrEqual(MAX_STORED_FILE_BYTES);
    const meta = await sharp(out.data).metadata();
    expect(meta).toMatchObject({ format: "jpeg", width: out.width, height: out.height, channels: 3 });
    expect(Math.max(out.width, out.height)).toBeGreaterThanOrEqual(800);
    expect(Math.max(out.width, out.height)).toBeLessThanOrEqual(1400);
    // Se decodifica entera sin errores.
    await expect(sharp(out.data, { failOn: "error" }).raw().toBuffer()).resolves.toBeInstanceOf(Buffer);
  });
});

describe("tickets: guardado, aislamiento entre usuarios y borrado", () => {
  it("guarda foto + ticket + gasto enlazados", async () => {
    const userId = await createTestUser();
    const saved = await saveScannedReceipt(userId, await photoWithExif(), fields());
    const receipt = await tables.receipts.get(userId, saved.receiptId);
    expect(receipt?.status).toBe("confirmed");
    expect(receipt?.transactionId).toBe(saved.transactionId);
    expect(receipt?.parsed?.totalCents).toBe(1250);
    expect(typeof receipt?.createdAt).toBe("number");
    const tx = await tables.transactions.get(userId, saved.transactionId);
    expect(tx).toMatchObject({ userId, kind: "expense", amountCents: 1250, time: "11:20", receiptId: saved.receiptId, taxCents: 114, paymentMethod: "card" });
    expect(await readStoredFile(receipt!.storageKey)).not.toBeNull();
    expect(await countUserFiles(userId)).toBe(1);

    const list = await listRecentReceipts(userId);
    expect(list[0]).toMatchObject({ id: saved.receiptId, merchant: "Bar Pepe", amountCents: 1250, transactionId: saved.transactionId });
    expect(typeof list[0].createdAt).toBe("number");
  });

  it("las reglas de la persona le ponen sus etiquetas, aunque una le haya limpiado el nombre al comercio", async () => {
    const userId = await createTestUser();
    const tag = await createTagForUser(userId, { name: "Bares" });
    const photo = await photoWithExif();
    const rule = (value: string, merchant: string | null) => ({
      match: "all",
      conditions: [{ field: "merchant", operator: "contains", value }],
      actions: { categoryId: null, tagIds: [tag.id], merchant },
    });
    await saveRuleForUser(userId, null, rule("pepe", "Casa Pepe SL"));
    const plain = await saveScannedReceipt(userId, photo, fields({ clientId: randomUUID() }));
    expect((await tables.transactions.get(userId, plain.transactionId))?.tagIds).toEqual([tag.id]);

    // La revisión ya enseña «Mesón»: la regla se cumple con lo que leyó el ticket, no con el nombre que pone ella.
    await saveRuleForUser(userId, null, rule("bar", "Mesón"));
    const renamed = await saveScannedReceipt(userId, photo, fields({ clientId: randomUUID(), merchant: "Mesón" }));
    expect(await tables.transactions.get(userId, renamed.transactionId)).toMatchObject({ merchant: "Mesón", tagIds: [tag.id] });
  });

  it("la lista va del más reciente al más antiguo, respeta el límite y usa los datos leídos si el gasto ya no está", async () => {
    const userId = await createTestUser();
    const now = vi.spyOn(Date, "now");
    const ids: string[] = [];
    for (let i = 0; i < 3; i++) {
      now.mockReturnValue(1_800_000_000_000 + i * 1000);
      ids.push((await saveScannedReceipt(userId, await photoWithExif(), fields({ merchant: `Bar ${i}` }))).receiptId);
    }
    now.mockRestore();
    const list = await listRecentReceipts(userId, 2);
    expect(list.map((r) => r.id)).toEqual([ids[2], ids[1]]);
    // Gasto borrado por fuera: el ticket muestra la lectura automática.
    const receipt = await tables.receipts.get(userId, ids[0]);
    await tables.transactions.delete(userId, receipt!.transactionId!);
    const all = await listRecentReceipts(userId);
    expect(all[2]).toMatchObject({ id: ids[0], transactionId: null, merchant: "Bar Pepe", amountCents: 1250 });
  });

  it("otro usuario no puede ver ni borrar el ticket", async () => {
    const owner = await createTestUser();
    const intruder = await createTestUser();
    const saved = await saveScannedReceipt(owner, await photoWithExif(), fields());
    expect(await getReceiptImage(intruder, saved.receiptId)).toBeNull();
    expect(await getReceiptImage(owner, saved.receiptId)).not.toBeNull();
    await expect(deleteReceipt(intruder, saved.receiptId)).rejects.toMatchObject({ status: 404 });
    expect(await listRecentReceipts(intruder)).toEqual([]);
    expect(await getReceiptImage(owner, "../../etc/passwd")).toBeNull();
    await expect(deleteReceipt(owner, "../../etc/passwd")).rejects.toMatchObject({ status: 404 });
    expect(await tables.receipts.get(owner, saved.receiptId)).not.toBeNull();
  });

  it("borrar el ticket elimina la foto y desvincula el gasto", async () => {
    const userId = await createTestUser();
    const saved = await saveScannedReceipt(userId, await photoWithExif(), fields());
    const receipt = await tables.receipts.get(userId, saved.receiptId);
    await deleteReceipt(userId, saved.receiptId);
    expect(await readStoredFile(receipt!.storageKey)).toBeNull();
    expect(await tables.receipts.get(userId, saved.receiptId)).toBeNull();
    const tx = await tables.transactions.get(userId, saved.transactionId);
    expect(tx?.receiptId).toBeNull();
    expect(await countUserFiles(userId)).toBe(0);
    await expect(deleteReceipt(userId, saved.receiptId)).rejects.toMatchObject({ status: 404 });
  });

  it("borrar un ticket cuyo gasto ya no existe también funciona", async () => {
    const userId = await createTestUser();
    const saved = await saveScannedReceipt(userId, await photoWithExif(), fields());
    await tables.transactions.delete(userId, saved.transactionId);
    await deleteReceipt(userId, saved.receiptId);
    expect(await tables.receipts.get(userId, saved.receiptId)).toBeNull();
    expect(await countUserFiles(userId)).toBe(0);
  });

  it("si los datos no son válidos o algo falla a mitad no deja fotos ni filas", async () => {
    const userId = await createTestUser();
    await expect(saveScannedReceipt(userId, await photoWithExif(), fields({ amountCents: 0 }))).rejects.toMatchObject({ status: 400 });
    await expect(saveScannedReceipt(userId, await photoWithExif(), fields({ taxCents: 5000 }))).rejects.toMatchObject({ status: 400 });
    await expect(saveScannedReceipt(userId, Buffer.from("no-image"), fields())).rejects.toMatchObject({ status: 415 });
    // Fallo a mitad: la foto y el ticket ya están guardados cuando falla la creación del gasto.
    vi.mocked(transactions.createTransaction).mockRejectedValueOnce(new Error("disco lleno"));
    await expect(saveScannedReceipt(userId, await photoWithExif(), fields())).rejects.toThrow("disco lleno");
    expect(await countUserFiles(userId)).toBe(0);
    expect(await tables.receipts.all(userId)).toEqual([]);
    expect(await tables.transactions.all(userId)).toEqual([]);
  });

  it("si falla la confirmación del ticket, deshace también el gasto", async () => {
    const userId = await createTestUser();
    const confirm = vi.spyOn(tables.receipts, "replaceIfExists").mockRejectedValueOnce(new Error("red caída"));
    await expect(saveScannedReceipt(userId, await photoWithExif(), fields())).rejects.toThrow("red caída");
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(await countUserFiles(userId)).toBe(0);
    expect(await tables.receipts.all(userId)).toEqual([]);
    expect(await tables.transactions.all(userId)).toEqual([]);
  });

  it("si la persona borra el ticket pendiente mientras se guarda, no resucita: se deshace el gasto", async () => {
    const userId = await createTestUser();
    const clientId = randomUUID();
    const original = transactions.createTransaction;
    vi.mocked(transactions.createTransaction).mockImplementationOnce(async (...args) => {
      const tx = await original(...args);
      // Borrado desde el historial justo antes de confirmar la fila.
      await deleteReceipt(userId, clientId);
      return tx;
    });
    await expect(saveScannedReceipt(userId, await photoWithExif(), fields({ clientId }))).rejects.toMatchObject({ status: 409 });
    expect(await tables.receipts.all(userId)).toEqual([]);
    expect(await tables.transactions.all(userId)).toEqual([]);
    expect(await countUserFiles(userId)).toBe(0);
  });

  it("si falla al guardar la foto, no queda la fila del ticket", async () => {
    const userId = await createTestUser();
    const base = kvBase();
    // La foto es la primera escritura atómica del guardado (fila con HSETNX, foto con MULTI).
    vi.spyOn(base, "atomic").mockRejectedValueOnce(new Error("sin conexión"));
    await expect(saveScannedReceipt(userId, await photoWithExif(), fields())).rejects.toThrow("sin conexión");
    vi.restoreAllMocks();
    expect(await countUserFiles(userId)).toBe(0);
    expect(await tables.receipts.all(userId)).toEqual([]);
    expect(await tables.transactions.all(userId)).toEqual([]);
  });
});

function crc32(buf: Buffer): number {
  let c = ~0;
  for (const byte of buf) {
    c ^= byte;
    for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
  }
  return ~c >>> 0;
}
function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
/** PNG de pocos KB que declara 30000×30000 px (bomba de descompresión). */
function pngBomb(): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(30_000, 0);
  ihdr.writeUInt32BE(30_000, 4);
  ihdr[8] = 8; // profundidad
  ihdr[9] = 2; // RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", deflateSync(Buffer.alloc(64 * 1024))),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

describe("entradas hostiles", () => {
  it("corta un cuerpo enorme sin Content-Length (por trozos) antes de leerlo entero", async () => {
    let pulled = 0;
    const chunk = new Uint8Array(1024 * 1024);
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled += chunk.length;
        if (pulled > 64 * 1024 * 1024) controller.close();
        else controller.enqueue(chunk);
      },
    });
    const req = new Request("http://localhost/api/receipts", {
      method: "POST",
      body,
      headers: { "content-type": "multipart/form-data; boundary=x" },
      duplex: "half",
    } as RequestInit & { duplex: "half" });
    await expect(readReceiptUpload(req)).rejects.toMatchObject({ status: 413, message: expect.stringContaining("4 MB") });
    expect(pulled).toBeLessThan(MAX_BODY_BYTES + 4 * 1024 * 1024);
  });

  it("rechaza Content-Length mentiroso por arriba y tipos de contenido erróneos", async () => {
    const big = new Request("http://localhost/x", {
      method: "POST",
      body: "x",
      headers: { "content-type": "multipart/form-data; boundary=x", "content-length": String(MAX_BODY_BYTES + 1) },
    });
    await expect(readReceiptUpload(big)).rejects.toMatchObject({ status: 413 });
    const none = new Request("http://localhost/x", { method: "POST", body: "x" });
    await expect(readReceiptUpload(none)).rejects.toMatchObject({ status: 415 });
  });

  it("rechaza bombas de descompresión, imágenes truncadas, SVG/GIF/TIFF y políglotas no decodificables", async () => {
    await expect(normalizeReceiptImage(pngBomb())).rejects.toMatchObject({ status: 415 });
    const jpeg = await photoWithExif();
    await expect(normalizeReceiptImage(jpeg.subarray(0, Math.floor(jpeg.length / 2)))).rejects.toMatchObject({ status: 415 });
    const gif = await sharp({ create: { width: 8, height: 8, channels: 3, background: "#fff" } }).gif().toBuffer();
    const tiff = await sharp({ create: { width: 8, height: 8, channels: 3, background: "#fff" } }).tiff().toBuffer();
    await expect(normalizeReceiptImage(gif)).rejects.toMatchObject({ status: 415 });
    await expect(normalizeReceiptImage(tiff)).rejects.toMatchObject({ status: 415 });
    const polyglot = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from("<html><script>alert(1)</script></html>".repeat(20))]);
    await expect(normalizeReceiptImage(polyglot)).rejects.toMatchObject({ status: 415 });
  });

  it("una foto válida con HTML pegado al final sale re-codificada, sin el añadido", async () => {
    const jpeg = await photoWithExif();
    const tail = Buffer.from("<svg onload=alert(1)><script>alert(1)</script>");
    const out = await normalizeReceiptImage(Buffer.concat([jpeg, tail]));
    expect(out.data.includes(tail)).toBe(false);
    expect(detectImageType(out.data)).toBe("jpeg");
  });

  it("elimina GPS y perfil ICC; CMYK, gris y PNG de 16 bits salen como JPEG sRGB de 8 bits", async () => {
    const withGps = await sharp({ create: { width: 400, height: 300, channels: 3, background: "#eee" } })
      .jpeg()
      .withMetadata({ exif: { IFD3: { GPSLatitudeRef: "N", GPSLatitude: "40/1 25/1 0/1", GPSLongitudeRef: "W", GPSLongitude: "3/1 42/1 0/1" } } })
      .toBuffer();
    expect((await sharp(withGps).metadata()).exif).toBeDefined();
    const clean = await sharp((await normalizeReceiptImage(withGps)).data).metadata();
    expect(clean.exif).toBeUndefined();
    expect(clean.icc).toBeUndefined();

    const cmyk = await sharp({ create: { width: 300, height: 300, channels: 3, background: "#3366cc" } }).toColourspace("cmyk").jpeg().toBuffer();
    expect((await sharp(cmyk).metadata()).space).toBe("cmyk");
    const fromCmyk = await sharp((await normalizeReceiptImage(cmyk)).data).metadata();
    expect(fromCmyk).toMatchObject({ format: "jpeg", space: "srgb", channels: 3 });

    const gray = await sharp({ create: { width: 300, height: 300, channels: 3, background: "#888" } }).toColourspace("b-w").png().toBuffer();
    const fromGray = await sharp((await normalizeReceiptImage(gray)).data).metadata();
    expect(fromGray).toMatchObject({ format: "jpeg", channels: 3 });

    const png16 = await sharp({ create: { width: 300, height: 300, channels: 4, background: "#ffffff80" } }).png().toColourspace("rgb16").toBuffer();
    const from16 = await sharp((await normalizeReceiptImage(png16)).data).metadata();
    expect(from16).toMatchObject({ format: "jpeg", depth: "uchar", channels: 3 });
  });
});

describe("validación al guardar", () => {
  it("la categoría tiene que ser de gasto y propia o predefinida", async () => {
    const owner = await createTestUser();
    const other = await createTestUser();
    const now = Date.now();
    const foreign = { id: randomUUID(), userId: other, kind: "expense" as const, name: "Ajena", icon: "tag", color: "#00b4d8", createdAt: now };
    const mine = { id: randomUUID(), userId: owner, kind: "expense" as const, name: "Gimnasio", icon: "dumbbell", color: "#00b4d8", createdAt: now };
    const myIncome = { id: randomUUID(), userId: owner, kind: "income" as const, name: "Clases", icon: "tag", color: "#00b4d8", createdAt: now };
    await tables.categories.put(other, foreign);
    await tables.categories.putMany(owner, [mine, myIncome]);
    await expect(saveScannedReceipt(owner, await photoWithExif(), fields({ categoryId: "nomina" }))).rejects.toMatchObject({ status: 400 });
    await expect(saveScannedReceipt(owner, await photoWithExif(), fields({ categoryId: foreign.id }))).rejects.toMatchObject({ status: 400 });
    await expect(saveScannedReceipt(owner, await photoWithExif(), fields({ categoryId: myIncome.id }))).rejects.toMatchObject({ status: 400 });
    await expect(saveScannedReceipt(owner, await photoWithExif(), fields({ categoryId: "inventada" }))).rejects.toMatchObject({ status: 400 });
    const ok = await saveScannedReceipt(owner, await photoWithExif(), fields({ categoryId: mine.id }));
    expect(ok.transactionId).toBeTruthy();
    expect(await tables.receipts.all(owner)).toHaveLength(1);
    expect(await countUserFiles(owner)).toBe(1);
  });

  it("rechaza fechas futuras o absurdas y monedas fuera de la lista", async () => {
    const userId = await createTestUser();
    const photo = await photoWithExif();
    await expect(saveScannedReceipt(userId, photo, fields({ date: addDays(todayISO(), 3) }))).rejects.toMatchObject({ status: 400 });
    await expect(saveScannedReceipt(userId, photo, fields({ date: "1999-12-31" }))).rejects.toMatchObject({ status: 400 });
    await expect(saveScannedReceipt(userId, photo, fields({ currency: "XXX" }))).rejects.toMatchObject({ status: 400 });
    await expect(saveScannedReceipt(userId, photo, fields({ ocrText: "x".repeat(20_001) }))).rejects.toMatchObject({ status: 400 });
    expect(await tables.receipts.all(userId)).toEqual([]);
  });

  it("una lectura automática inválida no impide guardar: se descarta; el texto del OCR se recorta", async () => {
    const userId = await createTestUser();
    const bad = { ...fields().parsed, taxCents: 1e25, items: [{ description: "x".repeat(500), amountCents: 1 }] };
    const saved = await saveScannedReceipt(userId, await photoWithExif(), fields({ parsed: bad, ocrText: "y".repeat(15_000) }));
    const row = await tables.receipts.get(userId, saved.receiptId);
    expect(row?.parsed).toBeNull();
    expect(row?.ocrText).toHaveLength(MAX_STORED_OCR_CHARS);
  });

  it("doble envío con el mismo clientId crea un único gasto", async () => {
    const userId = await createTestUser();
    const clientId = randomUUID();
    const photo = await photoWithExif();
    const [a, b] = await Promise.allSettled([
      saveScannedReceipt(userId, photo, fields({ clientId })),
      saveScannedReceipt(userId, photo, fields({ clientId })),
    ]);
    const ok = [a, b].filter((r) => r.status === "fulfilled");
    expect(ok.length).toBeGreaterThanOrEqual(1);
    for (const r of [a, b]) if (r.status === "rejected") expect(r.reason).toMatchObject({ status: 409 });
    // Reintento después (p. ej. se cortó la red al recibir la respuesta): devuelve lo ya guardado.
    const again = await saveScannedReceipt(userId, photo, fields({ clientId }));
    expect(again.receiptId).toBe(clientId);
    const txs = await tables.transactions.all(userId);
    expect(txs).toHaveLength(1);
    expect(txs[0].id).toBe(again.transactionId);
    const row = await tables.receipts.get(userId, clientId);
    expect(await readStoredFile(row!.storageKey)).not.toBeNull();
    expect(await countUserFiles(userId)).toBe(1);
    // Mientras el primer envío sigue a medias, un segundo recibe 409 y no crea nada.
    const pendingId = randomUUID();
    await tables.receipts.put(userId, { ...row!, id: pendingId, storageKey: storageKey(userId, pendingId), status: "pending", transactionId: null });
    await expect(saveScannedReceipt(userId, photo, fields({ clientId: pendingId }))).rejects.toMatchObject({ status: 409 });
    expect(await tables.transactions.all(userId)).toHaveLength(1);
    // El mismo clientId en otra cuenta es independiente: no devuelve nada de la primera.
    const intruder = await createTestUser();
    const theirs = await saveScannedReceipt(intruder, photo, fields({ clientId }));
    expect(theirs.transactionId).not.toBe(again.transactionId);
    expect(await tables.transactions.get(intruder, again.transactionId)).toBeNull();
    expect(await tables.transactions.all(userId)).toHaveLength(1);
  });

  it(`cupo: como mucho ${MAX_RECEIPT_PHOTOS_PER_USER} tickets con foto por persona`, async () => {
    expect(MAX_RECEIPT_PHOTOS_PER_USER).toBe(120);
    const userId = await createTestUser();
    const tiny = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
    for (let i = 0; i < MAX_RECEIPT_PHOTOS_PER_USER; i++) await saveFile(storageKey(userId, `relleno-${i}`), tiny);
    expect(await countUserFiles(userId)).toBe(MAX_RECEIPT_PHOTOS_PER_USER);
    // El gasto se guarda igual, sin foto ni ticket, y repetir el envío no lo duplica.
    const clientId = randomUUID();
    const photo = await photoWithExif();
    const saved = await saveReceipt(userId, photo, fields({ clientId }));
    expect(saved).toEqual({ receiptId: null, transactionId: clientId, photoSkipped: expect.stringContaining("Borra alguna antigua") });
    await saveReceipt(userId, photo, fields({ clientId }));
    await deleteFile(storageKey(userId, "relleno-0"));
    await saveReceipt(userId, photo, fields({ clientId }));
    expect(await tables.receipts.all(userId)).toEqual([]);
    expect(await tables.transactions.all(userId)).toMatchObject([{ id: clientId, receiptId: null }]);
    expect(await countUserFiles(userId)).toBe(MAX_RECEIPT_PHOTOS_PER_USER - 1);
    // Otra persona no se ve afectada.
    const other = await createTestUser();
    await expect(saveReceipt(other, await photoWithExif(), fields())).resolves.toBeTruthy();
  });
});

describe("borrar un movimiento con ticket", () => {
  it("deleteReceiptsForTransaction borra ticket y foto, solo del propietario", async () => {
    const userId = await createTestUser();
    const intruder = await createTestUser();
    const saved = await saveScannedReceipt(userId, await photoWithExif(), fields());
    const other = await saveScannedReceipt(userId, await photoWithExif(), fields());
    const row = await tables.receipts.get(userId, saved.receiptId);
    expect(await deleteReceiptsForTransaction(intruder, saved.transactionId)).toBe(0);
    expect(await readStoredFile(row!.storageKey)).not.toBeNull();
    expect(await deleteReceiptsForTransaction(userId, saved.transactionId)).toBe(1);
    expect(await readStoredFile(row!.storageKey)).toBeNull();
    expect(await tables.receipts.get(userId, saved.receiptId)).toBeNull();
    expect(await deleteReceiptsForTransaction(userId, saved.transactionId)).toBe(0);
    // El otro ticket sigue intacto.
    expect(await tables.receipts.get(userId, other.receiptId)).not.toBeNull();
    expect(await countUserFiles(userId)).toBe(1);
  });

  it("borra varios tickets del mismo movimiento con un único borrado de filas", async () => {
    const userId = await createTestUser();
    const saved = await saveScannedReceipt(userId, await photoWithExif(), fields());
    const base = await tables.receipts.get(userId, saved.receiptId);
    const extra = [randomUUID(), randomUUID()];
    for (const id of extra) {
      await saveFile(storageKey(userId, id), Buffer.from([0xff, 0xd8, 0xff, 0xd9]));
      await tables.receipts.put(userId, { ...base!, id, storageKey: storageKey(userId, id) });
    }
    const deleteMany = vi.spyOn(tables.receipts, "deleteMany");
    expect(await deleteReceiptsForTransaction(userId, saved.transactionId)).toBe(3);
    expect(deleteMany).toHaveBeenCalledTimes(1);
    expect(await tables.receipts.all(userId)).toEqual([]);
    expect(await countUserFiles(userId)).toBe(0);
  });
});

describe("coste en órdenes a Redis", () => {
  it("guardar, listar, servir la foto y borrar cuestan unas pocas órdenes", async () => {
    const userId = await createTestUser();
    const photo = await photoWithExif();
    const report: Record<string, number> = {};

    let counter = countCommands();
    const saved = await saveScannedReceipt(userId, photo, fields({ clientId: randomUUID() }));
    report.save = counter.total();
    vi.restoreAllMocks();

    counter = countCommands();
    await listRecentReceipts(userId, 20);
    report.list = counter.total();
    vi.restoreAllMocks();

    counter = countCommands();
    expect(await getReceiptImage(userId, saved.receiptId)).not.toBeNull();
    report.image = counter.total();
    vi.restoreAllMocks();

    counter = countCommands();
    await deleteReceipt(userId, saved.receiptId);
    report.delete = counter.total();
    vi.restoreAllMocks();

    counter = countCommands();
    await deleteReceiptsForTransaction(userId, "tx-sin-ticket");
    report.deleteForTransactionWithoutReceipt = counter.total();
    vi.restoreAllMocks();

    console.info("[medida] órdenes a Redis:", JSON.stringify(report));
    // Guardar: ¿ya guardado, con o sin foto? (2) + fila (1) + foto bajo el cerrojo "fotos" (cerrojo, índice, contador global,
    // escritura atómica, soltar = 5) + gasto (2) + confirmar (1). Es el PRIMER movimiento de la
    // cuenta: +1 para ver si vino invitada (los siguientes no cuestan nada extra). Y las reglas, que ponen las etiquetas (1).
    expect(report.save).toBeLessThanOrEqual(13);
    expect(report.list).toBe(2);
    expect(report.image).toBe(1);
    // Borrar: fila (1) + desvincular el gasto (2) + foto bajo cerrojo (4) + fila (1).
    expect(report.delete).toBeLessThanOrEqual(8);
    expect(report.deleteForTransactionWithoutReceipt).toBe(1);
  });
});

describe("respuesta de la IA", () => {
  it("quita caracteres de control/bidi y limita la moneda a las admitidas", () => {
    const p = sanitizeAiReceipt(
      {
        merchant: "Bar‮ Pepe\u0000",
        date: "2026-11-02",
        time: null,
        total: 10,
        tax: null,
        currency: "BTC",
        category: "restaurantes",
        payment_method: null,
        items: [{ description: "Caf\u0007é​ solo", amount: 1.5 }],
      },
      { today: "2026-12-02" },
    );
    expect(p.merchant).toBe("Bar Pepe");
    // Sin moneda reconocible no se supone el euro: la decide `settleCurrency`.
    expect(p.currency).toBeNull();
    expect(p.items[0].description).toBe("Caf é solo");
  });

  it("normaliza y descarta datos imposibles", () => {
    const p = sanitizeAiReceipt(
      {
        merchant: "MERCADONA, S.A.",
        date: "2027-01-01",
        time: "25:10",
        total: 23.456,
        tax: 99,
        currency: "eur",
        category: "inventada",
        payment_method: "card",
        items: [{ description: " Leche ", amount: 1.2 }, { description: "", amount: 3 }],
      },
      { today: "2026-12-02" },
    );
    expect(p).toMatchObject({ merchant: "Mercadona", date: null, time: null, totalCents: 2346, taxCents: null, currency: "EUR", categoryId: null, paymentMethod: "card" });
    expect(p.items).toEqual([{ description: "Leche", amountCents: 120 }]);
  });

  it("el tope de importe depende de la moneda, y un $ sin país se deja para después", () => {
    const read = (total: number, currency: string | null) =>
      sanitizeAiReceipt({ merchant: "Tienda", date: null, time: null, total, tax: null, currency, category: null, payment_method: null, items: [] });
    expect(read(85_000, "EUR").totalCents).toBeNull();
    expect(read(85_000, "COP").totalCents).toBe(8_500_000);
    expect(read(98_400, "JPY").totalCents).toBe(98_400);
    expect(read(9_000_000_000, "IDR").totalCents).toBeNull();
    expect(read(250, "$")).toMatchObject({ currency: "$", totalCents: 25_000 });
  });

  it("acepta una respuesta correcta", () => {
    const p = sanitizeAiReceipt(
      { merchant: "Repsol", date: "2026-11-02", time: "08:14", total: 52.43, tax: 9.1, currency: "EUR", category: "combustible", payment_method: null, items: [] },
      { today: "2026-12-02" },
    );
    expect(p).toMatchObject({ totalCents: 5243, taxCents: 910, date: "2026-11-02", time: "08:14", categoryId: "combustible" });
    expect(p.confidence).toBeGreaterThan(0.9);
  });
});
