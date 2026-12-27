import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { AssetRef, MarketData, MarketDataRequest, Quote } from "@/server/market";
import { createTestUser, setupTestDb, tables } from "@/test/db";

const market = vi.hoisted(() => ({
  gold: 3_110.34768 as number | null,
  fx: new Map<string, number>(),
}));

vi.mock("@/server/market", async () => {
  const types = await import("@/server/market/types");
  const { refKey, fxKey, seriesKey } = types;
  const quote = (ref: AssetRef): Quote | null => (ref.providerId === "GC=F" && market.gold ? { price: market.gold, currency: "USD", change24h: null, asOf: 1 } : ref.providerId === "0P0000PLAN.F" ? { price: 20, currency: "EUR", change24h: null, asOf: 1 } : null);
  const quotes = (refs: AssetRef[] = []) => Object.fromEntries(refs.map((r) => [refKey(r), quote(r)]));
  const fx = (from: string, to: string) => (from === to ? 1 : (market.fx.get(`${from}${to}`) ?? null));
  return {
    ...types,
    getQuotes: async (refs: AssetRef[]) => quotes(refs),
    getHistoricalPrice: async (ref: AssetRef, date: string) => (quote(ref) ? { price: quote(ref)!.price, currency: quote(ref)!.currency, date } : null),
    getFxRate: async (from: string, to: string) => fx(from, to),
    getSplits: async () => [],
    rememberAssetSymbol: async () => undefined,
    getMarketData: async (req: MarketDataRequest): Promise<MarketData> => ({
      quotes: quotes(req.quotes),
      fx: Object.fromEntries((req.fx ?? []).map((f) => [fxKey(f.from, f.to, f.date), fx(f.from, f.to)])),
      splits: {},
      series: Object.fromEntries((req.series ?? []).map((s) => [seriesKey(s.ref, s.range), null])),
    }),
  };
});

const { addOperation, getAssetDetail, getPortfolio, getValueSeries, updateManualPrice } = await import("./service");
const { addProduct, saveTrade, updateTerms } = await import("./products-service");

let ana: string;
beforeAll(async () => {
  await setupTestDb();
});
beforeEach(async () => {
  market.gold = 3_110.34768;
  market.fx.clear();
  market.fx.set("EURUSD", 1.25).set("USDEUR", 0.8);
  ana = await createTestUser();
});

const position = async (assetId: string, userId = ana) => (await getAssetDetail(userId, assetId, "EUR"))!.position;
const DATE = "2026-01-10";

