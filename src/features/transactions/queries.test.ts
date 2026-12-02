import { randomUUID } from "node:crypto";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestUser, setupTestDb, tables } from "@/test/db";
import type { Budget, CustomCategory, Transaction } from "@/lib/db/schema";
import { createTransaction, listTransactions } from "@/server/transactions";

const fx = vi.hoisted(() => ({ getFxRate: vi.fn<(from: string, to: string, date?: string) => Promise<number | null>>() }));
vi.mock("@/server/market", () => ({ getFxRate: fx.getFxRate }));

import {
  createFxConverter,
  getBudgetsWithProgress,
  getCashflowSummary,
  getCategoryBreakdown,
  getDailySeries,
  getDayTotals,
  getMonthlySeries,
  getCategoryUsage,
  getUserCategories,
  loadMovementsData,
} from "./queries";
import { resolvePeriod } from "./period";

beforeAll(async () => {
  await setupTestDb();
});

beforeEach(() => {
  fx.getFxRate.mockReset();
  fx.getFxRate.mockRejectedValue(new Error("market.getFxRate: sin implementar"));
});

type Kind = "expense" | "income";
let clock = 1_700_000_000_000;

/** Fila completa lista para guardar directamente en la tabla (sin pasar por la validación). */
function txRow(userId: string, r: { kind: Kind; amountCents: number; currency: string; date: string; categoryId: string; merchant?: string }): Transaction {
  const now = clock++;
  return {
    id: randomUUID(),
    userId,
    kind: r.kind,
    amountCents: r.amountCents,
    currency: r.currency,
    date: r.date,
    categoryId: r.categoryId,
    merchant: r.merchant ?? null,
    note: null,
    paymentMethod: null,
    taxCents: null,
    receiptId: null,
    createdAt: now,
    updatedAt: now,
  };
}

function budgetRow(userId: string, categoryId: string, monthlyLimitCents: number, currency: string): Budget {
  const now = clock++;
  return { id: randomUUID(), userId, categoryId, monthlyLimitCents, currency, createdAt: now, updatedAt: now };
}

function categoryRow(userId: string, name: string): CustomCategory {
  return { id: randomUUID(), userId, kind: "expense", name, icon: "tag", color: "#00b4d8", createdAt: clock++ };
}

async function add(userId: string, kind: Kind, amountCents: number, date: string, categoryId: string, currency = "EUR", merchant?: string) {
  return createTransaction(userId, { kind, amountCents, date, categoryId, currency, merchant });
}

describe("getCashflowSummary", () => {
  it("suma ingresos y gastos con el rango inclusivo y aislado por usuario", async () => {
    const u = await createTestUser();
    const other = await createTestUser();
    await add(u, "expense", 1000, "2026-11-01", "supermercado");
    await add(u, "expense", 2550, "2026-11-30", "ocio");
    await add(u, "income", 200000, "2026-11-15", "nomina");
    await add(u, "expense", 999, "2026-10-31", "ocio"); // fuera del rango
    await add(u, "expense", 999, "2026-12-01", "ocio"); // fuera del rango
    await add(other, "expense", 777, "2026-11-10", "ocio");

    const s = await getCashflowSummary(u, { from: "2026-11-01", to: "2026-11-30" }, "EUR");
    expect(s).toEqual({ incomeCents: 200000, expenseCents: 3550, netCents: 196450, count: 3, approximate: false });
    expect(fx.getFxRate).not.toHaveBeenCalled();
  });

  it("devuelve ceros si no hay datos", async () => {
    const u = await createTestUser();
    expect(await getCashflowSummary(u, { from: "2026-01-01", to: "2026-12-31" }, "EUR")).toEqual({
      incomeCents: 0,
      expenseCents: 0,
      netCents: 0,
      count: 0,
      approximate: false,
    });
  });

  it("convierte otras monedas y memoriza el tipo de cambio", async () => {
    const u = await createTestUser();
    fx.getFxRate.mockImplementation(async (from) => (from === "USD" ? 0.5 : from === "JPY" ? 0.01 : null));
    await add(u, "expense", 1000, "2026-11-02", "ocio", "USD");
    await add(u, "income", 4000, "2026-11-03", "nomina", "USD");
    await add(u, "expense", 1000, "2026-11-04", "viajes", "JPY"); // 1000 ¥ → 10 €
    await add(u, "expense", 500, "2026-11-05", "ocio");

    const s = await getCashflowSummary(u, { from: "2026-11-01", to: "2026-11-30" }, "EUR");
    expect(s.expenseCents).toBe(500 + 500 + 1000);
    expect(s.incomeCents).toBe(2000);
    expect(s.approximate).toBe(false);
    expect(fx.getFxRate.mock.calls.filter(([from]) => from === "USD")).toHaveLength(1);
  });

  it("si no hay tipo de cambio usa 1 y marca el resultado como aproximado", async () => {
    const u = await createTestUser();
    await add(u, "expense", 1234, "2026-11-02", "ocio", "USD");
    await add(u, "expense", 100, "2026-11-02", "ocio");
    const s = await getCashflowSummary(u, { from: "2026-11-01", to: "2026-11-30" }, "EUR");
    expect(s.expenseCents).toBe(1334);
    expect(s.approximate).toBe(true);

    fx.getFxRate.mockResolvedValue(null);
    const again = await getCashflowSummary(u, { from: "2026-11-01", to: "2026-11-30" }, "EUR");
    expect(again.approximate).toBe(true);
  });
});

