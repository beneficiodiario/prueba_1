import { beforeAll, describe, expect, it, vi } from "vitest";
import { createTestUser, setupTestDb, tables } from "@/test/db";
import type { Receipt } from "@/lib/db/schema";
import { getTransaction, listTransactions } from "@/server/transactions";
import { updateUserSettings } from "@/server/settings";

vi.mock("@/server/market", () => ({
  getFxRate: vi.fn(async () => {
    throw new Error("market.getFxRate: sin implementar");
  }),
}));

import {
  createCategoryForUser,
  createTransactionForUser,
  deleteBudgetForUser,
  deleteCategoryForUser,
  deleteTransactionForUser,
  restoreTransactionForUser,
  saveBudgetForUser,
  updateCategoryForUser,
  updateTransactionForUser,
} from "./service";

beforeAll(async () => {
  await setupTestDb();
});

async function addReceipt(userId: string): Promise<Receipt> {
  const row: Receipt = {
    id: `r_${Math.random().toString(36).slice(2, 12)}`,
    userId,
    storageKey: `${userId}/ticket.jpg`,
    mime: "image/jpeg",
    sizeBytes: 1000,
    width: null,
    height: null,
    engine: "manual",
    ocrText: null,
    parsed: null,
    status: "confirmed",
    transactionId: null,
    createdAt: Date.now(),
  };
  await tables.receipts.put(userId, row);
  return row;
}

const base = { kind: "expense" as const, amountCents: 1250, date: "2026-11-20", categoryId: "supermercado" };

async function fieldErrorsOf(p: Promise<unknown>): Promise<Record<string, string> | undefined> {
  try {
    await p;
  } catch (e) {
    return (e as { fieldErrors?: Record<string, string> }).fieldErrors;
  }
  throw new Error("se esperaba un error");
}