describe("opciones", () => {
  const SOLD = { kind: "option", underlying: "AAPL", type: "put", position: "short", strike: 200, expiry: "2026-06-19", contracts: 2, multiplier: 100, premium: 3, feeCents: 5_00, currency: "EUR", date: DATE } as const;

  it("vendida: resta de la cartera y gana cuando su prima baja", async () => {
    const { assetId } = await addProduct(ana, SOLD);
    expect((await tables.assets.get(ana, assetId))?.name).toBe("AAPL put 200");
    // Cobró 600 € menos 5 € de comisión.
    expect(await position(assetId)).toMatchObject({ units: -2, valueCents: -600_00, investedCents: -595_00, openedCents: 595_00, pnlCents: -5_00 });

    await updateManualPrice(ana, assetId, { unitPrice: 1 });
    expect(await position(assetId)).toMatchObject({ valueCents: -200_00, pnlCents: 395_00 });
    const portfolio = await getPortfolio(ana, "EUR");
    expect(portfolio.totals).toMatchObject({ valueCents: -200_00, investedCents: -595_00, pnlCents: 395_00, pnlRatio: null });
    expect(portfolio.byKind).toEqual([]);
    expect((await getValueSeries(ana, "EUR", "MAX")).points.at(-1)).toMatchObject({ valueCents: -200_00 });
  });

  it("vendida: vence sin valor y la prima es la ganancia; no se recompra más de lo vendido", async () => {
    const { assetId } = await addProduct(ana, SOLD);
    await expect(saveTrade(ana, assetId, null, { side: "buy", date: "2026-03-01", quantity: 3, premium: 1 })).rejects.toMatchObject({ status: 400, fieldErrors: { quantity: expect.any(String) } });
    await expect(saveTrade(ana, assetId, null, { side: "buy", date: "2026-06-18", quantity: 2, closing: "expired", amountCents: 0 })).rejects.toMatchObject({ fieldErrors: { date: expect.any(String) } });
    await saveTrade(ana, assetId, null, { side: "buy", date: "2026-03-01", quantity: 1, premium: 1.5, feeCents: 1_00 });
    // La mitad de la prima (297,50) menos lo que costó recomprar (151).
    expect(await position(assetId)).toMatchObject({ units: -1, realizedCents: 146_50 });
    await saveTrade(ana, assetId, null, { side: "buy", date: "2026-06-19", quantity: 1, closing: "expired", amountCents: 0 });
    expect(await position(assetId)).toMatchObject({ units: 0, valueCents: 0, investedCents: 0, realizedCents: 146_50 + 297_50 });
  });

  it("comprada: se pierde como mucho la prima, y ejercida se cierra con lo liquidado", async () => {
    const { assetId } = await addProduct(ana, { ...SOLD, type: "call", position: "long" });
    expect(await position(assetId)).toMatchObject({ units: 2, valueCents: 600_00, investedCents: 605_00, pnlCents: -5_00 });
    const op = await saveTrade(ana, assetId, null, { side: "sell", date: "2026-06-19", quantity: 2, closing: "exercised", amountCents: 1_000_00 });
    expect(op.closing).toBe("exercised");
    expect(await position(assetId)).toMatchObject({ units: 0, realizedCents: 395_00 });
    // Corregirla: al final venció sin valor, y el importe de antes no se arrastra.
    await saveTrade(ana, assetId, op.id, { side: "sell", date: "2026-06-19", quantity: 2, closing: "expired", amountCents: 1_000_00 });
    expect(await position(assetId)).toMatchObject({ realizedCents: -605_00 });
  });

  it("pide contratos enteros, una prima y un vencimiento posterior", async () => {
    await expect(addProduct(ana, { ...SOLD, contracts: 1.5 })).rejects.toMatchObject({ fieldErrors: { contracts: expect.any(String) } });
    await expect(addProduct(ana, { ...SOLD, expiry: "2026-01-09" })).rejects.toMatchObject({ fieldErrors: { expiry: expect.any(String) } });
    await expect(addProduct(ana, { ...SOLD, premium: 0.01, contracts: 1, feeCents: 5_00 })).rejects.toMatchObject({ fieldErrors: { feeCents: expect.any(String) } });
    const { assetId } = await addProduct(ana, SOLD);
    await expect(saveTrade(ana, assetId, null, { side: "sell", date: DATE, quantity: 1, closing: "expired" })).rejects.toMatchObject({ fieldErrors: { closing: expect.any(String) } });
    await expect(saveTrade(ana, assetId, null, { side: "buy", date: DATE, quantity: 1, closing: "repaid", amountCents: 0 })).rejects.toMatchObject({ fieldErrors: { closing: expect.any(String) } });
    await expect(saveTrade(ana, assetId, null, { side: "sell", date: DATE, quantity: 1, amountCents: 0 })).rejects.toMatchObject({ fieldErrors: { amountCents: expect.any(String) } });
  });
});