describe("createFxConverter", () => {
  it("respeta las monedas sin decimales", async () => {
    fx.getFxRate.mockResolvedValue(160);
    const c = createFxConverter("JPY");
    expect(await c.convert(1000, "EUR")).toBe(1600); // 10,00 € → 1600 ¥
    expect(await c.convert(5, "JPY")).toBe(5);
    expect(c.approximate).toBe(false);
  });
});

describe("getCategoryBreakdown", () => {
  it("agrupa por categoría, ordena de mayor a menor y calcula la proporción", async () => {
    const u = await createTestUser();
    fx.getFxRate.mockResolvedValue(2);
    await add(u, "expense", 3000, "2026-11-01", "supermercado");
    await add(u, "expense", 1000, "2026-11-02", "supermercado");
    await add(u, "expense", 1000, "2026-11-03", "ocio", "USD"); // → 2000
    await add(u, "expense", 2000, "2026-11-04", "transporte");
    await add(u, "income", 9999, "2026-11-04", "nomina");

    const rows = await getCategoryBreakdown(u, { from: "2026-11-01", to: "2026-11-30" }, "expense", "EUR");
    expect(rows.map((r) => r.categoryId)).toEqual(["supermercado", "ocio", "transporte"]);
    expect(rows[0]).toMatchObject({ totalCents: 4000, count: 2 });
    expect(rows[0].share).toBeCloseTo(0.5);
    expect(rows[1].share).toBeCloseTo(0.25);
    expect(rows.reduce((s, r) => s + r.share, 0)).toBeCloseTo(1);

    const income = await getCategoryBreakdown(u, { from: "2026-11-01", to: "2026-11-30" }, "income", "EUR");
    expect(income).toEqual([{ categoryId: "nomina", totalCents: 9999, count: 1, share: 1 }]);
    expect(await getCategoryBreakdown(u, { from: "2025-01-01", to: "2025-01-31" }, "expense", "EUR")).toEqual([]);
  });
});