describe("movimientos", () => {
  it("valida la categoría según el tipo y la propiedad", async () => {
    const u = await createTestUser();
    const other = await createTestUser();
    const foreign = await createCategoryForUser(other, { kind: "expense", name: "Ajena", icon: "tag", color: "#00B4D8" });

    expect((await createTransactionForUser(u, base)).categoryId).toBe("supermercado");
    expect(await fieldErrorsOf(createTransactionForUser(u, { ...base, categoryId: "nomina" }))).toHaveProperty("categoryId");
    expect(await fieldErrorsOf(createTransactionForUser(u, { ...base, categoryId: "no-existe" }))).toHaveProperty("categoryId");
    expect(await fieldErrorsOf(createTransactionForUser(u, { ...base, categoryId: foreign.id }))).toHaveProperty("categoryId");
    expect(await fieldErrorsOf(createTransactionForUser(u, { ...base, amountCents: 0 }))).toHaveProperty("amountCents");

    const mine = await createCategoryForUser(u, { kind: "income", name: "Clases", icon: "book", color: "#10B981" });
    const income = await createTransactionForUser(u, { ...base, kind: "income", categoryId: mine.id });
    expect(income.categoryId).toBe(mine.id);
  });

  it("rechaza tickets de otro usuario", async () => {
    const u = await createTestUser();
    const other = await createTestUser();
    const receipt = await addReceipt(other);
    expect(await fieldErrorsOf(createTransactionForUser(u, { ...base, receiptId: receipt.id }))).toHaveProperty("receiptId");
    const own = await addReceipt(u);
    expect((await createTransactionForUser(u, { ...base, receiptId: own.id })).receiptId).toBe(own.id);
  });

  it("edita conservando la moneda y exige categoría coherente al cambiar de tipo", async () => {
    const u = await createTestUser();
    const other = await createTestUser();
    const tx = await createTransactionForUser(u, { ...base, currency: "USD" });

    const edited = await updateTransactionForUser(u, tx.id, { amountCents: 999, merchant: "Lidl" });
    expect(edited).toMatchObject({ amountCents: 999, merchant: "Lidl", currency: "USD" });

    expect(await fieldErrorsOf(updateTransactionForUser(u, tx.id, { kind: "income" }))).toHaveProperty("categoryId");
    const switched = await updateTransactionForUser(u, tx.id, { kind: "income", categoryId: "reembolsos", currency: "EUR" });
    expect(switched).toMatchObject({ kind: "income", categoryId: "reembolsos", currency: "EUR" });

    await expect(updateTransactionForUser(other, tx.id, { amountCents: 1 })).rejects.toThrow("No encontramos");
  });

  it("guarda la hora de la compra, la cambia, la quita y no la toca si no viene", async () => {
    const u = await createTestUser();
    expect((await createTransactionForUser(u, base)).time).toBeNull();
    const tx = await createTransactionForUser(u, { ...base, time: "11:20" });
    expect(tx.time).toBe("11:20");
    expect((await updateTransactionForUser(u, tx.id, { amountCents: 999 })).time).toBe("11:20");
    expect((await updateTransactionForUser(u, tx.id, { time: "12:45" })).time).toBe("12:45");
    expect((await updateTransactionForUser(u, tx.id, { time: null })).time).toBeNull();
    for (const time of ["24:00", "9:05", "11:60", ""]) {
      expect(await fieldErrorsOf(createTransactionForUser(u, { ...base, time }))).toHaveProperty("time");
    }
  });

  it("borra y deshace conservando el id y los datos", async () => {
    const u = await createTestUser();
    const other = await createTestUser();
    const tx = await createTransactionForUser(u, { ...base, merchant: "Mercadona", note: "Semana", paymentMethod: "card", taxCents: 100, time: "11:20" });

    await expect(deleteTransactionForUser(other, tx.id)).rejects.toThrow();
    const snapshot = await deleteTransactionForUser(u, tx.id);
    expect(await getTransaction(u, tx.id)).toBeNull();

    const restored = await restoreTransactionForUser(u, snapshot);
    expect(restored).toEqual(snapshot);

    // Restaurar dos veces (doble toque en "Deshacer") no duplica el movimiento.
    const again = await restoreTransactionForUser(u, snapshot);
    expect(again).toEqual(snapshot);
    expect(await listTransactions(u)).toHaveLength(1);
  });

  it("deshacer no resucita ni toca la fila de otro usuario con el mismo id", async () => {
    const u = await createTestUser();
    const victim = await createTestUser();
    const theirs = await createTransactionForUser(victim, { ...base, amountCents: 5000, merchant: "Suyo" });
    const forged = { ...theirs, amountCents: 1, merchant: "Mío" };
    // Los ids viven dentro del hash de cada usuario: el mismo id en otra cuenta es otra fila.
    const restored = await restoreTransactionForUser(u, forged);
    expect(restored).toMatchObject({ amountCents: 1, merchant: "Mío" });
    expect(await getTransaction(victim, theirs.id)).toMatchObject({ amountCents: 5000, merchant: "Suyo" });
    expect(await listTransactions(victim)).toHaveLength(1);
    expect(await listTransactions(u)).toHaveLength(1);
    // Un ticket ajeno en el snapshot se descarta.
    const receipt = await addReceipt(victim);
    const withReceipt = await restoreTransactionForUser(u, { ...forged, id: "nuevo-id", receiptId: receipt.id });
    expect(withReceipt.receiptId).toBeNull();
  });

  it("rechaza un IVA mayor que el importe al crear, editar o deshacer", async () => {
    const u = await createTestUser();
    expect(await fieldErrorsOf(createTransactionForUser(u, { ...base, taxCents: 1251 }))).toHaveProperty("taxCents");
    const tx = await createTransactionForUser(u, { ...base, taxCents: 217 });
    expect(await fieldErrorsOf(updateTransactionForUser(u, tx.id, { amountCents: 100 }))).toHaveProperty("taxCents");
    expect(await fieldErrorsOf(updateTransactionForUser(u, tx.id, { taxCents: 5000 }))).toHaveProperty("taxCents");
    expect((await updateTransactionForUser(u, tx.id, { amountCents: 100, taxCents: null })).taxCents).toBeNull();
    expect(await fieldErrorsOf(restoreTransactionForUser(u, { ...tx, id: "otro", taxCents: 999_999 }))).toHaveProperty("taxCents");
  });

  it("al deshacer, si la categoría propia ya no existe usa la genérica", async () => {
    const u = await createTestUser();
    const cat = await createCategoryForUser(u, { kind: "expense", name: "Café", icon: "coffee", color: "#F59E0B" });
    const tx = await createTransactionForUser(u, { ...base, categoryId: cat.id });
    const snapshot = await deleteTransactionForUser(u, tx.id);
    await deleteCategoryForUser(u, cat.id);
    expect((await restoreTransactionForUser(u, snapshot)).categoryId).toBe("otros-gastos");
  });
});