describe("crowdfunding", () => {
  const LOAN = { kind: "crowdfunding", type: "loan", name: "Préstamo 14", platform: "Plataforma", currency: "EUR", date: DATE, amountCents: 1_000_00, annualRate: 0.09, maturityDate: "2027-01-10", payout: "month" } as const;
  const TERMS = { name: LOAN.name, annualRate: 0.09, maturityDate: "2027-01-10", payout: "month" } as const;

  it("vale el capital que queda por devolver", async () => {
    const { assetId } = await addProduct(ana, LOAN);
    expect(await position(assetId)).toMatchObject({ units: 1_000, valueCents: 1_000_00, pnlCents: 0, details: { kind: "crowdfunding", status: "active", platform: "Plataforma" } });
    await saveTrade(ana, assetId, null, { side: "sell", date: "2026-06-01", amountCents: 400_00, closing: "repaid" });
    expect(await position(assetId)).toMatchObject({ units: 600, valueCents: 600_00, investedCents: 600_00, realizedCents: 0 });
  });

  it("en impago vale lo que se espere recuperar, y al darlo por perdido la pérdida es real", async () => {
    const { assetId } = await addProduct(ana, LOAN);
    await updateTerms(ana, assetId, { ...TERMS, status: "default", currentValueCents: 0 });
    expect(await position(assetId)).toMatchObject({ valueCents: 0, investedCents: 1_000_00, pnlCents: -1_000_00, pnlRatio: -1 });
    await updateTerms(ana, assetId, { ...TERMS, status: "default", currentValueCents: 250_00 });
    expect(await position(assetId)).toMatchObject({ valueCents: 250_00, pnlCents: -750_00 });

    await saveTrade(ana, assetId, null, { side: "sell", date: "2026-09-01", quantity: 1_000, amountCents: 200_00, closing: "defaulted" });
    expect(await position(assetId)).toMatchObject({ units: 0, valueCents: 0, realizedCents: -800_00 });
    // Cuenta como posición cerrada, no como una que hay que vigilar.
    expect((await getPortfolio(ana, "EUR")).totals).toMatchObject({ valueCents: 0, investedCents: 0, realizedCents: -800_00 });
  });

  it("si no se recupera nada, se cierra por cero", async () => {
    const { assetId } = await addProduct(ana, LOAN);
    await expect(saveTrade(ana, assetId, null, { side: "sell", date: "2026-09-01", amountCents: 0, closing: "defaulted" })).rejects.toMatchObject({ fieldErrors: { quantity: expect.any(String) } });
    await saveTrade(ana, assetId, null, { side: "sell", date: "2026-09-01", quantity: 1_000, amountCents: 0, closing: "defaulted" });
    expect(await position(assetId)).toMatchObject({ units: 0, realizedCents: -1_000_00 });
  });

  it("el vencimiento no puede ser anterior al principio ni el interés un disparate", async () => {
    await expect(addProduct(ana, { ...LOAN, maturityDate: "2025-01-01" })).rejects.toMatchObject({ fieldErrors: { maturityDate: expect.any(String) } });
    await expect(addProduct(ana, { ...LOAN, annualRate: 9 })).rejects.toMatchObject({ fieldErrors: { annualRate: expect.any(String) } });
    // Lo que no se sabe no se pide.
    const { assetId } = await addProduct(ana, { kind: "crowdfunding", type: "property", name: "Local", currency: "EUR", date: DATE, amountCents: 500_00 });
    expect((await tables.assets.get(ana, assetId))?.details).toEqual({ kind: "crowdfunding", type: "property", platform: null, status: "active", annualRate: null, maturityDate: null, payout: "maturity" });
  });
});

