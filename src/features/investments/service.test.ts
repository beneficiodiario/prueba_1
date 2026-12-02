import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { AssetRef, AssetSearchResult, HistoricalPrice, MarketData, MarketDataRequest, PricePoint, Quote, SeriesRange } from "@/server/market";
import { addDays, todayISO } from "@/lib/dates";
import { createTestUser, setupTestDb, tables } from "@/test/db";

// ───────────── mercado simulado ─────────────

const market = vi.hoisted(() => ({
  historical: new Map<string, { price: number; currency: string; date: string } | null>(),
  quotes: new Map<string, { price: number; currency: string; change24h: number | null; asOf: number; stale?: boolean }>(),
  fx: new Map<string, number>(),
  failQuotes: false,
  splits: new Map<string, { date: string; ratio: number }[]>(),
  series: new Map<string, { date: string; price: number }[]>(),
}));

vi.mock("@/server/market", async () => {
  const { fxKey, refKey, seriesKey } = await import("@/server/market/types");
  const quotesOf = (refs: AssetRef[]): Record<string, Quote | null> => {
    if (market.failQuotes) throw new Error("proveedor caído");
    return Object.fromEntries(refs.map((r) => [refKey(r), market.quotes.get(refKey(r)) ?? null]));
  };
  const fxOf = (from: string, to: string, date?: string) => {
    if (from === to) return 1;
    return market.fx.get(`${from}${to}:${date ?? "latest"}`) ?? market.fx.get(`${from}${to}:*`) ?? null;
  };
  const seriesOf = (ref: AssetRef, range: SeriesRange) => {
    void range;
    if (ref.providerId === "bitcoin") {
      const points: PricePoint[] = [
        { date: "2026-11-01", price: 45_000 },
        { date: "2026-11-15", price: 40_000 },
        { date: "2026-12-01", price: 50_000 },
      ];
      return { currency: "USD", points, stale: false };
    }
    const custom = market.series.get(refKey(ref));
    return custom ? { currency: "EUR", points: custom, stale: false } : null;
  };
  return {
    refKey,
    fxKey,
    seriesKey,
    getHistoricalPrice: vi.fn(async (ref: AssetRef, date: string): Promise<HistoricalPrice | null> => {
      const exact = market.historical.get(`${refKey(ref)}:${date}`);
      if (exact !== undefined) return exact;
      return market.historical.get(`${refKey(ref)}:*`) ?? null;
    }),
    getQuotes: vi.fn(async (refs: AssetRef[]) => quotesOf(refs)),
    getFxRate: vi.fn(async (from: string, to: string, date?: string) => fxOf(from, to, date)),
    getPriceSeriesWithCurrency: vi.fn(async (ref: AssetRef, range: SeriesRange) => seriesOf(ref, range)),
    getSplits: vi.fn(async (ref: AssetRef) => market.splits.get(refKey(ref)) ?? []),
    getMarketData: vi.fn(async (req: MarketDataRequest): Promise<MarketData> => ({
      quotes: req.quotes?.length ? quotesOf(req.quotes) : {},
      fx: Object.fromEntries((req.fx ?? []).map((f) => [fxKey(f.from, f.to, f.date), fxOf(f.from, f.to, f.date)])),
      splits: Object.fromEntries((req.splits ?? []).map((r) => [refKey(r), market.splits.get(refKey(r)) ?? []])),
      series: Object.fromEntries((req.series ?? []).map((s) => [seriesKey(s.ref, s.range), seriesOf(s.ref, s.range)])),
    })),
    rememberAssetSymbol: vi.fn(async () => undefined),
  };
});

const {
  addManualAsset,
  addOperation,
  deleteAsset,
  deleteOperation,
  getAssetDetail,
  getPortfolio,
  getPortfolioSafe,
  getPortfolioSummary,
  getValueSeries,
  updateManualPrice,
  updateOperation,
} = await import("./service");