describe("categorías personalizadas", () => {
  it("crea, valida, edita y evita nombres duplicados", async () => {
    const u = await createTestUser();
    const cat = await createCategoryForUser(u, { kind: "expense", name: " Gimnasio ", icon: "dumbbell", color: "#00B4D8" });
    expect(cat).toMatchObject({ name: "Gimnasio", color: "#00b4d8", kind: "expense" });

    expect(await fieldErrorsOf(createCategoryForUser(u, { kind: "expense", name: "gimnasio", icon: "tag", color: "#00b4d8" }))).toHaveProperty("name");
    expect(await fieldErrorsOf(createCategoryForUser(u, { kind: "expense", name: "Supermercado", icon: "tag", color: "#00b4d8" }))).toHaveProperty("name");
    expect(await fieldErrorsOf(createCategoryForUser(u, { kind: "expense", name: "X", icon: "cohete", color: "#00b4d8" }))).toHaveProperty("icon");
    expect(await fieldErrorsOf(createCategoryForUser(u, { kind: "expense", name: "X", icon: "tag", color: "#123456" }))).toHaveProperty("color");
    expect(await fieldErrorsOf(createCategoryForUser(u, { kind: "expense", name: "  ", icon: "tag", color: "#00b4d8" }))).toHaveProperty("name");
    // Mismo nombre en el otro tipo sí se permite.
    await createCategoryForUser(u, { kind: "income", name: "Gimnasio", icon: "dumbbell", color: "#00b4d8" });

    const edited = await updateCategoryForUser(u, { id: cat.id, name: "Deporte", icon: "bike", color: "#10B981" });
    expect(edited).toMatchObject({ name: "Deporte", icon: "bike", color: "#10b981", kind: "expense" });

    const other = await createTestUser();
    await expect(updateCategoryForUser(other, { id: cat.id, name: "Mío", icon: "tag", color: "#00b4d8" })).rejects.toThrow("No encontramos");
    await expect(deleteCategoryForUser(other, cat.id)).rejects.toThrow("No encontramos");
  });

  it("al borrar reasigna sus movimientos a la genérica y elimina su presupuesto", async () => {
    const u = await createTestUser();
    const other = await createTestUser();
    const cat = await createCategoryForUser(u, { kind: "expense", name: "Café", icon: "coffee", color: "#F59E0B" });
    const inc = await createCategoryForUser(u, { kind: "income", name: "Clases", icon: "book", color: "#10B981" });
    await createTransactionForUser(u, { ...base, categoryId: cat.id });
    await createTransactionForUser(u, { ...base, categoryId: cat.id, date: "2026-10-01" });
    await createTransactionForUser(u, { ...base, categoryId: "ocio" });
    await createTransactionForUser(u, { ...base, kind: "income", categoryId: inc.id });
    // Un movimiento ajeno con el mismo id de categoría (imposible vía API, pero no debe tocarse).
    const now = Date.now();
    await tables.transactions.put(other, {
      ...base,
      id: "ajeno",
      userId: other,
      categoryId: cat.id,
      currency: "EUR",
      merchant: null,
      note: null,
      paymentMethod: null,
      taxCents: null,
      receiptId: null,
      createdAt: now,
      updatedAt: now,
    });
    await saveBudgetForUser(u, { categoryId: cat.id, monthlyLimitCents: 3000 });

    const res = await deleteCategoryForUser(u, cat.id);
    expect(res).toEqual({ reassigned: 2, fallbackId: "otros-gastos" });
    const list = await listTransactions(u);
    expect(list.filter((t) => t.categoryId === "otros-gastos")).toHaveLength(2);
    expect(list.filter((t) => t.categoryId === "ocio")).toHaveLength(1);
    expect(list.filter((t) => t.categoryId === inc.id)).toHaveLength(1);
    expect(await tables.budgets.all(u)).toHaveLength(0);
    expect(await tables.categories.get(u, cat.id)).toBeNull();
    expect((await tables.transactions.get(other, "ajeno"))?.categoryId).toBe(cat.id);

    expect((await deleteCategoryForUser(u, inc.id)).fallbackId).toBe("otros-ingresos");
  });
});