describe("depósitos, letras y bonos", () => {
  it("una letra se compra con descuento y al vencer se gana la diferencia", async () => {
    const { assetId } = await addProduct(ana, { kind: "fixed", type: "bill", name: "Letra a 6 meses", currency: "EUR", date: DATE, amountCents: 985_00, nominalCents: 1_000_00, annualRate: 0.03, maturityDate: "2026-07-10", payout: "month" });
    // Hasta que vence vale lo que costó, y no paga intereses por el camino.
    expect(await position(assetId)).toMatchObject({ units: 1_000, valueCents: 985_00, pnlCents: 0, details: { annualRate: null, payout: "maturity" } });
    await saveTrade(ana, assetId, null, { side: "sell", date: "2026-07-10", quantity: 1_000, amountCents: 1_000_00, closing: "repaid" });
    expect(await position(assetId)).toMatchObject({ units: 0, realizedCents: 15_00 });
  });

  it("en otra moneda, el coste y el resultado van al cambio de cada día", async () => {
    const { assetId } = await addProduct(ana, { kind: "fixed", type: "deposit", name: "Deposit", currency: "USD", date: DATE, amountCents: 1_000_00 });
    expect(await position(assetId)).toMatchObject({ valueCents: 800_00, investedCents: 800_00, quoteCurrency: "USD" });
    market.fx.set("USDEUR", 0.9);
    expect(await position(assetId)).toMatchObject({ valueCents: 900_00, investedCents: 800_00, pnlCents: 100_00 });
    await saveTrade(ana, assetId, null, { side: "sell", date: "2026-07-10", quantity: 1_000, amountCents: 1_000_00, closing: "repaid" });
    expect(await position(assetId)).toMatchObject({ realizedCents: 100_00 });
  });
});

describe("metales", () => {
  const BAR = { kind: "metal", metal: "gold", name: "Lingote", grams: 100, purity: 1, currency: "EUR", date: DATE, amountCents: 8_400_00 } as const;

  it("vale su peso al precio del metal, y calcula el premium que se pagó", async () => {
    // El oro está a 100 $ el gramo: 100 g son 10.000 $, 8.000 €.
    const { assetId } = await addProduct(ana, BAR);
    expect(await position(assetId)).toMatchObject({ valueCents: 8_000_00, investedCents: 8_400_00, pnlCents: -400_00, stale: false });
    expect((await tables.investmentOps.all(ana))[0].premiumCents).toBe(400_00);
    const half = await addProduct(ana, { ...BAR, name: null, purity: 0.5, premiumCents: 100_00 });
    expect(await position(half.assetId)).toMatchObject({ name: "Oro", valueCents: 4_000_00 });
    // Cada pieza es una inversión, aunque compartan metal; y el oro como materia prima, otra.
    expect(await tables.assets.count(ana)).toBe(2);
    await addOperation(ana, { asset: { provider: "yahoo", providerId: "GC=F", kind: "commodity", symbol: "GC=F", name: "Oro" }, side: "buy", date: DATE, currency: "EUR", units: 1, unitPrice: 3_000 });
    expect(await tables.assets.count(ana)).toBe(3);
  });

  it("se vende por gramos", async () => {
    const { assetId } = await addProduct(ana, BAR);
    await saveTrade(ana, assetId, null, { side: "sell", date: "2026-05-01", quantity: 25, amountCents: 2_500_00, currency: "EUR" });
    expect(await position(assetId)).toMatchObject({ valueCents: 6_000_00, investedCents: 6_300_00, realizedCents: 400_00 });
    await expect(saveTrade(ana, assetId, null, { side: "sell", date: "2026-05-02", quantity: 80, amountCents: 1_00 })).rejects.toMatchObject({ status: 400 });
    await expect(updateManualPrice(ana, assetId, { currentValueCents: 1 })).rejects.toMatchObject({ status: 400 });
  });

  it("sin precio de ese día no se inventa el premium", async () => {
    market.gold = null;
    const { assetId } = await addProduct(ana, BAR);
    expect((await tables.investmentOps.all(ana))[0].premiumCents).toBeNull();
    expect(await position(assetId)).toMatchObject({ valueCents: 8_400_00, stale: true });
  });
});

