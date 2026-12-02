import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Asset, InvestmentOp } from "@/lib/db/schema/investments";
import { clearCacheMemo } from "@/server/market/cache";
import { createTestUser, setupTestDb, tables } from "@/test/db";
import { addOperation, getAssetDetail, getPortfolioSafe, getPortfolioSummary, getValueSeries } from "./service";

/**
 * Coste en órdenes de Redis de las pantallas de inversiones, con el mercado real
 * (caché incluida) y los proveedores simulados. El presupuesto es de 500.000 órdenes
 * al mes: una consulta de la cartera debe costar una constante pequeña, no una por activo.
 */

type KvFn = (...args: unknown[]) => Promise<unknown>;

function countKv() {
  const holder = (globalThis as unknown as { __caudalKV?: { kv: Record<string, unknown> } }).__caudalKV;
  if (!holder) throw new Error("almacén sin crear");
  const target = holder.kv;
  const originals = new Map<string, KvFn>();
  const counts: Record<string, number> = {};
  let billed = 0;
  for (const [name, value] of Object.entries(target)) {
    if (typeof value !== "function") continue;
    const original = value as KvFn;
    originals.set(name, original);
    target[name] = (...args: unknown[]) => {
      counts[name] = (counts[name] ?? 0) + 1;
      billed += name === "atomic" ? (args[0] as unknown[]).length : 1;
      return original(...args);
    };
  }
  return {
    counts,
    /** Peticiones HTTP a Upstash (MULTI/EXEC = 1). */
    get requests() {
      return Object.values(counts).reduce((a, b) => a + b, 0);
    },
    /** Órdenes facturables (cada orden dentro de MULTI/EXEC cuenta). */
    get billed() {
      return billed;
    },
    reset() {
      for (const k of Object.keys(counts)) delete counts[k];
      billed = 0;
    },
    restore() {
      for (const [name, fn] of originals) target[name] = fn;
    },
  };
}

const ts = (iso: string) => Date.parse(`${iso}T08:00:00Z`) / 1000;

function chart(symbol: string, currency: string, price: number) {
  const days = ["2026-10-01", "2026-11-01", "2026-11-30", "2026-12-01"];
  return {
    chart: {
      result: [
        {
          meta: { currency, symbol, regularMarketPrice: price, regularMarketChangePercent: 1, regularMarketTime: ts("2026-12-01"), gmtoffset: 0 },
          timestamp: days.map(ts),
          indicators: { quote: [{ close: days.map(() => price) }] },
        },
      ],
      error: null,
    },
  };
}

const YAHOO: Record<string, { currency: string; price: number }> = {
  "C1.DE": { currency: "EUR", price: 10 },
  "C2.DE": { currency: "EUR", price: 20 },
  "C3.DE": { currency: "EUR", price: 30 },
  "C4.DE": { currency: "EUR", price: 40 },
  "C5.DE": { currency: "EUR", price: 50 },
  USA1: { currency: "USD", price: 60 },
};
const COINS: Record<string, number> = { "cost-coin-a": 100, "cost-coin-b": 200 };

const fetchCalls: string[] = [];

function stubProviders() {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string | URL | Request) => {
      const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
      fetchCalls.push(url.href);
      const json = (body: unknown, status = 200) =>
        new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
      if (url.pathname.endsWith("/simple/price")) {
        const ids = (url.searchParams.get("ids") ?? "").split(",");
        return json(Object.fromEntries(ids.filter((id) => COINS[id]).map((id) => [id, { usd: COINS[id], usd_24h_change: 1 }])));
      }
      if (url.pathname.includes("/market_chart")) {
        const id = url.pathname.split("/").at(-2) ?? "";
        return json({ prices: [[Date.parse("2026-11-30T00:00:00Z"), COINS[id] ?? 1], [Date.parse("2026-12-01T00:00:00Z"), COINS[id] ?? 1]] });
      }
      const m = /\/v8\/finance\/chart\/([^/?]+)/.exec(url.pathname);
      if (m) {
        const symbol = decodeURIComponent(m[1]);
        if (url.searchParams.get("events") === "split") {
          return json({ chart: { result: [{ meta: { gmtoffset: 0 }, timestamp: [], indicators: { quote: [{ close: [] }] } }], error: null } });
        }
        if (symbol === "USDEUR=X") return json(chart(symbol, "EUR", 0.9));
        const y = YAHOO[symbol];
        return y ? json(chart(symbol, y.currency, y.price)) : json({ chart: { result: null, error: { code: "Not Found" } } }, 404);
      }
      if (url.hostname === "api.frankfurter.dev") return json({ rates: { EUR: 0.9 } });
      return json({ error: "sin ruta" }, 500);
    }),
  );
}

/** 8 activos (6 de Yahoo, uno en USD, y 2 cripto en USD) con una compra cada uno. */
async function seedEightAssets(user: string): Promise<Asset[]> {
  const now = Date.now();
  const assets: Asset[] = [
    ...Object.entries(YAHOO).map(([symbol, y], i): Asset => ({
      id: `a-y${i}`,
      userId: user,
      kind: "stock",
      provider: "yahoo",
      providerId: symbol,
      symbol,
      name: symbol,
      quoteCurrency: y.currency,
      manualPrice: null,
      logoUrl: null,
      createdAt: now + i,
    })),
    ...Object.keys(COINS).map((id, i): Asset => ({
      id: `a-c${i}`,
      userId: user,
      kind: "crypto",
      provider: "coingecko",
      providerId: id,
      symbol: id.toUpperCase(),
      name: id,
      quoteCurrency: "USD",
      manualPrice: null,
      logoUrl: null,
      createdAt: now + 10 + i,
    })),
  ];
  const ops: InvestmentOp[] = assets.map((a) => ({
    id: `op-${a.id}`,
    userId: user,
    assetId: a.id,
    side: "buy",
    date: "2026-11-01",
    amountCents: 10_000,
    currency: "EUR",
    units: 1,
    unitPrice: 100,
    fxRate: 1,
    feeCents: 0,
    baseCurrency: "EUR",
    baseAmountCents: 10_000,
    note: null,
    createdAt: now,
  }));
  await tables.assets.putMany(user, assets);
  await tables.investmentOps.putMany(user, ops);
  return assets;
}