const BTC: AssetSearchResult = {
  provider: "coingecko",
  providerId: "bitcoin",
  kind: "crypto",
  symbol: "BTC",
  name: "Bitcoin",
  currency: "USD",
  exchange: null,
  logoUrl: "https://coin-images.coingecko.com/coins/images/1/large/bitcoin.png",
};
const VWCE: AssetSearchResult = { provider: "yahoo", providerId: "VWCE.DE", kind: "etf", symbol: "VWCE.DE", name: "Vanguard FTSE All-World", currency: null, exchange: "XETRA", logoUrl: null };

beforeAll(async () => {
  await setupTestDb();
});

beforeEach(() => {
  market.historical.clear();
  market.quotes.clear();
  market.fx.clear();
  market.failQuotes = false;
  market.splits.clear();
  market.series.clear();
  market.historical.set("coingecko:bitcoin:*", { price: 45_000, currency: "USD", date: "2026-11-01" });
  market.historical.set("yahoo:VWCE.DE:*", { price: 100, currency: "EUR", date: "2026-11-01" });
  market.quotes.set("coingecko:bitcoin", { price: 50_000, currency: "USD", change24h: 0.02, asOf: 1 });
  market.quotes.set("yahoo:VWCE.DE", { price: 110, currency: "EUR", change24h: null, asOf: 1 });
  market.fx.set("EURUSD:*", 1.08);
  market.fx.set("USDEUR:*", 1 / 1.08);
});

