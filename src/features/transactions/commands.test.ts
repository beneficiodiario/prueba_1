import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { KV } from "@/lib/kv";
import { createTestUser, setupTestDb, tables } from "@/test/db";
import type { Transaction } from "@/lib/db/schema";
import { getUserSettings } from "@/server/settings";

vi.mock("@/server/market", () => ({ getFxRate: vi.fn(async () => 0.9) }));

import { startDashboardMovements } from "@/features/dashboard/movements";
import { loadMovementsPage } from "./page-data";
import { getBudgetsWithProgress, getCategoryBreakdown, getCategoryUsage, getUserCategories, loadMovementsData } from "./queries";
import { createCategoryForUser, createTransactionForUser, deleteCategoryForUser, saveBudgetForUser } from "./service";

/**
 * Cuenta las órdenes que llegan a Redis. Cada método del almacén es una petición
 * (`atomic` es un único MULTI/EXEC). Se envuelve la instancia real a la que delega `kv`.
 */
function countCommands(): { calls: string[]; stop: () => void } {
  const target = (globalThis as unknown as { __caudalKV?: { kv: KV } }).__caudalKV?.kv;
  if (!target) throw new Error("El almacén aún no se ha creado.");
  const record = target as unknown as Record<string, unknown>;
  const calls: string[] = [];
  const originals = new Map<string, unknown>();
  for (const name of Object.keys(record)) {
    const original = record[name];
    if (typeof original !== "function") continue;
    originals.set(name, original);
    record[name] = (...args: unknown[]) => {
      calls.push(name);
      return (original as (...a: unknown[]) => unknown).apply(target, args);
    };
  }
  return {
    calls,
    stop: () => {
      for (const [name, original] of originals) record[name] = original;
    },
  };
}

let active: { stop: () => void } | null = null;
function startCounting() {
  const counter = countCommands();
  active = counter;
  return counter;
}

beforeAll(async () => {
  await setupTestDb();
});

afterEach(() => {
  active?.stop();
  active = null;
});

function seedRows(userId: string, n: number, categoryId = "supermercado"): Transaction[] {
  const now = Date.now();
  return Array.from({ length: n }, (_, i) => ({
    id: `t${i}`,
    userId,
    kind: i % 4 === 0 ? "income" : "expense",
    amountCents: 100 + i,
    currency: i % 9 === 0 ? "USD" : "EUR",
    date: `2026-${String(1 + (i % 12)).padStart(2, "0")}-${String(1 + (i % 28)).padStart(2, "0")}`,
    categoryId: i % 4 === 0 ? "nomina" : categoryId,
    merchant: `Comercio ${i}`,
    note: null,
    paymentMethod: null,
    taxCents: null,
    receiptId: null,
    createdAt: now + i,
    updatedAt: now + i,
  }));
}

async function seedUser(rows = 2_000) {
  const u = await createTestUser();
  await tables.transactions.putMany(u, seedRows(u, rows));
  await saveBudgetForUser(u, { categoryId: "supermercado", monthlyLimitCents: 40_000 });
  await createCategoryForUser(u, { kind: "expense", name: "Gimnasio", icon: "dumbbell", color: "#00b4d8" });
  return u;
}

