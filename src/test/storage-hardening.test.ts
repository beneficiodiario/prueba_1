import sharp from "sharp";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import {
  LockTimeoutError,
  USER_LOCK_SCOPES,
  kv,
  tables,
  takeOverUserLocks,
  userKey,
  withUserLock,
} from "@/lib/db";
import type { Transaction, Wallet } from "@/lib/db/schema";
import type { KV } from "@/lib/kv";
import {
  MAX_RECEIPT_PHOTO_BYTES_PER_USER,
  MAX_RECEIPT_PHOTOS_PER_USER,
  deleteReceipt,
  saveScannedReceipt,
} from "@/features/receipts/server/service";
import { purgeUserData, sweepUserData } from "@/server/purge";
import {
  GLOBAL_PHOTO_BYTES_KEY,
  MAX_STORED_FILE_BYTES,
  countUserFiles,
  deleteFile,
  deleteUserFiles,
  getGlobalPhotoBytes,
  getUserStorageUsage,
  photoStorageBudgetBytes,
  saveFile,
  storageKey,
  storedSize,
} from "@/server/storage";
import { MAX_TRANSACTIONS_PER_USER, createTransaction, updateTransaction } from "@/server/transactions";
import { createTestUser, setupTestDb } from "@/test/db";

beforeAll(async () => {
  await setupTestDb();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

/** El almacén real (sin prefijo) que hay debajo de `kv`, para espiar órdenes. */
function kvBase(): KV {
  const base = (globalThis as unknown as { __caudalKV?: { base: KV } }).__caudalKV?.base;
  if (!base) throw new Error("El almacén aún no está creado.");
  return base;
}

/** Fichero de `bytes` bytes que parece un JPEG (el almacén no lo decodifica). */
const blob = (bytes: number) => {
  const buf = Buffer.alloc(bytes, 7);
  buf[0] = 0xff;
  buf[1] = 0xd8;
  return buf;
};

const receiptFields = () => ({
  amountCents: 1250,
  currency: "EUR",
  date: "2026-11-20",
  categoryId: "restaurantes",
  engine: "tesseract" as const,
});

async function photo(): Promise<Buffer> {
  return sharp({ create: { width: 600, height: 900, channels: 3, background: "#f4f1ea" } }).jpeg().toBuffer();
}

describe("fotos: cupos por usuario", () => {
  it("límites de tickets: 120 fotos y 20 MB por persona; 400 KB por foto", () => {
    expect(MAX_RECEIPT_PHOTOS_PER_USER).toBe(120);
    expect(MAX_RECEIPT_PHOTO_BYTES_PER_USER).toBe(20 * 1024 * 1024);
    expect(MAX_STORED_FILE_BYTES).toBe(400 * 1024);
    expect(storedSize(3)).toBe(4);
    expect(storedSize(4)).toBe(8);
    expect(storedSize(MAX_STORED_FILE_BYTES)).toBe(Buffer.alloc(MAX_STORED_FILE_BYTES).toString("base64").length);
  });

  it("cupo por número de fotos (409) sin tocar lo ya guardado", async () => {
    const userId = await createTestUser();
    const quota = { maxFiles: 3, maxBytes: 10 * 1024 * 1024 };
    for (let i = 0; i < 3; i++) await saveFile(storageKey(userId, `f${i}`), blob(1000), { quota });
    await expect(saveFile(storageKey(userId, "f3"), blob(1000), { quota })).rejects.toMatchObject({ status: 409, reason: "files" });
    expect(await countUserFiles(userId)).toBe(3);
    // Sustituir una foto que ya existe no cuenta como una más.
    await expect(saveFile(storageKey(userId, "f0"), blob(2000), { quota })).resolves.toBeUndefined();
    expect(await getUserStorageUsage(userId)).toEqual({ files: 3, bytes: storedSize(2000) + 2 * storedSize(1000) });
  });

  it("cupo por espacio (409): cuenta lo que ocupa guardado (base64)", async () => {
    const userId = await createTestUser();
    const quota = { maxFiles: 100, maxBytes: storedSize(10_000) * 2 };
    await saveFile(storageKey(userId, "a"), blob(10_000), { quota });
    await saveFile(storageKey(userId, "b"), blob(10_000), { quota });
    await expect(saveFile(storageKey(userId, "c"), blob(10), { quota })).rejects.toMatchObject({ status: 409, reason: "bytes" });
    expect(await getUserStorageUsage(userId)).toEqual({ files: 2, bytes: storedSize(10_000) * 2 });
  });

  it("subidas simultáneas no se pasan del cupo (comprobar y reservar va bajo el cerrojo)", async () => {
    const userId = await createTestUser();
    const before = await getGlobalPhotoBytes();
    const quota = { maxFiles: 4, maxBytes: 10 * 1024 * 1024 };
    const results = await Promise.allSettled(
      Array.from({ length: 10 }, (_, i) => saveFile(storageKey(userId, `p${i}`), blob(5000), { quota })),
    );
    const ok = results.filter((r) => r.status === "fulfilled").length;
    expect(ok).toBe(4);
    for (const r of results) if (r.status === "rejected") expect(r.reason).toMatchObject({ status: 409 });
    expect(await getUserStorageUsage(userId)).toEqual({ files: 4, bytes: 4 * storedSize(5000) });
    expect(await getGlobalPhotoBytes()).toBe(before + 4 * storedSize(5000));

    const bytesQuota = { maxFiles: 100, maxBytes: storedSize(5000) * 6 };
    const more = await Promise.allSettled(
      Array.from({ length: 8 }, (_, i) => saveFile(storageKey(userId, `q${i}`), blob(5000), { quota: bytesQuota })),
    );
    expect(more.filter((r) => r.status === "fulfilled").length).toBe(2);
    expect((await getUserStorageUsage(userId)).bytes).toBe(6 * storedSize(5000));
    await deleteUserFiles(userId);
    expect(await getGlobalPhotoBytes()).toBe(before);
  });

  it("sin espacio, el escáner guarda el gasto sin la foto y lo explica", async () => {
    const userId = await createTestUser();
    const big = blob(MAX_STORED_FILE_BYTES);
    const fill = Math.floor(MAX_RECEIPT_PHOTO_BYTES_PER_USER / storedSize(big.length));
    for (let i = 0; i < fill; i++) await saveFile(storageKey(userId, `lleno-${i}`), big);
    // Un último fichero deja libres menos de 8 bytes.
    const remaining = MAX_RECEIPT_PHOTO_BYTES_PER_USER - fill * storedSize(big.length);
    await saveFile(storageKey(userId, "resto"), blob(Math.floor(remaining / 4) * 3));
    expect(MAX_RECEIPT_PHOTO_BYTES_PER_USER - (await getUserStorageUsage(userId)).bytes).toBeLessThan(8);
    // El gasto se guarda igual: solo se queda fuera la foto, y se dice por qué.
    const saved = await saveScannedReceipt(userId, await photo(), receiptFields());
    expect(saved).toMatchObject({ receiptId: null, photoSkipped: expect.stringContaining("20 MB") });
    expect(await tables.receipts.all(userId)).toEqual([]);
    expect((await tables.transactions.all(userId)).map((t) => t.id)).toEqual([saved.transactionId]);
    expect(await countUserFiles(userId)).toBe(fill + 1);
    await purgeUserData(userId);
  });
});

describe("fotos: presupuesto global de la instalación", () => {
  it("por defecto 150 MB; PHOTO_STORAGE_BUDGET_MB lo cambia", () => {
    expect(photoStorageBudgetBytes({} as NodeJS.ProcessEnv)).toBe(150 * 1024 * 1024);
    expect(photoStorageBudgetBytes({ PHOTO_STORAGE_BUDGET_MB: "40" } as unknown as NodeJS.ProcessEnv)).toBe(40 * 1024 * 1024);
    expect(photoStorageBudgetBytes({ PHOTO_STORAGE_BUDGET_MB: "nada" } as unknown as NodeJS.ProcessEnv)).toBe(150 * 1024 * 1024);
    expect(photoStorageBudgetBytes({ PHOTO_STORAGE_BUDGET_MB: "-1" } as unknown as NodeJS.ProcessEnv)).toBe(150 * 1024 * 1024);
  });

  it("al agotarse no se guardan más fotos de NADIE (503) y se recupera al borrar", async () => {
    await setupTestDb();
    vi.stubEnv("PHOTO_STORAGE_BUDGET_MB", "1");
    const ana = await createTestUser();
    const luis = await createTestUser();
    const size = 300 * 1024;
    await saveFile(storageKey(ana, "a1"), blob(size));
    // Luis llena lo que queda hasta dejar menos de 8 bytes libres.
    let rest = 0;
    for (let i = 0; photoStorageBudgetBytes() - (await getGlobalPhotoBytes()) >= 8; i++) {
      const chunk = Math.min(MAX_STORED_FILE_BYTES, Math.floor((photoStorageBudgetBytes() - (await getGlobalPhotoBytes())) / 4) * 3);
      await saveFile(storageKey(luis, `l${i}`), blob(chunk));
      rest += storedSize(chunk);
    }
    expect(await getGlobalPhotoBytes()).toBe(storedSize(size) + rest);
    await expect(saveFile(storageKey(luis, "otra"), blob(10))).rejects.toMatchObject({ status: 503, reason: "global" });
    const saved = await saveScannedReceipt(ana, await photo(), receiptFields());
    expect(saved).toMatchObject({ receiptId: null, photoSkipped: "Ahora mismo no queda espacio para más fotos de tickets." });
    expect(await tables.receipts.all(ana)).toEqual([]);
    expect((await tables.transactions.all(ana)).map((t) => t.id)).toEqual([saved.transactionId]);

    // Borrar devuelve los bytes (sin leer la foto) y vuelve a haber sitio.
    await deleteFile(storageKey(ana, "a1"));
    expect(await getGlobalPhotoBytes()).toBe(rest);
    await expect(saveScannedReceipt(ana, await photo(), receiptFields())).resolves.toMatchObject({ receiptId: expect.any(String) });
  });

  it("los contadores vuelven a su valor tras borrar, borrar dos veces a la vez y dar de baja", async () => {
    await setupTestDb();
    const ana = await createTestUser();
    const luis = await createTestUser();
    await saveFile(storageKey(luis, "fija"), blob(1234));
    const before = await getGlobalPhotoBytes();
    expect(before).toBe(storedSize(1234));

    for (let i = 0; i < 5; i++) await saveFile(storageKey(ana, `f${i}`), blob(1000 + i));
    const anaBytes = Array.from({ length: 5 }, (_, i) => storedSize(1000 + i)).reduce((a, b) => a + b, 0);
    expect(await getGlobalPhotoBytes()).toBe(before + anaBytes);

    // Dos borrados simultáneos del mismo fichero restan una sola vez.
    await Promise.all([deleteFile(storageKey(ana, "f0")), deleteFile(storageKey(ana, "f0"))]);
    expect(await getGlobalPhotoBytes()).toBe(before + anaBytes - storedSize(1000));
    // Sustituir una foto solo suma la diferencia.
    await saveFile(storageKey(ana, "f1"), blob(4000));
    expect(await getGlobalPhotoBytes()).toBe(before + anaBytes - storedSize(1000) - storedSize(1001) + storedSize(4000));

    await purgeUserData(ana);
    expect(await getGlobalPhotoBytes()).toBe(before);
    expect(await kv.keys(`${userKey(ana, "")}*`)).toEqual([]);
    expect(await getUserStorageUsage(luis)).toEqual({ files: 1, bytes: storedSize(1234) });
  });

  it("el contador nunca queda negativo aunque se haya desajustado", async () => {
    await setupTestDb();
    const ana = await createTestUser();
    await saveFile(storageKey(ana, "x"), blob(3000));
    await kv.set(GLOBAL_PHOTO_BYTES_KEY, 10); // desajuste (p. ej. tocado a mano)
    await deleteUserFiles(ana);
    expect(await kv.get(GLOBAL_PHOTO_BYTES_KEY)).toBe(0);
    await kv.set(GLOBAL_PHOTO_BYTES_KEY, -50);
    expect(await getGlobalPhotoBytes()).toBe(0);
    expect(await kv.get(GLOBAL_PHOTO_BYTES_KEY)).toBe(0);
  });
});

describe("baja de la cuenta frente a escrituras en curso", () => {
  const wallet = (userId: string): Wallet =>
    ({ id: "w1", userId, chain: "bitcoin", address: "bc1qtest", label: "Prueba", createdAt: Date.now() }) as unknown as Wallet;

  it("la lista de cerrojos incluye todos los ámbitos que usa la app", () => {
    expect([...USER_LOCK_SCOPES].sort()).toEqual(["carteras", "diario", "fotos", "herramientas", "inversiones", "movimientos", "perfil"]);
  });

  it("una escritura bajo cerrojo que llega durante o después de la baja falla y no deja claves", async () => {
    const userId = await createTestUser();
    await tables.transactions.put(userId, { id: "t1", userId } as unknown as Transaction);
    await saveFile(storageKey(userId, "foto"), blob(500));

    // Durante: la baja ya ha ocupado los cerrojos cuando llega la sincronización.
    const purge = purgeUserData(userId);
    const lateSync = withUserLock(userId, "carteras", () => tables.wallets.put(userId, wallet(userId)), { waitMs: 300 });
    const latePhoto = saveFile(storageKey(userId, "tarde"), blob(500));
    await purge;
    await expect(lateSync).rejects.toBeInstanceOf(LockTimeoutError);
    await expect(latePhoto).rejects.toMatchObject({ status: 409 });

    // Después: igual.
    for (const scope of USER_LOCK_SCOPES) {
      await expect(withUserLock(userId, scope, () => kv.set(userKey(userId, "settings"), { x: 1 }), { waitMs: 200 })).rejects.toBeInstanceOf(
        LockTimeoutError,
      );
    }
    expect(await kv.keys(`${userKey(userId, "")}*`)).toEqual([]);
  });

  it("quien ya tenía el cerrojo termina antes de que la baja borre: no quedan claves huérfanas", async () => {
    const userId = await createTestUser();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const inFlight = withUserLock(userId, "carteras", async () => {
      await gate;
      await tables.wallets.put(userId, wallet(userId));
    });
    await new Promise((r) => setTimeout(r, 20));
    const purge = purgeUserData(userId);
    setTimeout(release, 150);
    await Promise.all([inFlight, purge]);
    expect(await kv.keys(`${userKey(userId, "")}*`)).toEqual([]);
  });

  it("si quien tiene el cerrojo no lo suelta a tiempo, la baja se lo quita", async () => {
    const userId = await createTestUser();
    await kv.set(`lock:${userKey(userId, "inversiones")}`, "colgado", { ex: 60 });
    const token = await takeOverUserLocks(userId, { waitMs: 100 });
    expect(token).toMatch(/^purge:/);
    expect(await kv.get(`lock:${userKey(userId, "inversiones")}`)).toBe(token);
  });

  it("si la baja falla a mitad, suelta los cerrojos: la cuenta sigue existiendo y puede seguir escribiendo", async () => {
    const userId = await createTestUser();
    await tables.transactions.put(userId, { id: "t1", userId } as unknown as Transaction);
    // Falla el borrado de las tablas (p. ej. un corte con la base de datos).
    vi.spyOn(kvBase(), "atomic").mockRejectedValueOnce(new Error("sin conexión"));
    await expect(purgeUserData(userId)).rejects.toThrow("sin conexión");

    // Los datos siguen ahí y los cerrojos están libres: no hay que esperar 90 s.
    expect(await tables.transactions.get(userId, "t1")).not.toBeNull();
    for (const scope of USER_LOCK_SCOPES) {
      expect(await kv.get(`lock:${userKey(userId, scope)}`)).toBeNull();
      await expect(withUserLock(userId, scope, async () => "ok", { waitMs: 200 })).resolves.toBe("ok");
    }
    // Repetir la baja la completa.
    await purgeUserData(userId);
    expect(await kv.keys(`${userKey(userId, "")}*`)).toEqual([]);
  });

  it("el barrido posterior a la baja recoge lo que una petición en marcha escribió después (con sus fotos)", async () => {
    const userId = await createTestUser();
    await purgeUserData(userId);
    const before = await getGlobalPhotoBytes();
    // Escrituras sin cerrojo que llegan tarde (la sesión aún valía cuando empezaron).
    await kv.set(userKey(userId, "settings"), { currency: "EUR" });
    await kv.atomic([
      { op: "set", key: userKey(userId, "img:tarde.jpg"), value: "AAAA" },
      { op: "hset", key: userKey(userId, "imgs"), field: "tarde.jpg", value: 400 },
      { op: "incrby", key: GLOBAL_PHOTO_BYTES_KEY, by: 400 },
    ]);
    await sweepUserData(userId);
    expect(await kv.keys(`${userKey(userId, "")}*`)).toEqual([]);
    expect(await getGlobalPhotoBytes()).toBe(before);
  });
});

const HALF_SAVED_ID = "11111111-2222-4333-8444-555555555555";

describe("guardar un ticket que falla a mitad", () => {
  it("si no se puede borrar la foto al deshacer, la fila se conserva para poder borrar el ticket después", async () => {
    const userId = await createTestUser();
    const image = await photo();
    // El gasto no se puede crear y, al deshacer, el borrado de la foto también falla.
    vi.spyOn(tables.transactions, "insertIfAbsent").mockRejectedValueOnce(new Error("sin conexión"));
    const base = kvBase();
    const realAtomic = base.atomic.bind(base);
    let calls = 0;
    vi.spyOn(base, "atomic").mockImplementation(async (ops) => {
      calls += 1;
      // 1ª llamada: guardar la foto. 2ª: borrarla al deshacer → falla.
      if (calls === 2) throw new Error("sin conexión");
      return realAtomic(ops);
    });
    await expect(saveScannedReceipt(userId, image, { ...receiptFields(), clientId: HALF_SAVED_ID })).rejects.toThrow("sin conexión");
    vi.restoreAllMocks();

    // La foto sigue guardada (cuenta en el cupo), y su fila también: el ticket se puede borrar.
    expect(await countUserFiles(userId)).toBe(1);
    const row = await tables.receipts.get(userId, HALF_SAVED_ID);
    expect(row).toMatchObject({ status: "pending", transactionId: null });
    await deleteReceipt(userId, HALF_SAVED_ID);
    expect(await countUserFiles(userId)).toBe(0);
    expect(await tables.receipts.get(userId, HALF_SAVED_ID)).toBeNull();
  });
});

describe("actualizar nunca resucita una fila borrada", () => {
  it("UserTable.update y updateTransaction devuelven null / 404 si la fila se borró entretanto", async () => {
    const userId = await createTestUser();
    const tx = await createTransaction(userId, { kind: "expense", amountCents: 100, date: "2026-11-01", categoryId: "ocio" });

    // Se borra justo entre la lectura y la escritura.
    const realGet = tables.transactions.get;
    vi.spyOn(tables.transactions, "get").mockImplementationOnce(async (u, id) => {
      const row = await realGet(u, id);
      await tables.transactions.delete(u, id);
      return row;
    });
    await expect(updateTransaction(userId, tx.id, { amountCents: 200 })).rejects.toMatchObject({ status: 404 });
    expect(await tables.transactions.get(userId, tx.id)).toBeNull();

    const again = await createTransaction(userId, { kind: "expense", amountCents: 100, date: "2026-11-01", categoryId: "ocio" });
    const base = kvBase();
    const realHget = base.hget.bind(base);
    vi.spyOn(base, "hget").mockImplementationOnce(async (key, field) => {
      const row = await realHget(key, field);
      await tables.transactions.delete(userId, again.id);
      return row as never;
    });
    expect(await tables.transactions.update(userId, again.id, { amountCents: 300 })).toBeNull();
    expect(await tables.transactions.get(userId, again.id)).toBeNull();
  });

  it("el tope de movimientos por persona es 5.000", () => {
    expect(MAX_TRANSACTIONS_PER_USER).toBe(5_000);
  });
});

describe("cerrojos", () => {
  it("al esperar un cerrojo ocupado hace como mucho 12 intentos", async () => {
    const userId = await createTestUser();
    await kv.set(`lock:${userKey(userId, "movimientos")}`, "otro", { ex: 60 });
    const set = vi.spyOn(kvBase(), "set");
    await expect(withUserLock(userId, "movimientos", async () => 1, { waitMs: 60_000 })).rejects.toBeInstanceOf(LockTimeoutError);
    expect(set.mock.calls.length).toBe(12);
  }, 40_000);
});