describe("presupuestos", () => {
  it("hace upsert por categoría con la moneda base y solo para gastos", async () => {
    const u = await createTestUser();
    await updateUserSettings(u, { baseCurrency: "USD" });
    const first = await saveBudgetForUser(u, { categoryId: "supermercado", monthlyLimitCents: 30000 });
    expect(first).toMatchObject({ monthlyLimitCents: 30000, currency: "USD" });
    const second = await saveBudgetForUser(u, { categoryId: "supermercado", monthlyLimitCents: 25000 });
    expect(second.id).toBe(first.id);
    expect(second.monthlyLimitCents).toBe(25000);
    expect(await tables.budgets.all(u)).toHaveLength(1);

    expect(await fieldErrorsOf(saveBudgetForUser(u, { categoryId: "nomina", monthlyLimitCents: 100 }))).toHaveProperty("categoryId");
    expect(await fieldErrorsOf(saveBudgetForUser(u, { categoryId: "ocio", monthlyLimitCents: 0 }))).toHaveProperty("monthlyLimitCents");

    const other = await createTestUser();
    await expect(deleteBudgetForUser(other, first.id)).rejects.toThrow("No encontramos");
    await deleteBudgetForUser(u, first.id);
    expect(await tables.budgets.all(u)).toHaveLength(0);
    await expect(deleteBudgetForUser(u, first.id)).rejects.toThrow("No encontramos");
  });
});