describe("aportaciones y cartera", () => {
  it("el ejemplo del cliente: 100 € en BTC a 45.000 $ → hoy 111,11 € (+11,11 %)", async () => {
    const user = await createTestUser();
    const { assetId, op } = await addOperation(user, { asset: BTC, date: "2026-11-01", currency: "EUR", amountCents: 10_000 });
    expect(op.units).toBeCloseTo(0.0024, 12);
    expect(op.unitPrice).toBe(45_000);
    expect(op.fxRate).toBe(1.08);

    const p = await getPortfolio(user, "EUR");
    expect(p.positions).toHaveLength(1);
    const pos = p.positions[0];
    expect(pos.assetId).toBe(assetId);
    expect(pos.valueCents).toBe(11_111);
    expect(pos.investedCents).toBe(10_000);
    expect(pos.pnlRatio).toBeCloseTo(0.1111, 4);
    expect(pos.quoteCurrency).toBe("USD");
    expect(p.totals.valueCents).toBe(11_111);
    expect(p.byKind[0]).toMatchObject({ id: "crypto", ratio: 1 });
    expect(p.stale).toBe(false);
  });

  it("reutiliza el activo, admite unidades directas y otras monedas con coste en moneda base", async () => {
    const user = await createTestUser();
    const a = await addOperation(user, { asset: BTC, date: "2026-11-01", currency: "EUR", amountCents: 10_000 });
    // 0,001 BTC pagados en USD: importe = 0,001 × 45.000 = 45 $; coste base = 45 / 1,08 = 41,67 €
    const b = await addOperation(user, { asset: BTC, date: "2026-11-02", currency: "USD", units: 0.001 });
    expect(b.assetId).toBe(a.assetId);
    expect(b.op.amountCents).toBe(4_500);
    const row = (await tables.investmentOps.get(user, b.op.id))!;
    expect(row.baseCurrency).toBe("EUR");
    expect(row.baseAmountCents).toBe(4_167);
    expect(typeof row.createdAt).toBe("number");
    const assets = await tables.assets.all(user);
    expect(assets).toHaveLength(1);
    expect(assets[0].quoteCurrency).toBe("USD");

    const p = await getPortfolio(user, "EUR");
    expect(p.positions[0].units).toBeCloseTo(0.0034, 12);
    expect(p.totals.investedCents).toBe(14_167);
  });

  it("sin precio para la fecha pide el precio a mano y luego lo acepta", async () => {
    const user = await createTestUser();
    market.historical.set("yahoo:VWCE.DE:*", null);
    await expect(addOperation(user, { asset: VWCE, date: "2026-11-03", currency: "EUR", amountCents: 50_000 })).rejects.toMatchObject({
      status: 422,
      fieldErrors: { unitPrice: expect.any(String) },
    });
    // No se crea el activo si la operación falla.
    expect(await tables.assets.all(user)).toHaveLength(0);

    const { op } = await addOperation(user, { asset: VWCE, date: "2026-11-03", currency: "EUR", amountCents: 50_000, unitPrice: 125, feeCents: 0 });
    expect(op.units).toBe(4);
  });

  it("ventas: parciales con P&L realizado y rechazo si se vende de más", async () => {
    const user = await createTestUser();
    const { assetId } = await addOperation(user, { asset: VWCE, date: "2026-11-01", currency: "EUR", amountCents: 100_000 }); // 10 u a 100 €
    await expect(
      addOperation(user, { assetId, side: "sell", date: "2026-11-10", currency: "EUR", units: 11, unitPrice: 120 }),
    ).rejects.toThrow(/No puedes vender 11 unidades/);

    const sell = await addOperation(user, { assetId, side: "sell", date: "2026-11-10", currency: "EUR", units: 4, unitPrice: 120 });
    expect(sell.op.amountCents).toBe(48_000);
    const p = await getPortfolio(user, "EUR");
    const pos = p.positions[0];
    expect(pos.units).toBe(6);
    expect(pos.investedCents).toBe(60_000);
    expect(pos.realizedCents).toBe(8_000);
    expect(pos.valueCents).toBe(66_000);

    // Borrar la compra dejaría una venta sin unidades: se rechaza.
    const ops = (await tables.investmentOps.all(user)).filter((o) => o.assetId === assetId);
    const buy = ops.find((o) => o.side === "buy")!;
    await expect(deleteOperation(user, buy.id)).rejects.toThrow(/No puedes vender/);
  });

  it("editar recalcula unidades; borrar la última operación borra el activo", async () => {
    const user = await createTestUser();
    const { assetId, op } = await addOperation(user, { asset: VWCE, date: "2026-11-01", currency: "EUR", amountCents: 10_000 });
    const updated = await updateOperation(user, op.id, { amountCents: 20_000, feeCents: 0, note: "Aportación mensual" });
    expect(updated.units).toBe(2);
    expect(updated.note).toBe("Aportación mensual");
    const manual = await updateOperation(user, op.id, { unitPrice: 50 });
    expect(manual.units).toBe(4);

    expect(await deleteOperation(user, op.id)).toEqual({ assetDeleted: true, assetId });
    expect(await tables.assets.get(user, assetId)).toBeNull();
    expect(await tables.investmentOps.all(user)).toHaveLength(0);
  });

  it("aísla por usuario", async () => {
    const ana = await createTestUser();
    const luis = await createTestUser();
    const { assetId, op } = await addOperation(ana, { asset: VWCE, date: "2026-11-01", currency: "EUR", amountCents: 10_000 });
    await expect(updateOperation(luis, op.id, { amountCents: 1 })).rejects.toMatchObject({ status: 404 });
    await expect(deleteOperation(luis, op.id)).rejects.toMatchObject({ status: 404 });
    await expect(addOperation(luis, { assetId, date: "2026-11-01", currency: "EUR", amountCents: 100 })).rejects.toMatchObject({ status: 404 });
    expect(await getAssetDetail(luis, assetId, "EUR")).toBeNull();
    expect((await getPortfolio(luis, "EUR")).positions).toHaveLength(0);
  });

  it("valida entradas: fecha futura, importe negativo, logo no https", async () => {
    const user = await createTestUser();
    await expect(addOperation(user, { asset: VWCE, date: "2999-01-01", currency: "EUR", amountCents: 100 })).rejects.toMatchObject({ status: 400 });
    await expect(addOperation(user, { asset: VWCE, date: "2026-11-01", currency: "EUR", amountCents: -5 })).rejects.toMatchObject({ status: 400 });
    await expect(
      addOperation(user, { asset: { ...BTC, logoUrl: "javascript:alert(1)" }, date: "2026-11-01", currency: "EUR", amountCents: 100 }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(addOperation(user, { asset: VWCE, date: "2026-11-01", currency: "EUR" })).rejects.toMatchObject({ status: 400 });
  });
});

describe("activos manuales", () => {
  it("crea, revaloriza y suma en la cartera", async () => {
    const user = await createTestUser();
    const { assetId } = await addManualAsset(user, { name: "Piso de alquiler", currency: "EUR", investedCents: 10_000_000, currentValueCents: 12_000_000, date: "2020-05-01" });
    let p = await getPortfolio(user, "EUR");
    expect(p.positions[0]).toMatchObject({ provider: "manual", valueCents: 12_000_000, pnlCents: 2_000_000, stale: false });

    await updateManualPrice(user, assetId, { currentValueCents: 11_000_000 });
    p = await getPortfolio(user, "EUR");
    expect(p.positions[0].valueCents).toBe(11_000_000);

    // Una aportación se valora al precio manual actual.
    await addOperation(user, { assetId, date: "2026-11-01", currency: "EUR", amountCents: 1_100_000 });
    p = await getPortfolio(user, "EUR");
    expect(p.positions[0].valueCents).toBe(12_100_000);
  });
});

describe("resumen y series", () => {
  it("el resumen nunca lanza: si el mercado cae, valora al coste con stale", async () => {
    const user = await createTestUser();
    await addOperation(user, { asset: BTC, date: "2026-11-01", currency: "EUR", amountCents: 10_000 });
    market.failQuotes = true;
    const s = await getPortfolioSummary(user, "EUR");
    expect(s.stale).toBe(true);
    expect(s.valueCents).toBe(10_000);
    expect(s.investedCents).toBe(10_000);
    expect(s.positions).toHaveLength(1);
  });

  it("precio no disponible → stale y valor al coste", async () => {
    const user = await createTestUser();
    await addOperation(user, { asset: BTC, date: "2026-11-01", currency: "EUR", amountCents: 10_000 });
    market.quotes.delete("coingecko:bitcoin");
    const s = await getPortfolioSummary(user, "EUR");
    expect(s).toMatchObject({ stale: true, valueCents: 10_000, pnlCents: 0 });
  });

  it("serie de valor de la cartera y del activo", async () => {
    const user = await createTestUser();
    const { assetId } = await addOperation(user, { asset: BTC, date: "2026-11-01", currency: "EUR", amountCents: 10_000 });
    const s = await getValueSeries(user, "EUR", "MAX");
    expect(s.points[0]).toMatchObject({ date: "2026-11-01", valueCents: 10_000, investedCents: 10_000 });
    expect(s.points.length).toBeLessThanOrEqual(180);
    const mid = s.points.find((p) => p.date === "2026-11-15");
    expect(mid?.valueCents).toBe(Math.round((0.0024 * 40_000 * 100) / 1.08));
    const one = await getValueSeries(user, "EUR", "1M", assetId);
    expect(one.prices?.length).toBeGreaterThan(0);
    expect(one.priceCurrency).toBe("USD");
  });
});

describe("QA: regresiones", () => {
  it("activo manual que ya no vale nada: valor 0 y pérdida total (antes se mostraba al coste)", async () => {
    const user = await createTestUser();
    const { assetId } = await addManualAsset(user, { name: "Startup", currency: "EUR", investedCents: 500_000, currentValueCents: 0, date: "2024-01-01" });
    let p = await getPortfolio(user, "EUR");
    expect(p.positions[0]).toMatchObject({ valueCents: 0, pnlCents: -500_000, pnlRatio: -1 });
    await updateManualPrice(user, assetId, { currentValueCents: 100_000 });
    await updateManualPrice(user, assetId, { currentValueCents: 0 });
    p = await getPortfolio(user, "EUR");
    expect(p.positions[0].valueCents).toBe(0);
    const s = await getValueSeries(user, "EUR", "MAX", assetId);
    expect(s.points.at(-1)?.valueCents).toBe(0);
  });

  it("editar el importe o la fecha de una aportación manual no cambia su valor actual", async () => {
    const user = await createTestUser();
    const { assetId } = await addManualAsset(user, { name: "Piso", currency: "EUR", investedCents: 10_000_000, currentValueCents: 15_000_000, date: "2020-05-01" });
    const [op] = (await tables.investmentOps.all(user)).filter((o) => o.assetId === assetId);
    await updateOperation(user, op.id, { amountCents: 12_000_000 });
    let p = await getPortfolio(user, "EUR");
    expect(p.positions[0]).toMatchObject({ units: 1, valueCents: 15_000_000, investedCents: 12_000_000 });
    await updateOperation(user, op.id, { date: "2019-05-01" });
    p = await getPortfolio(user, "EUR");
    expect(p.positions[0]).toMatchObject({ units: 1, valueCents: 15_000_000, investedCents: 12_000_000 });
  });

  it("acepta el 'hoy' de un usuario que va un día por delante del servidor, no más", async () => {
    const user = await createTestUser();
    const tomorrow = addDays(todayISO(), 1);
    market.historical.set(`yahoo:VWCE.DE:${tomorrow}`, { price: 100, currency: "EUR", date: tomorrow });
    await expect(addOperation(user, { asset: VWCE, date: tomorrow, currency: "EUR", amountCents: 10_000 })).resolves.toBeTruthy();
    await expect(addOperation(user, { asset: VWCE, date: addDays(todayISO(), 2), currency: "EUR", amountCents: 10_000 })).rejects.toMatchObject({ status: 400 });
  });

  it("rechaza ids de proveedor con rutas o parámetros y descarta logos de otros hosts", async () => {
    const user = await createTestUser();
    for (const providerId of ["../../v7/finance/quote", "a/b", "AAPL?x=1", "..", "a b"]) {
      await expect(addOperation(user, { asset: { ...VWCE, providerId }, date: "2026-11-01", currency: "EUR", amountCents: 100 })).rejects.toMatchObject({
        status: 400,
      });
    }
    const { assetId } = await addOperation(user, { asset: { ...BTC, logoUrl: "https://tracker.example/pixel.gif" }, date: "2026-11-01", currency: "EUR", amountCents: 10_000 });
    const asset = (await tables.assets.get(user, assetId))!;
    expect(asset.logoUrl).toBeNull();
  });

  it("vender exactamente lo que muestra la pantalla cierra la posición", async () => {
    const user = await createTestUser();
    market.historical.set("coingecko:bitcoin:*", { price: 81_000.37, currency: "USD", date: "2026-11-01" });
    const { assetId } = await addOperation(user, { asset: BTC, date: "2026-11-01", currency: "EUR", amountCents: 33_333 });
    const units = (await getPortfolio(user, "EUR")).positions[0].units;
    const shown = Number(units.toFixed(8));
    await addOperation(user, { assetId, side: "sell", date: "2026-11-02", currency: "EUR", units: shown, unitPrice: 90_000 });
    expect((await getPortfolio(user, "EUR")).positions[0].units).toBe(0);
  });
});

describe("splits posteriores al registro", () => {
  it("el valor de la posición es continuo a través de un split 2:1 y se puede vender lo de hoy", async () => {
    const user = await createTestUser();
    // 1.000 € en VWCE a 100 € → 10 participaciones, registradas el 1 de septiembre.
    const { assetId, op } = await addOperation(user, { asset: VWCE, date: "2026-09-01", currency: "EUR", amountCents: 100_000 });
    expect(op.units).toBe(10);
    await tables.investmentOps.update(user, op.id, { createdAt: Date.parse("2026-09-01T12:00:00Z") });

    // Antes del split: 10 × 110 € = 1.100 €.
    let pos = (await getPortfolio(user, "EUR")).positions[0];
    expect(pos.valueCents).toBe(110_000);

    // Split 2:1 el 2 de noviembre: Yahoo cotiza ya a 55 € y ajusta todo el histórico.
    market.splits.set("yahoo:VWCE.DE", [{ date: "2026-11-02", ratio: 2 }]);
    market.quotes.set("yahoo:VWCE.DE", { price: 55, currency: "EUR", change24h: null, asOf: 1 });
    market.series.set("yahoo:VWCE.DE", [
      { date: "2026-09-01", price: 50 },
      { date: "2026-10-15", price: 52.5 },
      { date: "2026-12-01", price: 55 },
    ]);
    pos = (await getPortfolio(user, "EUR")).positions[0];
    expect(pos).toMatchObject({ units: 20, valueCents: 110_000, investedCents: 100_000, pnlCents: 10_000 });
    expect(pos.avgPrice).toBeCloseTo(50, 9);

    // Ficha: operaciones en acciones de hoy y serie sin escalón.
    const detail = await getAssetDetail(user, assetId, "EUR");
    expect(detail?.operations[0]).toMatchObject({ units: 20, unitPrice: 50, amountCents: 100_000 });
    const series = await getValueSeries(user, "EUR", "MAX", assetId);
    expect(series.points.find((p) => p.date === "2026-10-15")?.valueCents).toBe(105_000);

    // Editar la operación la reescribe en acciones de hoy sin cambiar el valor.
    await updateOperation(user, op.id, { note: "Tras el split" });
    const row = (await tables.investmentOps.get(user, op.id))!;
    expect(row.units).toBe(20);
    expect((await getPortfolio(user, "EUR")).positions[0].valueCents).toBe(110_000);

    // Vender las 20 de hoy es válido (sin el ajuste se rechazaría: "solo tenías 10").
    await addOperation(user, { assetId, side: "sell", date: "2026-11-10", currency: "EUR", units: 20, unitPrice: 55 });
    expect((await getPortfolio(user, "EUR")).positions[0].units).toBe(0);
  });

  it("un split anterior al alta no se aplica (el precio histórico ya venía ajustado)", async () => {
    const user = await createTestUser();
    market.splits.set("yahoo:VWCE.DE", [{ date: "2026-10-01", ratio: 2 }]);
    // Compra del 1 de septiembre dada de alta hoy: Yahoo ya devuelve el precio ajustado (100).
    await addOperation(user, { asset: VWCE, date: "2026-09-01", currency: "EUR", amountCents: 100_000 });
    const pos = (await getPortfolio(user, "EUR")).positions[0];
    expect(pos).toMatchObject({ units: 10, valueCents: 110_000 });
  });
});

describe("ventas simultáneas", () => {
  it("dos ventas a la vez de toda la posición: solo una se guarda", async () => {
    for (let run = 0; run < 3; run++) {
      const user = await createTestUser();
      const { assetId } = await addOperation(user, { asset: VWCE, date: "2026-11-01", currency: "EUR", amountCents: 100_000 });
      const sell = () => addOperation(user, { assetId, side: "sell", date: "2026-11-10", currency: "EUR", units: 10, unitPrice: 120 });
      const results = await Promise.allSettled([sell(), sell()]);
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      const rejected = results.find((r) => r.status === "rejected");
      expect(rejected?.status === "rejected" && String((rejected.reason as Error).message)).toMatch(/No puedes vender/);
      const sells = (await tables.investmentOps.all(user)).filter((o) => o.assetId === assetId && o.side === "sell");
      expect(sells).toHaveLength(1);
      expect((await getPortfolio(user, "EUR")).positions[0].units).toBe(0);
    }
  });

  it("borrar la compra mientras se vende: nunca queda una venta sin unidades", async () => {
    const user = await createTestUser();
    const { assetId, op } = await addOperation(user, { asset: VWCE, date: "2026-11-01", currency: "EUR", amountCents: 100_000 });
    await Promise.allSettled([
      addOperation(user, { assetId, side: "sell", date: "2026-11-10", currency: "EUR", units: 10, unitPrice: 120 }),
      deleteOperation(user, op.id),
    ]);
    const rows = await tables.investmentOps.all(user);
    // O se borró la compra (y con ella el activo) antes de vender, o se vendió y la compra sigue.
    const buys = rows.filter((r) => r.side === "buy").length;
    const sells = rows.filter((r) => r.side === "sell").length;
    expect(sells === 0 || buys === 1).toBe(true);
    // Nunca quedan operaciones huérfanas (de un activo borrado).
    const assetIds = new Set((await tables.assets.all(user)).map((a) => a.id));
    expect(rows.every((r) => assetIds.has(r.assetId))).toBe(true);
  });
});

describe("invariantes en Redis (antes los garantizaba SQL)", () => {
  it("dos altas simultáneas del mismo activo nuevo crean un solo activo (único por proveedor e id)", async () => {
    const user = await createTestUser();
    const add = () => addOperation(user, { asset: VWCE, date: "2026-11-01", currency: "EUR", amountCents: 10_000 });
    const results = await Promise.all([add(), add(), add()]);
    expect(new Set(results.map((r) => r.assetId)).size).toBe(1);
    expect(await tables.assets.all(user)).toHaveLength(1);
    expect(await tables.investmentOps.all(user)).toHaveLength(3);
    expect((await getPortfolio(user, "EUR")).positions[0].units).toBe(3);
  });

  it("borrar un activo borra todas sus operaciones y solo las suyas", async () => {
    const user = await createTestUser();
    const a = await addOperation(user, { asset: VWCE, date: "2026-11-01", currency: "EUR", amountCents: 10_000 });
    await addOperation(user, { assetId: a.assetId, date: "2026-11-02", currency: "EUR", amountCents: 10_000 });
    const b = await addOperation(user, { asset: BTC, date: "2026-11-01", currency: "EUR", amountCents: 10_000 });
    await deleteAsset(user, a.assetId);
    expect((await tables.assets.all(user)).map((x) => x.id)).toEqual([b.assetId]);
    expect((await tables.investmentOps.all(user)).map((o) => o.assetId)).toEqual([b.assetId]);
    await expect(deleteAsset(user, a.assetId)).rejects.toMatchObject({ status: 404 });
  });

  it("no se puede borrar ni añadir a un activo de otra persona", async () => {
    const ana = await createTestUser();
    const luis = await createTestUser();
    const { assetId } = await addOperation(ana, { asset: VWCE, date: "2026-11-01", currency: "EUR", amountCents: 10_000 });
    await expect(deleteAsset(luis, assetId)).rejects.toMatchObject({ status: 404 });
    await expect(updateManualPrice(luis, assetId, { currentValueCents: 1 })).rejects.toMatchObject({ status: 404 });
    await expect(getValueSeries(luis, "EUR", "1M", assetId)).rejects.toMatchObject({ status: 404 });
    expect(await tables.assets.all(ana)).toHaveLength(1);
  });

  it("añadir a un activo borrado entretanto falla con 404 y no deja operaciones huérfanas", async () => {
    const user = await createTestUser();
    const { assetId } = await addOperation(user, { asset: VWCE, date: "2026-11-01", currency: "EUR", amountCents: 10_000 });
    await Promise.allSettled([
      deleteAsset(user, assetId),
      addOperation(user, { assetId, date: "2026-11-02", currency: "EUR", amountCents: 10_000 }),
    ]);
    const assetIds = new Set((await tables.assets.all(user)).map((a) => a.id));
    expect((await tables.investmentOps.all(user)).every((o) => assetIds.has(o.assetId))).toBe(true);
  });

  it("las fechas de registro son números (epoch ms) y la cartera con mini gráficas usa la serie de 1 mes", async () => {
    const user = await createTestUser();
    const before = Date.now();
    await addOperation(user, { asset: BTC, date: "2026-11-01", currency: "EUR", amountCents: 10_000 });
    const [asset] = await tables.assets.all(user);
    const [op] = await tables.investmentOps.all(user);
    expect(asset.createdAt).toBeGreaterThanOrEqual(before);
    expect(op.createdAt).toBeGreaterThanOrEqual(before);
    const p = await getPortfolioSafe(user, "EUR");
    expect(p.positions[0].sparkline).toEqual([45_000, 40_000, 50_000]);
  });

  it("una operación en otra moneda sin importe en base usa el cambio de su fecha", async () => {
    const user = await createTestUser();
    const { op } = await addOperation(user, { asset: VWCE, date: "2026-11-01", currency: "EUR", amountCents: 10_000 });
    // La persona cambia su moneda base a USD: el coste se convierte con el cambio del día de la operación.
    market.fx.set("EURUSD:2026-11-01", 1.1);
    const p = await getPortfolio(user, "USD");
    expect(p.positions[0].investedCents).toBe(11_000);
    expect((await tables.investmentOps.get(user, op.id))?.baseCurrency).toBe("EUR");
  });
});