describe("series", () => {
  it("getMonthlySeries devuelve N meses con ceros, del más antiguo al más reciente", async () => {
    const u = await createTestUser();
    await add(u, "expense", 100, "2026-10-31", "ocio");
    await add(u, "income", 500, "2026-12-01", "nomina");
    await add(u, "expense", 50, "2026-08-15", "ocio"); // fuera de la ventana de 3 meses
    await add(u, "expense", 70, "2027-01-01", "ocio"); // futuro: fuera

    const series = await getMonthlySeries(u, 3, "EUR", "2026-12-02");
    expect(series).toEqual([
      { month: "2026-10", incomeCents: 0, expenseCents: 100 },
      { month: "2026-11", incomeCents: 0, expenseCents: 0 },
      { month: "2026-12", incomeCents: 500, expenseCents: 0 },
    ]);
    const year = await getMonthlySeries(u, 12, "EUR", "2026-02-10");
    expect(year).toHaveLength(12);
    expect(year[0].month).toBe("2025-03");
    expect(year[11].month).toBe("2026-02");
  });

  it("getDailySeries rellena cada día del rango inclusivo", async () => {
    const u = await createTestUser();
    await add(u, "expense", 100, "2026-02-27", "ocio");
    await add(u, "expense", 200, "2026-03-01", "ocio");
    await add(u, "income", 300, "2026-03-01", "nomina");

    const days = await getDailySeries(u, { from: "2026-02-27", to: "2026-03-02" }, "EUR");
    expect(days.map((d) => d.date)).toEqual(["2026-02-27", "2026-02-28", "2026-03-01", "2026-03-02"]);
    expect(days[0]).toEqual({ date: "2026-02-27", incomeCents: 0, expenseCents: 100 });
    expect(days[1]).toEqual({ date: "2026-02-28", incomeCents: 0, expenseCents: 0 });
    expect(days[2]).toEqual({ date: "2026-03-01", incomeCents: 300, expenseCents: 200 });

    // "Todo" se acota a las fechas con datos para no generar miles de días vacíos.
    const all = await getDailySeries(u, resolvePeriod({ periodo: "todo" }, "2026-12-02"), "EUR");
    expect(all[0].date).toBe("2026-02-27");
    expect(all.at(-1)?.date).toBe("2026-03-01");
    expect(await getDailySeries(await createTestUser(), { from: "1970-01-01", to: "2999-12-31" }, "EUR")).toEqual([]);
  });
});

describe("getDayTotals", () => {
  it("totaliza por día con los filtros de la lista", async () => {
    const u = await createTestUser();
    await add(u, "expense", 1000, "2026-11-20", "supermercado", "EUR", "Mercadona");
    await add(u, "expense", 500, "2026-11-20", "ocio", "EUR", "Cine");
    await add(u, "income", 3000, "2026-11-20", "reembolsos");
    const totals = await getDayTotals(u, { from: "2026-11-01", to: "2026-11-30" }, ["2026-11-20", "2026-11-21"], "EUR");
    expect(totals).toEqual([
      { date: "2026-11-20", incomeCents: 3000, expenseCents: 1500 },
      { date: "2026-11-21", incomeCents: 0, expenseCents: 0 },
    ]);
    const filtered = await getDayTotals(u, { search: "merca" }, ["2026-11-20"], "EUR");
    expect(filtered[0]).toEqual({ date: "2026-11-20", incomeCents: 0, expenseCents: 1000 });
    // La búsqueda no distingue mayúsculas ni tildes, igual que la lista.
    await add(u, "expense", 250, "2026-11-20", "restaurantes", "EUR", "Café Álvaro");
    expect((await getDayTotals(u, { search: "CAFE alv" }, ["2026-11-20"], "EUR"))[0].expenseCents).toBe(250);
    expect((await getDayTotals(u, { categoryId: "ocio" }, ["2026-11-20"], "EUR"))[0].expenseCents).toBe(500);
    expect(await getDayTotals(u, {}, [], "EUR")).toEqual([]);
  });
});