beforeAll(async () => {
  await setupTestDb();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  clearCacheMemo();
  fetchCalls.length = 0;
});

describe("coste en Redis de las pantallas de inversiones", () => {
  it("getPortfolioSummary con 8 activos: 4 peticiones en frío, 3 en caliente, 2 con la memoria del proceso", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const t0 = Date.parse("2026-12-02T10:00:00Z");
    vi.setSystemTime(t0);
    stubProviders();
    const user = await createTestUser();
    await seedEightAssets(user);

    const kv = countKv();
    try {
      // Frío: activos + operaciones + 1 MGET (8 cotizaciones, USD→EUR, 6 splits) + 1 MULTI/EXEC con lo traído.
      const cold = await getPortfolioSummary(user, "EUR");
      expect(cold.positions).toHaveLength(8);
      expect(cold.stale).toBe(false);
      expect(cold.valueCents).toBe(10 * 100 + 20 * 100 + 30 * 100 + 40 * 100 + 50 * 100 + Math.round(60 * 0.9 * 100) + Math.round(100 * 0.9 * 100) + Math.round(200 * 0.9 * 100));
      expect(kv.counts).toEqual({ hvals: 2, mget: 1, atomic: 1 });
      expect(kv.requests).toBe(4);
      expect(kv.billed).toBe(2 + 1 + 15);

      // Otra instancia dentro del minuto: solo lecturas (activos + operaciones + 1 MGET).
      kv.reset();
      clearCacheMemo();
      vi.setSystemTime(t0 + 30_000);
      await getPortfolioSummary(user, "EUR");
      expect(kv.counts).toEqual({ hvals: 2, mget: 1 });

      // Misma instancia unos segundos después: el mercado sale de la memoria del proceso.
      kv.reset();
      vi.setSystemTime(t0 + 33_000);
      await getPortfolioSummary(user, "EUR");
      expect(kv.counts).toEqual({ hvals: 2 });

      // Sondeo siguiente (2 min): cotizaciones caducadas → se piden a los proveedores, pero el
      // respaldo en Redis tiene menos de 5 min y no se reescribe.
      kv.reset();
      clearCacheMemo();
      fetchCalls.length = 0;
      vi.setSystemTime(t0 + 120_000);
      await getPortfolioSummary(user, "EUR");
      expect(fetchCalls.length).toBeGreaterThan(0);
      expect(kv.counts).toEqual({ hvals: 2, mget: 1 });

      // A los 6 min se renueva el respaldo de las 8 cotizaciones en una sola petición.
      kv.reset();
      clearCacheMemo();
      vi.setSystemTime(t0 + 6 * 60_000);
      await getPortfolioSummary(user, "EUR");
      expect(kv.counts).toEqual({ hvals: 2, mget: 1, atomic: 1 });
      expect(kv.billed).toBe(2 + 1 + 8);

      // La pantalla de cartera (con mini gráficas) añade las 8 series al MISMO MGET.
      kv.reset();
      clearCacheMemo();
      vi.setSystemTime(t0 + 6 * 60_000 + 10_000);
      const full = await getPortfolioSafe(user, "EUR");
      expect(full.positions.every((p) => p.sparkline.length > 0)).toBe(true);
      expect(kv.counts).toEqual({ hvals: 2, mget: 1, atomic: 1 });
      expect(kv.billed).toBe(2 + 1 + 8);
    } finally {
      kv.restore();
    }
  });

  it("añadir una operación y abrir la ficha de un activo", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const t0 = Date.parse("2026-12-02T14:00:00Z");
    vi.setSystemTime(t0);
    stubProviders();
    const user = await createTestUser();
    const [asset] = await seedEightAssets(user);
    // Caché templada como en uso normal (la cartera ya se ha visto).
    await getPortfolioSafe(user, "EUR");
    await getValueSeries(user, "EUR", "3M", asset.id);

    const kv = countKv();
    try {
      // Aportación a un activo existente con precio del día en caché fría:
      // ajustes 1 + activo 1 + histórico 1 (+1 al guardarlo) + splits 1 + cerrojo 2 + tablas 2 + escritura 1 = 10.
      vi.setSystemTime(t0 + 20_000);
      await addOperation(user, { assetId: asset.id, date: "2026-11-30", currency: "EUR", amountCents: 5_000 });
      expect(kv.counts).toEqual({ get: 1, hget: 1, mget: 2, set: 2, hvals: 2, atomic: 1, compareAndDelete: 1 });
      expect(kv.requests).toBe(10);
      expect(kv.billed).toBe(10);

      // Abrir la ficha: activo + operaciones + 1 MGET (cotización, cambio y splits).
      kv.reset();
      clearCacheMemo();
      vi.setSystemTime(t0 + 30_000);
      const detail = await getAssetDetail(user, asset.id, "EUR");
      expect(detail?.operations).toHaveLength(2);
      expect(kv.counts).toEqual({ hget: 1, hvals: 1, mget: 1 });

      // Y su gráfica (ya en caché): activo + operaciones + 1 MGET.
      kv.reset();
      clearCacheMemo();
      await getValueSeries(user, "EUR", "3M", asset.id);
      expect(kv.counts).toEqual({ hget: 1, hvals: 1, mget: 1 });
    } finally {
      kv.restore();
    }
  });
});
