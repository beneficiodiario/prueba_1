import { beforeAll, beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import type { AssetRef, AssetSearchResult, DividendHistory, MarketData, MarketDataRequest, PricePoint, Quote, SplitEvent } from "@/server/market";
import { createTestUser, setupTestDb, tables } from "@/test/db";
import { updateUserSettings } from "@/server/settings";

const market = vi.hoisted(() => ({
  quotes: new Map<string, { price: number; currency: string; stale?: boolean }>(),
  historical: new Map<string, { price: number; currency: string; date: string }>(),
  /** null: ese día no hay cambio. */
  fx: new Map<string, number | null>(),
  splits: new Map<string, SplitEvent[]>(),
  /** Rangos de series pedidos, para saber con qué detalle. */
  ranges: new Map<string, string>(),
  dividends: new Map<string, DividendHistory>(),
  series: new Map<string, { currency: string; points: PricePoint[] }>(),
}));
const { notifyUser, pushEnabled } = vi.hoisted(() => ({ notifyUser: vi.fn(), pushEnabled: vi.fn() }));

vi.mock("@/features/notifications/send", async (original) => ({ ...(await original<object>()), notifyUser }));
vi.mock("@/features/notifications/config", async (original) => ({ ...(await original<object>()), pushEnabled }));
vi.mock("@/server/market", async () => {
  const types = await import("@/server/market/types");
  const { refKey, fxKey, seriesKey } = types;
  const quote = (ref: AssetRef): Quote | null => {
    const q = market.quotes.get(refKey(ref));
    return q ? { change24h: null, asOf: 1, ...q } : null;
  };
  const quotes = (refs: AssetRef[] = []) => Object.fromEntries(refs.map((r) => [refKey(r), quote(r)]));
  const fx = (from: string, to: string, date?: string) => {
    const day = market.fx.get(`${from}${to}:${date}`);
    return from === to ? 1 : day !== undefined ? day : (market.fx.get(`${from}${to}`) ?? null);
  };
  return {
    ...types,
    getQuotes: async (refs: AssetRef[]) => quotes(refs),
    getHistoricalPrice: async (ref: AssetRef, date: string) => market.historical.get(`${refKey(ref)}:${date}`) ?? null,
    getFxRate: async (from: string, to: string, date?: string) => fx(from, to, date),
    getSplits: async () => [],
    rememberAssetSymbol: async () => undefined,
    getMarketData: async (req: MarketDataRequest): Promise<MarketData> => ({
      quotes: quotes(req.quotes),
      fx: Object.fromEntries((req.fx ?? []).map((f) => [fxKey(f.from, f.to, f.date), fx(f.from, f.to, f.date)])),
      splits: Object.fromEntries((req.splits ?? []).map((r) => [refKey(r), market.splits.get(refKey(r)) ?? []])),
      dividends: Object.fromEntries((req.dividends ?? []).map((r) => [refKey(r), market.dividends.get(refKey(r)) ?? null])),
      series: Object.fromEntries((req.series ?? []).map((s) => {
        const found = market.series.get(refKey(s.ref));
        market.ranges.set(refKey(s.ref), s.range);
        return [seriesKey(s.ref, s.range), found ? { ...found, stale: false } : null];
      })),
    }),
  };
});

const { addOperation } = await import("@/features/investments/service");
const { addProduct, saveTrade } = await import("@/features/investments/products-service");
const { addPayment } = await import("@/features/investments/dividends/service");
const investor = await import("./server");
const { estimatedDividendsSource } = await import("./agenda");
const { BENCHMARKS, DEFAULT_BENCHMARK } = await import("./benchmark");
const { runPlanTasks } = await import("./daily");
const { buildTaxCsv } = await import("./tax-csv");

const asset = (provider: "yahoo" | "coingecko", providerId: string, kind: AssetSearchResult["kind"], name: string, currency = "EUR"): AssetSearchResult => ({
  provider, providerId, kind, symbol: providerId, name, currency, exchange: null, logoUrl: null,
});
const ACME = asset("yahoo", "ACME.MC", "stock", "Acme, S.A.");
const APPLE = asset("yahoo", "AAPL", "stock", "Apple", "USD");
const BTC = asset("coingecko", "bitcoin", "crypto", "Bitcoin");

/** Apunta una compra o una venta en euros. */
async function trade(userId: string, what: AssetSearchResult, side: "buy" | "sell", date: string, units: number, unitPrice: number) {
  const known = (await tables.assets.all(userId)).find((a) => a.providerId === what.providerId);
  const target = known ? { assetId: known.id } : { asset: what };
  return addOperation(userId, { ...target, side, date, currency: "EUR", units, unitPrice, feeCents: 0 });
}

let ana: string;

beforeAll(async () => {
  await setupTestDb();
});
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: Date.UTC(2027, 0, 15, 12) });
  for (const map of Object.values(market)) map.clear();
  notifyUser.mockReset().mockResolvedValue(undefined);
  pushEnabled.mockReturnValue(true);
  market.fx.set("USDEUR", 0.9);
  market.fx.set("EURUSD", 1 / 0.9);
  ana = await createTestUser({ email: `ana-${crypto.randomUUID()}@example.test` });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("renta", () => {
  it("agrupa las ventas del ejercicio, con FIFO y lo que hay que revisar", async () => {
    await trade(ana, ACME, "buy", "2025-03-01", 10, 100);
    await trade(ana, ACME, "buy", "2026-01-10", 10, 120);
    await trade(ana, ACME, "sell", "2025-11-03", 2, 110);
    await trade(ana, ACME, "sell", "2026-06-10", 10, 90);
    await trade(ana, ACME, "buy", "2026-07-01", 1, 85);
    await trade(ana, BTC, "buy", "2026-02-01", 1, 30_000);
    await trade(ana, BTC, "sell", "2026-09-01", 0.5, 40_000);

    const report = await investor.getTaxReport(ana, 2026);
    expect(report).toMatchObject({ year: 2026, years: [2026, 2025], provisional: false, toReview: 1 });
    expect(report.groups.map((g) => [g.id, g.totals.netCents])).toEqual([["listed", -140_00], ["crypto", 5_000_00]]);
    // 8 de la primera compra a 100 € y 2 de la segunda a 120 €.
    expect(report.groups[0].sales[0]).toMatchObject({ proceedsCents: 900_00, costCents: 1_040_00, rebought: true, approximate: false });
    expect(report.totals).toEqual({ proceedsCents: 20_900_00, costCents: 16_040_00, gainsCents: 5_000_00, lossesCents: 140_00, netCents: 4_860_00 });
    expect((await investor.getTaxReport(ana, 2027)).groups).toEqual([]);
    // Cada persona, lo suyo.
    expect((await investor.getTaxReport(await createTestUser({ email: "leo-renta@example.test" }), 2026)).years).toEqual([]);

    const [head, first] = buildTaxCsv(report, "es").split("\r\n");
    expect(head).toContain("fecha de venta;activo");
    expect(first).toBe('2026-06-10;Acme, S.A.;ACME.MC;Acciones;10;2025-03-01;2026-01-10;900,00;1040,00;-140,00;EUR;recompra en dos meses: la pérdida puede no restar este año');
    expect(buildTaxCsv(report, "en").split("\r\n")[1]).toMatch(/^2026-06-10,"Acme, S\.A\.",.*,900\.00,1040\.00,-140\.00,EUR,/);
  });
});