describe("categorías y presupuestos", () => {
  it("getUserCategories combina predefinidas y propias", async () => {
    const u = await createTestUser();
    const other = await createTestUser();
    await tables.categories.put(u, { ...categoryRow(u, "Gimnasio"), createdAt: 2 });
    await tables.categories.put(u, { ...categoryRow(u, "Antes"), createdAt: 1 });
    await tables.categories.put(other, categoryRow(other, "Ajena"));
    const all = await getUserCategories(u);
    expect(all.some((c) => c.id === "supermercado")).toBe(true);
    const custom = all.filter((c) => c.custom);
    // Por orden de alta, y solo con los campos que necesita la interfaz (nada de userId).
    expect(custom.map((c) => c.name)).toEqual(["Antes", "Gimnasio"]);
    expect(Object.keys(custom[0]).sort()).toEqual(["color", "custom", "icon", "id", "kind", "name"]);
  });

  it("getCategoryUsage cuenta movimientos por categoría del usuario", async () => {
    const u = await createTestUser();
    await add(u, "expense", 100, "2026-11-01", "ocio");
    await add(u, "expense", 100, "2020-01-01", "ocio");
    await add(u, "income", 100, "2026-11-01", "nomina");
    await add(await createTestUser(), "expense", 100, "2026-11-01", "ocio");
    expect(await getCategoryUsage(u)).toEqual({ ocio: 2, nomina: 1 });
  });

  it("getBudgetsWithProgress calcula lo gastado en el mes y el ratio", async () => {
    const u = await createTestUser();
    fx.getFxRate.mockResolvedValue(0.5);
    await tables.budgets.putMany(u, [budgetRow(u, "supermercado", 20000, "EUR"), budgetRow(u, "ocio", 5000, "EUR")]);
    await add(u, "expense", 15000, "2026-11-03", "supermercado");
    await add(u, "expense", 2000, "2026-11-30", "supermercado", "USD"); // → 1000
    await add(u, "expense", 9000, "2026-10-30", "supermercado"); // otro mes
    await add(u, "income", 9000, "2026-11-05", "reembolsos");
    await add(u, "expense", 6000, "2026-11-12", "ocio");

    const rows = await getBudgetsWithProgress(u, "2026-11", "EUR");
    expect(rows.map((r) => r.category.id)).toEqual(["ocio", "supermercado"]);
    const ocio = rows[0];
    expect(ocio.spentCents).toBe(6000);
    expect(ocio.ratio).toBeCloseTo(1.2);
    const super_ = rows[1];
    expect(super_.spentCents).toBe(16000);
    expect(super_.limitCents).toBe(20000);
    expect(super_.ratio).toBeCloseTo(0.8);
    expect(super_.approximate).toBe(false);

    const empty = await getBudgetsWithProgress(u, "2026-09", "EUR");
    expect(empty.every((r) => r.spentCents === 0 && r.ratio === 0)).toBe(true);
    expect(await getBudgetsWithProgress(await createTestUser(), "2026-11", "EUR")).toEqual([]);
  });
});