describe("invariantes que antes garantizaba SQL", () => {
  it("un solo presupuesto por categoría aunque se guarden dos a la vez", async () => {
    const u = await createTestUser();
    const results = await Promise.all([
      saveBudgetForUser(u, { categoryId: "ocio", monthlyLimitCents: 1000 }),
      saveBudgetForUser(u, { categoryId: "ocio", monthlyLimitCents: 2000 }),
      saveBudgetForUser(u, { categoryId: "ocio", monthlyLimitCents: 3000 }),
    ]);
    const stored = await tables.budgets.all(u);
    expect(stored).toHaveLength(1);
    expect(new Set(results.map((b) => b.id)).size).toBe(1);
  });

  it("dos categorías con el mismo nombre creadas a la vez: solo entra una", async () => {
    const u = await createTestUser();
    const input = { kind: "expense", name: "Gimnasio", icon: "dumbbell", color: "#00b4d8" };
    const results = await Promise.allSettled([createCategoryForUser(u, input), createCategoryForUser(u, { ...input, name: "GIMNASIO" })]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await tables.categories.all(u)).toHaveLength(1);
  });

  it("un presupuesto no puede apuntar a una categoría que se está borrando", async () => {
    const u = await createTestUser();
    const cat = await createCategoryForUser(u, { kind: "expense", name: "Café", icon: "coffee", color: "#F59E0B" });
    await Promise.allSettled([deleteCategoryForUser(u, cat.id), saveBudgetForUser(u, { categoryId: cat.id, monthlyLimitCents: 500 })]);
    expect(await tables.categories.get(u, cat.id)).toBeNull();
    expect((await tables.budgets.all(u)).filter((b) => b.categoryId === cat.id)).toHaveLength(0);
  });

  it("un movimiento creado mientras se borra su categoría nunca queda huérfano", async () => {
    const u = await createTestUser();
    const cat = await createCategoryForUser(u, { kind: "expense", name: "Café", icon: "coffee", color: "#F59E0B" });
    await createTransactionForUser(u, { ...base, categoryId: cat.id });
    await Promise.allSettled([
      deleteCategoryForUser(u, cat.id),
      createTransactionForUser(u, { ...base, categoryId: cat.id }),
      createTransactionForUser(u, { ...base, categoryId: cat.id }),
    ]);
    const rows = await tables.transactions.all(u);
    expect(rows.every((t) => t.categoryId === "otros-gastos")).toBe(true);
  });

  it("borrar una categoría es todo o nada", async () => {
    const u = await createTestUser();
    const cat = await createCategoryForUser(u, { kind: "expense", name: "Café", icon: "coffee", color: "#F59E0B" });
    await createTransactionForUser(u, { ...base, categoryId: cat.id });
    await saveBudgetForUser(u, { categoryId: cat.id, monthlyLimitCents: 3000 });
    const failing = vi.fn(async () => {
      throw new Error("red caída");
    });
    // El proxy de `kv` delega en la instancia real: se sustituye allí.
    const target = (globalThis as unknown as { __caudalKV: { kv: { atomic: typeof failing } } }).__caudalKV.kv;
    const original = target.atomic;
    target.atomic = failing;
    try {
      await expect(deleteCategoryForUser(u, cat.id)).rejects.toThrow("red caída");
    } finally {
      target.atomic = original;
    }
    expect(failing).toHaveBeenCalledTimes(1);
    expect(await tables.categories.get(u, cat.id)).not.toBeNull();
    expect((await tables.transactions.all(u)).map((t) => t.categoryId)).toEqual([cat.id]);
    expect(await tables.budgets.all(u)).toHaveLength(1);
    // Y al reintentar, termina bien.
    expect(await deleteCategoryForUser(u, cat.id)).toEqual({ reassigned: 1, fallbackId: "otros-gastos" });
  });

  it("una categoría con muchos movimientos se borra por bloques y la categoría cae en el último", async () => {
    const u = await createTestUser();
    const cat = await createCategoryForUser(u, { kind: "expense", name: "Café", icon: "coffee", color: "#F59E0B" });
    const now = Date.now();
    await tables.transactions.putMany(
      u,
      Array.from({ length: 1_203 }, (_, i) => ({
        ...base,
        id: `t${i}`,
        userId: u,
        categoryId: i % 3 === 0 ? "ocio" : cat.id,
        currency: "EUR",
        merchant: null,
        note: null,
        paymentMethod: null,
        taxCents: null,
        receiptId: null,
        createdAt: now,
        updatedAt: now,
      })),
    );
    await saveBudgetForUser(u, { categoryId: cat.id, monthlyLimitCents: 3000 });
    const res = await deleteCategoryForUser(u, cat.id);
    expect(res.reassigned).toBe(802);
    const rows = await tables.transactions.all(u);
    expect(rows.filter((t) => t.categoryId === "otros-gastos")).toHaveLength(802);
    expect(rows.filter((t) => t.categoryId === "ocio")).toHaveLength(401);
    expect(await tables.categories.get(u, cat.id)).toBeNull();
    expect(await tables.budgets.all(u)).toHaveLength(0);
  });

  it("deshacer devuelve la fila guardada si ya existe y no se come otros errores", async () => {
    const u = await createTestUser();
    const tx = await createTransactionForUser(u, { ...base, merchant: "Uno" });
    // El id ya existe para este usuario: no se sobrescribe ni se duplica.
    expect(await restoreTransactionForUser(u, { ...tx, merchant: "Otro" })).toEqual(tx);
    expect(await listTransactions(u)).toHaveLength(1);
    await expect(restoreTransactionForUser(u, { ...tx, id: "x".repeat(65) })).rejects.toThrow();
  });
});