describe("renta en otra moneda", () => {
  it("usa el cambio de cada día aunque al apuntarla se guardara con otro, y avisa si sigue sin haberlo", async () => {
    market.fx.set("USDEUR:2026-02-02", null);
    const { assetId } = await addOperation(ana, { asset: APPLE, side: "buy", date: "2026-02-02", currency: "USD", units: 10, unitPrice: 150, feeCents: 0 });
    await addOperation(ana, { assetId, side: "sell", date: "2026-06-01", currency: "USD", units: 10, unitPrice: 200, feeCents: 0 });
    // Se guardó con el último cambio (0,9): el informe no lo da por bueno.
    expect((await investor.getTaxReport(ana, 2026)).groups[0].sales[0]).toMatchObject({ costCents: 1_350_00, approximate: true });
    market.fx.set("USDEUR:2026-02-02", 0.8);
    const report = await investor.getTaxReport(ana, 2026);
    expect(report.toReview).toBe(0);
    expect(report.groups[0].sales[0]).toMatchObject({ costCents: 1_200_00, proceedsCents: 1_800_00, approximate: false });
  });
});

describe("tipos con reglas propias", () => {
  const OPTION = { kind: "option", underlying: "ACME", type: "put", position: "short", strike: 100, expiry: "2026-06-19", contracts: 1, multiplier: 100, premium: 2, currency: "EUR", date: "2026-01-10" } as const;

  it("no entran en la renta, y se dice cuáles se cerraron ese año", async () => {
    await trade(ana, ACME, "buy", "2026-01-10", 10, 100);
    await trade(ana, ACME, "sell", "2026-06-10", 10, 110);
    // Una opción vendida se abre con una venta: abrirla no es cerrarla.
    const option = await addProduct(ana, OPTION);
    const deposit = await addProduct(ana, { kind: "fixed", type: "deposit", name: "Depósito", currency: "EUR", date: "2026-01-10", amountCents: 500_00 });
    expect((await investor.getTaxReport(ana, 2026)).excluded).toEqual([]);
    await saveTrade(ana, option.assetId, null, { side: "buy", date: "2026-06-19", quantity: 1, closing: "expired", amountCents: 0 });
    await saveTrade(ana, deposit.assetId, null, { side: "sell", date: "2027-01-10", quantity: 500, amountCents: 520_00, closing: "repaid" });

    const report = await investor.getTaxReport(ana, 2026);
    expect(report).toMatchObject({ excluded: ["option"], years: [2026], totals: { netCents: 100_00 } });
    expect(report.groups.flatMap((g) => g.sales)).toHaveLength(1);
    expect(buildTaxCsv(report, "es")).not.toContain("put");
    expect(await investor.getTaxReport(ana, 2027)).toMatchObject({ groups: [], excluded: ["fixed"] });
  });

  it("ni en el modelo 721, aunque se fuerce", async () => {
    const { assetId } = await addProduct(ana, { kind: "metal", metal: "gold", grams: 100, purity: 1, currency: "EUR", date: "2026-01-10", amountCents: 60_000_00 });
    await investor.saveModel721(ana, { foreignAssetIds: [assetId], lastDeclaredCents: null });
    expect(await investor.getModel721View(ana)).toMatchObject({ totalCents: 0, status: "below", assets: [] });
  });

  it("las opciones no cuentan en el reparto ni admiten objetivo; un depósito, sí", async () => {
    await trade(ana, ACME, "buy", "2026-01-10", 10, 100);
    market.quotes.set("yahoo:ACME.MC", { price: 100, currency: "EUR" });
    await addProduct(ana, OPTION);
    await addProduct(ana, { kind: "fixed", type: "deposit", name: "Depósito", currency: "EUR", date: "2026-01-10", amountCents: 1_000_00 });
    await investor.saveTargets(ana, { targets: { stock: 50, fixed: 50 }, bandPoints: 5 });
    expect(await investor.getRebalanceView(ana, "EUR")).toMatchObject({ values: { stock: 1_000_00, fixed: 1_000_00 }, hasOptions: true, stale: false, result: { drifted: false } });
    await expect(investor.saveTargets(ana, { targets: { stock: 50, option: 50 } as never, bandPoints: 5 })).rejects.toMatchObject({ status: 400 });
  });
});