describe("agregación frente a un recálculo ingenuo independiente (propiedad aleatoria)", () => {
  // Generador determinista para que un fallo sea reproducible.
  function rng(seed: number) {
    let s = seed >>> 0;
    return () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 2 ** 32;
    };
  }

  it("cuadra totales, categorías, series, días y presupuestos con varias monedas", async () => {
    const RATES: Record<string, number | null> = { EUR: 1, USD: 0.9, JPY: 0.0062, GBP: null };
    fx.getFxRate.mockImplementation(async (from) => RATES[from] ?? null);
    const rand = rng(20261202);
    const pick = <T,>(xs: readonly T[]) => xs[Math.floor(rand() * xs.length)];
    const u = await createTestUser();
    const noise = await createTestUser();
    const cats = { expense: ["supermercado", "ocio", "viajes", "otros-gastos"], income: ["nomina", "reembolsos"] } as const;
    type Row = { kind: Kind; amountCents: number; currency: string; date: string; categoryId: string };
    const rows: Row[] = [];
    for (let i = 0; i < 400; i++) {
      const kind: Kind = rand() < 0.7 ? "expense" : "income";
      const month = 1 + Math.floor(rand() * 12);
      const day = 1 + Math.floor(rand() * 28);
      const row: Row = {
        kind,
        amountCents: 1 + Math.floor(rand() * 500_000),
        currency: pick(["EUR", "EUR", "EUR", "USD", "JPY", "GBP"]),
        date: `2026-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
        categoryId: pick(cats[kind]),
      };
      rows.push(row);
    }
    await tables.transactions.putMany(u, rows.map((r) => txRow(u, r)));
    await tables.transactions.putMany(noise, rows.slice(0, 50).map((r) => txRow(noise, r)));
    await tables.budgets.putMany(u, [budgetRow(u, "ocio", 100_000, "EUR"), budgetRow(u, "viajes", 50_000, "USD")]);

    // Referencia independiente: no usa ni las funciones de `queries.ts` ni `toCents`/`filterTransactions`;
    // agrupa con filtros y claves de texto propios y redondea por su cuenta.
    // Conversión de referencia: subtotal por (grupo, moneda) y después a EUR, igual que el contrato.
    const convert = (cents: number, currency: string) => {
      const rate = RATES[currency] ?? 1;
      const digits = currency === "JPY" ? 0 : 2;
      return Math.round(Number(`${(cents / 10 ** digits) * rate}e2`));
    };
    const naive = (filter: (r: Row) => boolean, key: (r: Row) => string) => {
      const sub = new Map<string, number>();
      for (const r of rows.filter(filter)) {
        const k = `${key(r)}|${r.currency}`;
        sub.set(k, (sub.get(k) ?? 0) + r.amountCents);
      }
      const out = new Map<string, number>();
      for (const [k, cents] of sub) {
        const [group, currency] = k.split("|");
        out.set(group, (out.get(group) ?? 0) + convert(cents, currency));
      }
      return out;
    };

    const data = await loadMovementsData(u);
    expect(data.transactions).toHaveLength(rows.length);

    for (let trial = 0; trial < 15; trial++) {
      const a = `2026-${String(1 + Math.floor(rand() * 12)).padStart(2, "0")}-${String(1 + Math.floor(rand() * 28)).padStart(2, "0")}`;
      const b = `2026-${String(1 + Math.floor(rand() * 12)).padStart(2, "0")}-${String(1 + Math.floor(rand() * 28)).padStart(2, "0")}`;
      const range = a <= b ? { from: a, to: b } : { from: b, to: a };
      const inRange = (r: Row) => r.date >= range.from && r.date <= range.to;

      const summary = await getCashflowSummary(u, range, "EUR");
      const byKind = naive(inRange, (r) => r.kind);
      expect(summary.incomeCents).toBe(byKind.get("income") ?? 0);
      expect(summary.expenseCents).toBe(byKind.get("expense") ?? 0);
      expect(summary.count).toBe(rows.filter(inRange).length);
      expect(summary.approximate).toBe(rows.some((r) => inRange(r) && r.currency === "GBP"));

      const breakdown = await getCategoryBreakdown(u, range, "expense", "EUR");
      const byCat = naive((r) => inRange(r) && r.kind === "expense", (r) => r.categoryId);
      expect(Object.fromEntries(breakdown.map((x) => [x.categoryId, x.totalCents]))).toEqual(Object.fromEntries(byCat));
      for (const x of breakdown) {
        expect(x.count).toBe(rows.filter((r) => inRange(r) && r.kind === "expense" && r.categoryId === x.categoryId).length);
      }
      // Con los datos ya cargados (una sola lectura por página) el resultado es idéntico.
      expect(await getCashflowSummary(u, range, "EUR", data)).toEqual(summary);
      expect(await getCategoryBreakdown(u, range, "expense", "EUR", data)).toEqual(breakdown);
      if (breakdown.length > 0) expect(breakdown.reduce((s, x) => s + x.share, 0)).toBeCloseTo(1, 9);

      const daily = await getDailySeries(u, range, "EUR");
      expect(daily).toHaveLength(daysBetweenInclusive(range.from, range.to));
      const byDayKind = naive(inRange, (r) => `${r.date}/${r.kind}`);
      for (const d of daily) {
        expect(d.incomeCents).toBe(byDayKind.get(`${d.date}/income`) ?? 0);
        expect(d.expenseCents).toBe(byDayKind.get(`${d.date}/expense`) ?? 0);
      }
    }

    const monthly = await getMonthlySeries(u, 12, "EUR", "2026-12-15");
    const byMonthKind = naive(() => true, (r) => `${r.date.slice(0, 7)}/${r.kind}`);
    for (const m of monthly) {
      expect(m.incomeCents).toBe(byMonthKind.get(`${m.month}/income`) ?? 0);
      expect(m.expenseCents).toBe(byMonthKind.get(`${m.month}/expense`) ?? 0);
    }

    const dates = [...new Set(rows.slice(0, 30).map((r) => r.date))];
    const totals = await getDayTotals(u, { kind: "expense" }, dates, "EUR");
    const byDay = naive((r) => r.kind === "expense" && dates.includes(r.date), (r) => r.date);
    for (const t of totals) {
      expect(t.incomeCents).toBe(0);
      expect(t.expenseCents).toBe(byDay.get(t.date) ?? 0);
    }

    expect(await getMonthlySeries(u, 12, "EUR", "2026-12-15", data)).toEqual(monthly);
    expect(await getDayTotals(u, { kind: "expense" }, dates, "EUR", data)).toEqual(totals);

    const budgets = await getBudgetsWithProgress(u, "2026-06", "EUR");
    expect(await getBudgetsWithProgress(u, "2026-06", "EUR", data)).toEqual(budgets);
    const june = naive((r) => r.kind === "expense" && r.date.startsWith("2026-06"), (r) => r.categoryId);
    const ocio = budgets.find((b) => b.category.id === "ocio");
    const viajes = budgets.find((b) => b.category.id === "viajes");
    expect(ocio?.spentCents).toBe(june.get("ocio") ?? 0);
    expect(viajes?.spentCents).toBe(june.get("viajes") ?? 0);
    expect(viajes?.limitCents).toBe(convert(50_000, "USD"));
  });

  function daysBetweenInclusive(from: string, to: string) {
    return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;
  }
});

describe("rendimiento con 10 000 movimientos", () => {
  it("los datos de la página de movimientos salen de UNA lectura y se calculan en mucho menos de un segundo", async () => {
    const u = await createTestUser();
    const values = Array.from({ length: 10_000 }, (_, i) =>
      txRow(u, {
        kind: i % 5 === 0 ? "income" : "expense",
        amountCents: 100 + (i % 977),
        currency: i % 7 === 0 ? "USD" : "EUR",
        date: `20${String(17 + Math.floor(i / 1200)).padStart(2, "0")}-${String(1 + (i % 12)).padStart(2, "0")}-${String(1 + (i % 28)).padStart(2, "0")}`,
        categoryId: i % 5 === 0 ? "nomina" : i % 2 === 0 ? "supermercado" : "ocio",
        merchant: `Comercio ${i}`,
      }),
    );
    await tables.transactions.putMany(u, values);
    await tables.budgets.putMany(u, [budgetRow(u, "supermercado", 50_000, "EUR"), budgetRow(u, "ocio", 20_000, "EUR")]);
    fx.getFxRate.mockResolvedValue(0.9);

    const reads = vi.spyOn(tables.transactions, "all");
    const started = performance.now();
    const data = await loadMovementsData(u);
    const range = { from: "2017-01-01", to: "2026-12-31" };
    const [summary, breakdown, monthly, firstPage, budgets] = await Promise.all([
      getCashflowSummary(u, range, "EUR", data),
      getCategoryBreakdown(u, range, "expense", "EUR", data),
      getMonthlySeries(u, 12, "EUR", "2025-12-15", data),
      listTransactions(u, { ...range, limit: 50 }, data.transactions),
      getBudgetsWithProgress(u, "2025-06", "EUR", data),
    ]);
    const dayTotals = await getDayTotals(u, range, firstPage.map((t) => t.date), "EUR", data);
    const elapsed = performance.now() - started;
    const readCount = reads.mock.calls.length;
    reads.mockRestore();

    expect(readCount).toBe(1);
    expect(summary.count).toBe(10_000);
    expect(breakdown.map((b) => b.categoryId).sort()).toEqual(["ocio", "supermercado"]);
    expect(breakdown.reduce((n, b) => n + b.count, 0)).toBe(8_000);
    expect(monthly).toHaveLength(12);
    expect(firstPage).toHaveLength(50);
    expect(dayTotals.length).toBeGreaterThan(0);
    expect(budgets).toHaveLength(2);
    // Un solo tipo de cambio pedido para todas las consultas de la petición.
    expect(fx.getFxRate).toHaveBeenCalledTimes(1);
    console.info(`[rendimiento] página de movimientos con 10 000 filas: ${elapsed.toFixed(0)} ms`);
    expect(elapsed).toBeLessThan(1000);
  });
});

describe("resolvePeriod", () => {
  it("interpreta píldoras y meses de la URL", () => {
    expect(resolvePeriod({}, "2026-12-02")).toMatchObject({ from: "2026-12-01", to: "2026-12-31", slug: "este-mes", month: "2026-12" });
    expect(resolvePeriod({ mes: "2026-11" }, "2026-12-02")).toMatchObject({ from: "2026-11-01", to: "2026-11-30", slug: "mes-pasado", label: "noviembre 2026" });
    expect(resolvePeriod({ mes: "2024-02" }, "2026-12-02")).toMatchObject({ to: "2024-02-29", slug: null, isMonth: true });
    expect(resolvePeriod({ periodo: "90-dias" }, "2026-12-02")).toMatchObject({ from: "2026-09-04", to: "2026-12-02", isMonth: false });
    expect(resolvePeriod({ periodo: "nada", mes: "2026-13" }, "2026-12-02").slug).toBe("este-mes");
  });
});