describe("órdenes a Redis por pantalla", () => {
  it("página de movimientos: 7 órdenes, tenga los movimientos que tenga", async () => {
    const u = await seedUser();
    const counter = startCounting();
    const page = await loadMovementsPage(u, {
      today: "2026-12-02",
      period: { from: "2026-01-01", to: "2026-12-31" },
      rawCategory: "supermercado",
      q: "comercio",
      limit: 50,
      editar: "t5",
    });
    counter.stop();
    expect(page.rows).toHaveLength(50);
    expect(page.editing?.id).toBe("t5");
    expect(page.dayTotals.length).toBeGreaterThan(0);
    expect(page.budgets).toHaveLength(1);
    // Ajustes (get) + cuentas, movimientos, categorías, presupuestos, etiquetas y reglas (hvals ×6).
    expect(counter.calls.sort()).toEqual(["get", ...Array<string>(6).fill("hvals")]);
  });

  // Una de las 8, los accesos a cuentas de otras personas, es la misma que ya hace la lista de compartidas:
  // en una página de verdad se lee una vez (`cache` de React, que fuera de ella no actúa).
  it("panel de inicio: 8 órdenes para todos los bloques de movimientos", async () => {
    const u = await seedUser();
    const counter = startCounting();
    const blocks = startDashboardMovements(u);
    const { baseCurrency } = await getUserSettings(u);
    const b = blocks(baseCurrency, "2026-12-02");
    const [cashflow, breakdown, monthly, categories, recent, totalCount, budgets] = await Promise.all([
      b.cashflow,
      b.breakdown,
      b.monthly,
      b.categories,
      b.recent,
      b.totalCount,
      b.budgets,
    ]);
    counter.stop();
    expect(cashflow.count).toBeGreaterThan(0);
    expect(breakdown.length).toBeGreaterThan(0);
    expect(monthly).toHaveLength(6);
    expect(categories.some((c) => c.custom)).toBe(true);
    expect(recent).toHaveLength(5);
    expect(totalCount).toBe(2_000);
    expect(budgets).toHaveLength(1);
    expect(counter.calls.sort()).toEqual(["get", ...Array.from({ length: 7 }, () => "hvals")]);
  });

  it("presupuestos y categorías: una carga compartida", async () => {
    const u = await seedUser();
    let counter = startCounting();
    const data = await loadMovementsData(u);
    await Promise.all([
      getUserCategories(u, data),
      getBudgetsWithProgress(u, "2026-06", "EUR", data),
      getCategoryBreakdown(u, { from: "2026-06-01", to: "2026-06-30" }, "expense", "EUR", data),
      getCategoryUsage(u, data),
    ]);
    counter.stop();
    expect(counter.calls).toHaveLength(3);

    // Sin datos precargados, cada consulta carga solo lo que necesita.
    counter = startCounting();
    await getUserCategories(u);
    counter.stop();
    expect(counter.calls).toEqual(["hvals"]);
  });

  it("crear un movimiento: 3 órdenes con categoría predefinida, 6 con una propia (cerrojo)", async () => {
    const u = await seedUser(10);
    const own = (await tables.categories.all(u))[0];

    let counter = startCounting();
    await createTransactionForUser(u, { kind: "expense", amountCents: 1250, date: "2026-11-20", categoryId: "ocio" });
    counter.stop();
    // Las reglas (hvals) se leen antes, fuera del cerrojo.
    expect(counter.calls).toEqual(["hvals", "hlen", "hsetnx"]);

    counter = startCounting();
    await createTransactionForUser(u, { kind: "expense", amountCents: 1250, date: "2026-11-20", categoryId: own.id });
    counter.stop();
    expect(counter.calls).toEqual(["hvals", "set", "hget", "hlen", "hsetnx", "compareAndDelete"]);
  });

  it("borrar una categoría: 7 órdenes (cerrojo + 4 lecturas + 1 escritura atómica)", async () => {
    const u = await createTestUser();
    const cat = await createCategoryForUser(u, { kind: "expense", name: "Café", icon: "coffee", color: "#f59e0b" });
    await tables.transactions.putMany(u, seedRows(u, 300, cat.id));
    await saveBudgetForUser(u, { categoryId: cat.id, monthlyLimitCents: 3000 });

    const counter = startCounting();
    const res = await deleteCategoryForUser(u, cat.id);
    counter.stop();
    expect(res.reassigned).toBe(225);
    expect(counter.calls.sort()).toEqual(["atomic", "compareAndDelete", "hget", "hvals", "hvals", "hvals", "set"]);
  });
});