describe("dividendos", () => {
  it("los previstos descuentan los que ya se han apuntado, y los cobrados no se tocan", async () => {
    const { assetId } = await trade(ana, ACME, "buy", "2025-01-10", 10, 100);
    market.dividends.set("yahoo:ACME.MC", { currency: "EUR", events: [{ date: "2026-01-20", amount: 1 }, { date: "2026-07-20", amount: 2 }] });
    const dates = async () => {
      const view = await investor.getDividendsView(ana, "EUR");
      return { expected: view.expected.map((d) => d.date), received: view.received.length, next12: view.next12Cents };
    };
    expect(await dates()).toEqual({ expected: ["2027-01-20", "2027-07-20"], received: 2, next12: 30_00 });
    const pay = (over: object) => addPayment(ana, { id: crypto.randomUUID(), payment: { assetId, type: "dividend", date: "2027-01-14", grossCents: 10_00, originTaxCents: 0, spainTaxCents: 1_90, currency: "EUR", ...over } });
    // Unos intereses no son el dividendo que se espera.
    await pay({ type: "interest" });
    expect((await dates()).expected).toHaveLength(2);
    await pay({});
    expect(await dates()).toEqual({ expected: ["2027-07-20"], received: 2, next12: 20_00 });
  });

  it("los estimados llegan a la agenda solo con Investor", async () => {
    const email = `agenda-${crypto.randomUUID()}@example.test`;
    const id = await createTestUser({ email });
    const { assetId } = await trade(id, ACME, "buy", "2025-01-10", 10, 100);
    market.dividends.set("yahoo:ACME.MC", { currency: "EUR", events: [{ date: "2026-01-20", amount: 1 }, { date: "2026-07-20", amount: 2 }] });
    const load = () => estimatedDividendsSource.load({ userId: id, today: "2027-01-15", from: "2027-01-01", to: "2027-01-31", transactions: [] });
    expect(await load()).toEqual([]);
    vi.stubEnv("PLANS_PREVIEW_EMAILS", email);
    expect(await load()).toEqual([
      { id: `dividends:${assetId}:dividend:2027-01-20`, date: "2027-01-20", title: "Dividendo de Acme, S.A. (estimado)", kind: "income", amountCents: 10_00, currency: "EUR", status: "planned", accountId: null, href: `/app/inversiones/${assetId}` },
    ]);
  });

  it("suma lo cobrado al cambio de cada día y estima el año que viene", async () => {
    await trade(ana, APPLE, "buy", "2025-12-01", 10, 200);
    await trade(ana, ACME, "buy", "2026-01-10", 1, 100);
    market.dividends.set("yahoo:AAPL", {
      currency: "USD",
      events: [{ date: "2025-11-07", amount: 0.5 }, { date: "2026-02-07", amount: 0.5 }, { date: "2026-08-07", amount: 1 }],
    });
    market.series.set("yahoo:USDEUR=X", { currency: "EUR", points: [{ date: "2025-11-20", price: 0.9 }, { date: "2026-08-01", price: 0.8 }] });

    const view = await investor.getDividendsView(ana, "EUR");
    expect(view.received.map((d) => [d.date, d.units, d.baseCents])).toEqual([["2026-08-07", 10, 8_00], ["2026-02-07", 10, 4_50]]);
    expect(view).toMatchObject({ thisYearCents: 0, lastYearCents: 12_50, unknown: ["Acme, S.A."], unconverted: false });
    expect(view.expected.map((d) => d.date)).toEqual(["2027-02-07", "2027-08-07"]);
    expect(view.next12Cents).toBe(12_00);
  });
});

