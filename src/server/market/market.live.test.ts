import { beforeAll, describe, expect, it } from "vitest";
import { setupTestDb } from "@/test/db";
import { getFxRate, getHistoricalPrice, getPriceSeries, getQuotes, searchAssets } from "./index";
import { getPopularAssets } from "./popular";
import { binanceHistorical, binanceQuote, coinbaseHistorical, coinbaseQuote } from "./exchanges";
import { yahooQuote } from "./yahoo";

/**
 * Comprobación contra los proveedores reales. Solo se ejecuta con LIVE=1:
 *   LIVE=1 npx vitest run src/server/market/market.live.test.ts
 */
describe.skipIf(!process.env.LIVE)("mercado en vivo", () => {
  beforeAll(async () => {
    await setupTestDb();
  });

  it("busca Bitcoin, Apple y VWCE", async () => {
    const btc = await searchAssets("bitcoin", "crypto");
    const aapl = await searchAssets("apple", "stock");
    const vwce = await searchAssets("VWCE", "etf");
    console.log("search", btc[0], aapl[0], vwce[0]);
    expect(btc.some((r) => r.providerId === "bitcoin")).toBe(true);
    expect(aapl.some((r) => r.providerId === "AAPL")).toBe(true);
    expect(vwce.some((r) => r.providerId === "VWCE.DE")).toBe(true);
    for (const g of ["crypto", "stock", "funds"] as const) {
      console.log("popular", g, (await getPopularAssets(g)).map((r) => `${r.provider}:${r.providerId}`).join(", "));
    }
  });

  it("cotiza en vivo BTC, AAPL, VWCE.DE e ISF.L (GBp → GBP)", async () => {
    const q = await getQuotes([
      { provider: "coingecko", providerId: "bitcoin" },
      { provider: "yahoo", providerId: "AAPL" },
      { provider: "yahoo", providerId: "VWCE.DE" },
      { provider: "yahoo", providerId: "ISF.L" },
    ]);
    console.log("quotes", JSON.stringify(q, null, 1));
    expect(q["coingecko:bitcoin"]?.price).toBeGreaterThan(0);
    expect(q["yahoo:AAPL"]?.currency).toBe("USD");
    expect(q["yahoo:VWCE.DE"]?.currency).toBe("EUR");
    expect(q["yahoo:ISF.L"]?.currency).toBe("GBP");
    expect(q["yahoo:ISF.L"]!.price).toBeLessThan(100);
  });

  it("precio histórico de hace más de un año (incluye sábado)", async () => {
    const date = "2024-03-09"; // sábado
    const btc = await getHistoricalPrice({ provider: "coingecko", providerId: "bitcoin" }, "2024-03-12");
    const aapl = await getHistoricalPrice({ provider: "yahoo", providerId: "AAPL" }, date);
    const vwce = await getHistoricalPrice({ provider: "yahoo", providerId: "VWCE.DE" }, date);
    const eth = await getHistoricalPrice({ provider: "coingecko", providerId: "ethereum" }, "2025-12-20");
    console.log("historical", btc, aapl, vwce, eth);
    expect(btc?.price).toBeGreaterThan(1000);
    expect(aapl?.date).toBe("2024-03-08");
    expect(vwce?.date).toBe("2024-03-08");
    expect(eth?.price).toBeGreaterThan(0);
  });

  it("tipos de cambio actual y pasado", async () => {
    const latest = await getFxRate("EUR", "USD");
    const past = await getFxRate("EUR", "USD", "2024-03-09");
    const ars = await getFxRate("EUR", "ARS");
    console.log("fx", latest, past, ars);
    expect(latest).toBeGreaterThan(0.5);
    expect(past).toBeCloseTo(1.0932, 3);
    expect(ars).toBeGreaterThan(1);
  });

  it("respaldos de cripto (Coinbase, Binance, Yahoo) responden", async () => {
    const [cbh, bnh, cbq, bnq, yq] = await Promise.all([
      coinbaseHistorical("BTC", "2024-03-12"),
      binanceHistorical("BTC", "2024-03-12"),
      coinbaseQuote("BTC"),
      binanceQuote("BTC"),
      yahooQuote("BTC-USD"),
    ]);
    console.log("fallbacks", cbh, bnh, cbq.price, bnq.price, yq.price);
    expect(cbh?.date).toBe("2024-03-12");
    expect(bnh?.date).toBe("2024-03-12");
    expect(cbq.price).toBeGreaterThan(0);
    expect(bnq.price).toBeGreaterThan(0);
    expect(yq.price).toBeGreaterThan(0);
  });

  it("de principio a fin: 100 € en BTC el 12-03-2024 y 100 € en VWCE", async () => {
    const { createTestUser } = await import("@/test/db");
    const { addOperation, getPortfolio, getValueSeries } = await import("@/features/investments/service");
    const user = await createTestUser();
    const btc = (await searchAssets("bitcoin", "crypto")).find((r) => r.providerId === "bitcoin")!;
    const vwce = (await searchAssets("VWCE", "etf")).find((r) => r.providerId === "VWCE.DE")!;
    const a = await addOperation(user, { asset: btc, date: "2024-03-12", currency: "EUR", amountCents: 10_000 });
    const b = await addOperation(user, { asset: vwce, date: "2024-03-12", currency: "EUR", amountCents: 10_000 });
    const p = await getPortfolio(user, "EUR", { sparklines: true });
    const series = await getValueSeries(user, "EUR", "MAX");
    console.log(
      "e2e",
      a.op,
      b.op,
      p.positions.map((x) => ({ name: x.name, value: x.valueCents, pnl: x.pnlRatio, price: x.price, spark: x.sparkline.length })),
      p.totals,
      series.points.length,
      series.points[0],
      series.points.at(-1),
    );
    expect(p.totals.valueCents).toBeGreaterThan(0);
    expect(series.points.length).toBeGreaterThan(100);
  });

  it("series", async () => {
    const s1 = await getPriceSeries({ provider: "coingecko", providerId: "bitcoin" }, "1M");
    const s5 = await getPriceSeries({ provider: "coingecko", providerId: "bitcoin" }, "5Y");
    const sv = await getPriceSeries({ provider: "yahoo", providerId: "VWCE.DE" }, "1Y");
    console.log("series", s1.length, s5.length, sv.length, s5[0], s5.at(-1));
    expect(s1.length).toBeGreaterThan(20);
    expect(s5.length).toBeGreaterThan(200);
    expect(sv.length).toBeGreaterThan(200);
  });
});