describe("planes de pensiones", () => {
  it("por participaciones: cada aportación al valor liquidativo de su día", async () => {
    const { assetId } = await addProduct(ana, { kind: "pension", name: "Plan", currency: "EUR", date: DATE, amountCents: 1_000_00, unitPrice: 10, currentUnitPrice: 12 });
    expect(await position(assetId)).toMatchObject({ units: 100, valueCents: 1_200_00, pnlCents: 200_00 });
    await saveTrade(ana, assetId, null, { side: "buy", date: "2026-02-10", amountCents: 600_00, unitPrice: 12 });
    await updateManualPrice(ana, assetId, { unitPrice: 14 });
    expect(await position(assetId)).toMatchObject({ units: 150, valueCents: 2_100_00, investedCents: 1_600_00 });
  });

  it("sin valor liquidativo: solo lo aportado y lo que vale", async () => {
    const { assetId } = await addProduct(ana, { kind: "pension", name: "Plan", currency: "EUR", date: DATE, amountCents: 1_000_00, currentValueCents: 1_100_00 });
    await saveTrade(ana, assetId, null, { side: "buy", date: "2026-02-10", amountCents: 550_00 });
    expect(await position(assetId)).toMatchObject({ valueCents: 1_650_00, investedCents: 1_550_00 });
    await updateManualPrice(ana, assetId, { currentValueCents: 1_800_00 });
    const { units } = await position(assetId);
    await saveTrade(ana, assetId, null, { side: "sell", date: "2026-03-10", quantity: units, amountCents: 1_810_00 });
    expect(await position(assetId)).toMatchObject({ units: 0, valueCents: 0, realizedCents: 260_00 });
  });

  it("uno del buscador va con su precio y no se mezcla con el mismo fondo", async () => {
    const fund = { provider: "yahoo", providerId: "0P0000PLAN.F", symbol: "0P0000PLAN.F", name: "Plan indexado" } as const;
    const plan = await addOperation(ana, { asset: { ...fund, kind: "pension" }, side: "buy", date: DATE, currency: "EUR", amountCents: 1_000_00 });
    const other = await addOperation(ana, { asset: { ...fund, kind: "fund" }, side: "buy", date: DATE, currency: "EUR", amountCents: 500_00 });
    expect(other.assetId).not.toBe(plan.assetId);
    expect(await position(plan.assetId)).toMatchObject({ kind: "pension", units: 50, valueCents: 1_000_00 });
  });
});

describe("permisos", () => {
  it("nadie ve, cierra ni cambia lo de otra persona", async () => {
    const leo = await createTestUser();
    const { assetId } = await addProduct(ana, { kind: "crowdfunding", type: "loan", name: "Suyo", currency: "EUR", date: DATE, amountCents: 100_00 });
    const [op] = await tables.investmentOps.all(ana);
    const trade = { side: "sell", date: "2026-02-01", quantity: 100, amountCents: 100_00 } as const;
    expect(await getAssetDetail(leo, assetId, "EUR")).toBeNull();
    await expect(saveTrade(leo, assetId, null, trade)).rejects.toMatchObject({ status: 404 });
    await expect(updateTerms(leo, assetId, { name: "Mío", status: "default" })).rejects.toMatchObject({ status: 404 });
    await expect(updateManualPrice(leo, assetId, { currentValueCents: 0 })).rejects.toMatchObject({ status: 404 });
    const own = await addProduct(leo, { kind: "crowdfunding", type: "loan", name: "Otro", currency: "EUR", date: DATE, amountCents: 100_00 });
    // Ni con un activo propio y la operación de otro.
    await expect(saveTrade(leo, own.assetId, op.id, trade)).rejects.toMatchObject({ status: 404 });
    expect(await tables.investmentOps.all(ana)).toEqual([op]);
    expect((await tables.assets.get(ana, assetId))?.name).toBe("Suyo");
  });

  it("los formularios de estos tipos no valen para una acción", async () => {
    const { assetId } = await addOperation(ana, { asset: { provider: "yahoo", providerId: "0P0000PLAN.F", kind: "fund", symbol: "X", name: "X" }, side: "buy", date: DATE, currency: "EUR", units: 1, unitPrice: 20 });
    await expect(saveTrade(ana, assetId, null, { side: "sell", date: DATE, quantity: 1, amountCents: 1 })).rejects.toMatchObject({ status: 400 });
    await expect(updateTerms(ana, assetId, { name: "X" })).rejects.toMatchObject({ status: 400 });
  });
});