describe("índice", () => {
  it("compara con haber puesto el mismo dinero en el índice los mismos días", async () => {
    await trade(ana, ACME, "buy", "2026-12-01", 10, 100);
    market.quotes.set("yahoo:ACME.MC", { price: 110, currency: "EUR" });
    market.series.set("yahoo:ACME.MC", { currency: "EUR", points: [{ date: "2026-12-01", price: 100 }, { date: "2027-01-14", price: 110 }] });
    market.series.set(`yahoo:${DEFAULT_BENCHMARK.ref.providerId}`, { currency: "EUR", points: [{ date: "2026-11-27", price: 50 }, { date: "2027-01-14", price: 60 }] });

    const view = await investor.getBenchmarkView(ana, "EUR", DEFAULT_BENCHMARK, "1Y");
    if (view === null || view === "sin-datos") throw new Error("tenía que haber comparación");
    expect(view.netContributedCents).toBe(1_000_00);
    expect(view.points.at(-1)).toMatchObject({ portfolioCents: 1_100_00, benchmarkCents: 1_200_00 });
  });

  it("los dividendos cobrados salen también del índice, salvo si este no los cuenta", async () => {
    await trade(ana, ACME, "buy", "2020-03-23", 100, 100);
    market.quotes.set("yahoo:ACME.MC", { price: 100, currency: "EUR" });
    const flat = [{ date: "2020-03-20", price: 100 }, { date: "2027-01-14", price: 100 }];
    market.series.set("yahoo:ACME.MC", { currency: "EUR", points: flat });
    market.series.set(`yahoo:${DEFAULT_BENCHMARK.ref.providerId}`, { currency: "EUR", points: [...flat.slice(0, 1), { date: "2027-01-14", price: 104 }] });
    market.series.set("yahoo:^IBEX", { currency: "EUR", points: flat });
    market.dividends.set("yahoo:ACME.MC", { currency: "EUR", events: [{ date: "2026-07-01", amount: 4.5 }] });

    const view = await investor.getBenchmarkView(ana, "EUR", DEFAULT_BENCHMARK, "MAX");
    expect(view).toMatchObject({ netContributedCents: 10_000_00, dividendsCents: 450_00, dividendsMissing: false });
    if (view === null || view === "sin-datos") throw new Error("tenía que haber comparación");
    // 100 participaciones menos las 4,5 que habría costado sacar 450 € a 100 €, a 104 € cada una.
    expect(view.points.at(-1)).toMatchObject({ portfolioCents: 10_000_00, benchmarkCents: 9_932_00 });
    // Con más de cinco años, el índice va día a día y la cartera por semanas.
    expect(market.ranges.get(`yahoo:${DEFAULT_BENCHMARK.ref.providerId}`)).toBe("DAILY");
    expect(market.ranges.get("yahoo:ACME.MC")).toBe("MAX");

    const ibex = BENCHMARKS.find((b) => b.priceOnly);
    if (!ibex) throw new Error("falta el IBEX");
    const priceOnly = await investor.getBenchmarkView(ana, "EUR", ibex, "MAX");
    expect(priceOnly).toMatchObject({ dividendsCents: 0, dividendsMissing: false });
    market.dividends.clear();
    expect(await investor.getBenchmarkView(ana, "EUR", DEFAULT_BENCHMARK, "MAX")).toMatchObject({ dividendsCents: 0, dividendsMissing: true });
  });

  it("los intereses apuntados salen del índice una vez, y un dividendo apuntado no se cuenta dos", async () => {
    const { assetId } = await trade(ana, ACME, "buy", "2026-12-01", 10, 100);
    market.quotes.set("yahoo:ACME.MC", { price: 100, currency: "EUR" });
    market.series.set("yahoo:ACME.MC", { currency: "EUR", points: [{ date: "2026-12-01", price: 100 }] });
    market.series.set(`yahoo:${DEFAULT_BENCHMARK.ref.providerId}`, { currency: "EUR", points: [{ date: "2026-11-27", price: 50 }, { date: "2027-01-14", price: 50 }] });
    market.dividends.set("yahoo:ACME.MC", { currency: "EUR", events: [{ date: "2026-12-10", amount: 1 }] });
    const deposit = await addProduct(ana, { kind: "fixed", type: "deposit", name: "Depósito", currency: "EUR", date: "2026-12-01", amountCents: 1_000_00 });
    const payment = { date: "2026-12-20", grossCents: 10_00, originTaxCents: 0, spainTaxCents: 1_90, currency: "EUR" };
    await addPayment(ana, { id: crypto.randomUUID(), payment: { ...payment, assetId, type: "dividend" } });
    await addPayment(ana, { id: crypto.randomUUID(), payment: { ...payment, assetId: deposit.assetId, type: "interest", grossCents: 4_00, spainTaxCents: 0 } });
    expect(await investor.getBenchmarkView(ana, "EUR", DEFAULT_BENCHMARK, "MAX")).toMatchObject({ dividendsCents: 14_00, dividendsMissing: false });
  });

  it("sin operaciones no hay nada que comparar; sin precios del índice, lo dice", async () => {
    expect(await investor.getBenchmarkView(ana, "EUR", DEFAULT_BENCHMARK, "MAX")).toBeNull();
    await trade(ana, ACME, "buy", "2026-12-01", 10, 100);
    market.series.set("yahoo:ACME.MC", { currency: "EUR", points: [{ date: "2026-12-01", price: 100 }] });
    expect(await investor.getBenchmarkView(ana, "EUR", DEFAULT_BENCHMARK, "MAX")).toBe("sin-datos");
  });
});

describe("modelo 721", () => {
  it("valora a 31 de diciembre solo las criptos marcadas", async () => {
    const { assetId } = await trade(ana, BTC, "buy", "2026-02-01", 2, 30_000);
    await trade(ana, BTC, "sell", "2027-01-05", 1, 40_000);
    market.historical.set("coingecko:bitcoin:2026-12-31", { price: 60_000, currency: "USD", date: "2026-12-31" });

    expect(await investor.getModel721View(ana)).toMatchObject({ year: 2026, totalCents: 0, status: "below", assets: [{ units: 2, foreign: false }] });
    await investor.saveModel721(ana, { foreignAssetIds: [assetId, assetId], lastDeclaredCents: null });
    expect(await investor.getModel721View(ana)).toMatchObject({ totalCents: 108_000_00, status: "file", incomplete: false, deadline: "2027-03-31" });
    await investor.saveModel721(ana, { foreignAssetIds: [assetId], lastDeclaredCents: 100_000_00 });
    expect(await investor.getModel721View(ana)).toMatchObject({ status: "unchanged" });

    market.historical.clear();
    expect(await investor.getModel721View(ana)).toMatchObject({ totalCents: 0, incomplete: true, status: "unknown" });
  });

  it("un 0 es no haber declarado nunca; si declaró y lo vendió todo, toca comunicarlo", async () => {
    const { assetId } = await trade(ana, BTC, "buy", "2025-02-01", 1, 30_000);
    market.historical.set("coingecko:bitcoin:2026-12-31", { price: 40_000, currency: "EUR", date: "2026-12-31" });
    await investor.saveModel721(ana, { foreignAssetIds: [assetId], lastDeclaredCents: 0 });
    expect(await investor.getModel721View(ana)).toMatchObject({ status: "below", lastDeclaredCents: null });
    await investor.saveModel721(ana, { foreignAssetIds: [assetId], lastDeclaredCents: 80_000_00 });
    await trade(ana, BTC, "sell", "2026-10-01", 1, 40_000);
    expect(await investor.getModel721View(ana)).toMatchObject({ status: "gone", assets: [], foreignAssetIds: [assetId] });
  });
});

describe("alertas", () => {
  it("solo sobre inversiones propias, salta una vez y se puede volver a encender", async () => {
    const { assetId } = await trade(ana, ACME, "buy", "2026-12-01", 1, 100);
    market.quotes.set("yahoo:ACME.MC", { price: 100, currency: "EUR" });
    const leo = await createTestUser({ email: `leo-${crypto.randomUUID()}@example.test` });
    await expect(investor.createAlert(leo, { assetId, direction: "above", price: 120 })).rejects.toMatchObject({ status: 404 });
    await expect(investor.createAlert(ana, { assetId, direction: "above", price: 100 })).rejects.toMatchObject({ status: 400 });

    const alert = await investor.createAlert(ana, { assetId, direction: "above", price: 120 });
    expect(await investor.checkAlerts(ana)).toEqual([]);
    market.quotes.set("yahoo:ACME.MC", { price: 125, currency: "EUR" });
    const both = await Promise.all([investor.checkAlerts(ana), investor.checkAlerts(ana)]);
    expect(both.flat()).toMatchObject([{ id: alert.id, triggeredPrice: 125 }]);
    expect((await investor.getAlertsView(ana)).alerts).toMatchObject([{ triggeredPrice: 125, currentPrice: 125 }]);

    await expect(investor.rearmAlert(ana, alert.id)).rejects.toMatchObject({ status: 400 });
    market.quotes.set("yahoo:ACME.MC", { price: 110, currency: "EUR" });
    await investor.rearmAlert(ana, alert.id);
    expect((await tables.priceAlerts.get(ana, alert.id))?.triggeredAt).toBeNull();
    await expect(investor.deleteAlert(leo, alert.id)).rejects.toMatchObject({ status: 404 });
    await investor.deleteAlert(ana, alert.id);
    expect(await tables.priceAlerts.all(ana)).toEqual([]);
  });
});

describe("alertas tras un split", () => {
  it("ni saltan por el cambio de precio ni se quedan muertas", async () => {
    const { assetId } = await trade(ana, ACME, "buy", "2026-12-01", 1, 1_200);
    market.quotes.set("yahoo:ACME.MC", { price: 1_200, currency: "EUR" });
    await investor.createAlert(ana, { assetId, direction: "below", price: 1_000 });
    const up = await investor.createAlert(ana, { assetId, direction: "above", price: 1_300 });

    vi.setSystemTime(Date.UTC(2027, 1, 1, 12));
    market.splits.set("yahoo:ACME.MC", [{ date: "2027-02-01", ratio: 10 }]);
    // El mismo día el precio puede venir aún sin ajustar: no se mira.
    market.quotes.set("yahoo:ACME.MC", { price: 1_400, currency: "EUR" });
    expect(await investor.checkAlerts(ana)).toEqual([]);

    vi.setSystemTime(Date.UTC(2027, 1, 5, 12));
    market.quotes.set("yahoo:ACME.MC", { price: 120, currency: "EUR" });
    expect(await investor.checkAlerts(ana)).toEqual([]);
    expect((await investor.getAlertsView(ana)).alerts.map((a) => a.price).sort((a, b) => a - b)).toEqual([100, 130]);
    market.quotes.set("yahoo:ACME.MC", { price: 131, currency: "EUR" });
    expect(await investor.checkAlerts(ana)).toMatchObject([{ id: up.id, triggeredPrice: 131 }]);
    // Encenderla otra vez no la deja lista para saltar por el precio de antes del split.
    await expect(investor.rearmAlert(ana, up.id)).rejects.toMatchObject({ status: 400 });
    // Lo guardado sigue como se escribió.
    expect((await tables.priceAlerts.get(ana, up.id))?.price).toBe(1_300);
  });
});

describe("revisión diaria", () => {
  it("una acción ya vendida sin precio no tapa el aviso de reparto, y sin claves push no se gasta ninguno", async () => {
    const email = `socia-${crypto.randomUUID()}@example.test`;
    const socia = await createTestUser({ email });
    vi.stubEnv("PLANS_PREVIEW_EMAILS", email);
    await trade(socia, APPLE, "buy", "2025-02-01", 1, 100);
    await trade(socia, APPLE, "sell", "2025-03-01", 1, 100);
    const { assetId } = await trade(socia, ACME, "buy", "2026-02-01", 10, 100);
    market.quotes.set("yahoo:ACME.MC", { price: 100, currency: "EUR" });
    await investor.saveTargets(socia, { targets: { crypto: 50, stock: 50 }, bandPoints: 5 });
    await investor.createAlert(socia, { assetId, direction: "above", price: 110 });
    market.quotes.set("yahoo:ACME.MC", { price: 120, currency: "EUR" });
    expect(await investor.getRebalanceView(socia, "EUR")).toMatchObject({ stale: false, result: { drifted: true } });

    pushEnabled.mockReturnValue(false);
    expect(await runPlanTasks()).toMatchObject({ investors: 0 });
    expect(notifyUser).not.toHaveBeenCalled();
    pushEnabled.mockReturnValue(true);
    await runPlanTasks();
    expect(notifyUser.mock.calls.map(([, message]) => message("es").tag)).toEqual(["alerts", "drift"]);
  });

  it("avisa de alertas, reparto y 721 a quien tiene Investor, una vez cada cosa", async () => {
    const email = `socio-${crypto.randomUUID()}@example.test`;
    const socio = await createTestUser({ email });
    vi.stubEnv("PLANS_PREVIEW_EMAILS", email);
    await updateUserSettings(socio, { baseCurrency: "EUR" });
    const { assetId } = await trade(socio, BTC, "buy", "2026-02-01", 2, 30_000);
    await trade(socio, ACME, "buy", "2026-02-01", 10, 100);
    market.quotes.set("coingecko:bitcoin", { price: 60_000, currency: "EUR" });
    market.quotes.set("yahoo:ACME.MC", { price: 100, currency: "EUR" });
    market.historical.set("coingecko:bitcoin:2026-12-31", { price: 60_000, currency: "EUR", date: "2026-12-31" });
    await investor.saveModel721(socio, { foreignAssetIds: [assetId], lastDeclaredCents: null });
    await expect(investor.saveTargets(socio, { targets: { crypto: 50, stock: 40 }, bandPoints: 5 })).rejects.toMatchObject({ status: 400 });
    await investor.saveTargets(socio, { targets: { crypto: 50, stock: 50 }, bandPoints: 5 });
    await investor.createAlert(socio, { assetId, direction: "below", price: 50_000 });
    market.quotes.set("coingecko:bitcoin", { price: 45_000, currency: "EUR" });
    // Ana no tiene Investor: aunque tenga una alerta, no se le revisa.
    const other = await trade(ana, BTC, "buy", "2026-02-01", 1, 30_000);
    await investor.createAlert(ana, { assetId: other.assetId, direction: "below", price: 44_000 });

    expect(await runPlanTasks()).toMatchObject({ investors: 1, pending: 0 });
    const tags = notifyUser.mock.calls.map(([userId, message]) => [userId, message("es").tag]);
    expect(tags).toEqual([[socio, "alerts"], [socio, "drift"], [socio, "model721"]]);
    await runPlanTasks();
    expect(notifyUser).toHaveBeenCalledTimes(3);
  });
});
