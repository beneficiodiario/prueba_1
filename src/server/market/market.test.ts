import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { setupTestDb } from "@/test/db";
import {
  clearCacheMemo,
  FOREVER_RETENTION_S,
  LruCache,
  MIN_RETENTION_S,
  readCache,
  retentionSeconds,
  TTL,
  writeCache,
} from "./cache";
import { parseCoinGeckoHistory, parseCoinGeckoMarketChart, parseCoinGeckoSearch, parseCoinGeckoSimplePrice } from "./coingecko";
import { parseBinanceKlines, parseCoinbaseCandles, parseCoinbaseStats } from "./exchanges";
import { parseFrankfurter } from "./fx";
import {
  capPoints,
  getFxRate,
  getHistoricalPrice,
  getMarketData,
  getPriceSeries,
  getPriceSeriesWithCurrency,
  getQuotes,
  getSplits,
  MAX_SERIES_POINTS,
  searchAssets,
} from "./index";
import { fxKey, isValidProviderId, refKey, safeLogoUrl, seriesKey } from "./types";
import { addDaysISO, lastOnOrBefore, toDMY } from "./util";
import { normalizeCurrency, parseYahooChart, parseYahooDividends, parseYahooSearch, parseYahooSplits } from "./yahoo";

// ───────────── utilidades de simulación ─────────────

type Route = (url: URL) => { status?: number; body: unknown } | null;
const calls: string[] = [];

function mockFetch(...routes: Route[]) {
  const fn = vi.fn(async (input: string | URL | Request) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    calls.push(url.href);
    for (const r of routes) {
      const res = r(url);
      if (res) {
        return new Response(JSON.stringify(res.body), {
          status: res.status ?? 200,
          headers: { "content-type": "application/json" },
        });
      }
    }
    return new Response(JSON.stringify({ error: "no route" }), { status: 500 });
  });
  vi.stubGlobal("fetch", fn);
  return fn;
}

const ts = (iso: string, hourUTC = 0) => Date.parse(`${iso}T${String(hourUTC).padStart(2, "0")}:00:00Z`) / 1000;

function yahooChartBody(opts: {
  symbol: string;
  currency: string;
  price: number;
  changePct?: number;
  gmtoffset?: number;
  points: [string, number | null][];
  hourUTC?: number;
}) {
  return {
    chart: {
      result: [
        {
          meta: {
            currency: opts.currency,
            symbol: opts.symbol,
            regularMarketPrice: opts.price,
            regularMarketChangePercent: opts.changePct,
            regularMarketTime: ts("2026-12-01", 16),
            gmtoffset: opts.gmtoffset ?? 0,
            longName: `${opts.symbol} name`,
          },
          timestamp: opts.points.map(([d]) => ts(d, opts.hourUTC ?? 8)),
          indicators: { quote: [{ close: opts.points.map(([, c]) => c) }] },
        },
      ],
      error: null,
    },
  };
}

beforeAll(async () => {
  await setupTestDb();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  calls.length = 0;
});

// ───────────── parsers puros ─────────────

describe("parsers de proveedores", () => {
  it("Yahoo: convierte peniques (GBp) a libras y fechas con el huso de la bolsa", () => {
    const c = parseYahooChart(
      yahooChartBody({
        symbol: "ISF.L",
        currency: "GBp",
        price: 1054.2,
        changePct: 0.919,
        points: [
          ["2026-11-27", 1045],
          ["2026-11-28", null],
          ["2026-11-30", 1044.6],
        ],
      }),
    );
    expect(c.currency).toBe("GBP");
    expect(c.price).toBeCloseTo(10.542, 9);
    expect(c.change24h).toBeCloseTo(0.00919, 9);
    expect(c.points).toEqual([
      { date: "2026-11-27", price: 10.45 },
      { date: "2026-11-30", price: 10.446 },
    ]);
  });

  it("Yahoo: la barra diaria de EE. UU. a las 14:30 UTC cae en su día local", () => {
    const body = yahooChartBody({ symbol: "AAPL", currency: "USD", price: 10, gmtoffset: -18000, hourUTC: 14, points: [["2024-03-08", 170.73]] });
    expect(parseYahooChart(body).points[0].date).toBe("2024-03-08");
  });

  it("Yahoo: calcula la variación con el cierre anterior si falta el %", () => {
    const body = yahooChartBody({ symbol: "X", currency: "EUR", price: 110, points: [["2026-11-27", 100], ["2026-11-30", 110]] });
    expect(parseYahooChart(body).change24h).toBeCloseTo(0.1, 9);
  });

  it("Yahoo: símbolo inexistente lanza", () => {
    expect(() => parseYahooChart({ chart: { result: null, error: { code: "Not Found" } } })).toThrow();
    expect(() => parseYahooChart("<html>")).toThrow();
  });

  it("normaliza monedas en subunidades", () => {
    expect(normalizeCurrency("GBp")).toEqual({ currency: "GBP", divisor: 100 });
    expect(normalizeCurrency("ZAc")).toEqual({ currency: "ZAR", divisor: 100 });
    expect(normalizeCurrency("usd")).toEqual({ currency: "USD", divisor: 1 });
    expect(normalizeCurrency(null)).toEqual({ currency: "USD", divisor: 1 });
  });

  it("Yahoo search: mapea tipos y descarta índices/divisas", () => {
    const r = parseYahooSearch({
      quotes: [
        { symbol: "VWCE.DE", quoteType: "ETF", longname: "Vanguard FTSE All-World", exchDisp: "XETRA" },
        { symbol: "AAPL", quoteType: "EQUITY", shortname: "Apple Inc.", exchDisp: "NASDAQ" },
        { symbol: "^GSPC", quoteType: "INDEX", shortname: "S&P 500" },
        { symbol: "GC=F", quoteType: "FUTURE", shortname: "Gold" },
        { symbol: "BTC-USD", quoteType: "CRYPTOCURRENCY", shortname: "Bitcoin USD" },
        { quoteType: "EQUITY" },
      ],
    });
    expect(r.map((x) => [x.providerId, x.kind])).toEqual([
      ["VWCE.DE", "etf"],
      ["AAPL", "stock"],
      ["GC=F", "commodity"],
      ["BTC-USD", "crypto"],
    ]);
    expect(r[3].currency).toBe("USD");
    expect(parseYahooSearch(null)).toEqual([]);
  });

  it("CoinGecko: búsqueda, precios, histórico y series", () => {
    expect(
      parseCoinGeckoSearch({
        coins: [
          { id: "bitcoin", name: "Bitcoin", symbol: "btc", large: "https://coin-images.coingecko.com/coins/images/1/large/bitcoin.png" },
          { id: "x" },
        ],
      }),
    ).toEqual([
      {
        provider: "coingecko",
        providerId: "bitcoin",
        kind: "crypto",
        symbol: "BTC",
        name: "Bitcoin",
        currency: "USD",
        exchange: null,
        logoUrl: "https://coin-images.coingecko.com/coins/images/1/large/bitcoin.png",
      },
    ]);
    const q = parseCoinGeckoSimplePrice({ bitcoin: { usd: 59513, usd_24h_change: -0.18, last_updated_at: 1796168799 }, bad: { usd: 0 } });
    expect(q.bitcoin).toEqual({ price: 59513, currency: "USD", change24h: -0.0018, asOf: 1796168799000 });
    expect(q.bad).toBeUndefined();
    expect(parseCoinGeckoHistory({ market_data: { current_price: { usd: 67000 } } }, "2026-03-12")).toEqual({ price: 67000, currency: "USD", date: "2026-03-12" });
    expect(parseCoinGeckoHistory({ id: "bitcoin" }, "2026-03-12")).toBeNull();
    expect(() => parseCoinGeckoHistory({ error: { status: { error_code: 10012 } } }, "2020-01-01")).toThrow();
    const series = parseCoinGeckoMarketChart({
      prices: [
        [Date.parse("2026-11-30T00:00:00Z"), 1],
        [Date.parse("2026-12-01T00:00:00Z"), 2],
        [Date.parse("2026-12-01T23:10:00Z"), 3],
      ],
    });
    expect(series).toEqual([
      { date: "2026-11-30", price: 1 },
      { date: "2026-12-01", price: 3 },
    ]);
  });

  it("Coinbase, Binance y Frankfurter", () => {
    expect(parseCoinbaseStats({ open: "100", last: "110" })).toMatchObject({ price: 110, currency: "USD" });
    expect(parseCoinbaseStats({ open: "100", last: "110" }).change24h).toBeCloseTo(0.1, 9);
    expect(parseCoinbaseCandles([[ts("2024-03-12"), 1, 2, 1.5, 71475.93, 9], [ts("2024-03-11"), 1, 2, 1, 70000, 1]])).toEqual([
      { date: "2024-03-11", price: 70000 },
      { date: "2024-03-12", price: 71475.93 },
    ]);
    expect(parseBinanceKlines([[ts("2024-03-12") * 1000, "72078.1", "73000", "68620", "71452.01"]])).toEqual([{ date: "2024-03-12", price: 71452.01 }]);
    expect(parseFrankfurter({ base: "EUR", date: "2024-03-08", rates: { USD: 1.0932 } }, "USD")).toEqual({ rate: 1.0932, date: "2024-03-08" });
    expect(parseFrankfurter({ message: "not found" }, "USD")).toBeNull();
  });

  it("utilidades de fechas y búsqueda binaria", () => {
    const pts = [
      { date: "2024-03-07", price: 1 },
      { date: "2024-03-08", price: 2 },
      { date: "2024-03-11", price: 3 },
    ];
    expect(lastOnOrBefore(pts, "2024-03-09")?.price).toBe(2);
    expect(lastOnOrBefore(pts, "2024-03-11")?.price).toBe(3);
    expect(lastOnOrBefore(pts, "2024-03-01")).toBeNull();
    expect(addDaysISO("2024-02-28", 2)).toBe("2024-03-01");
    expect(toDMY("2024-03-12")).toBe("12-03-2024");
  });

  it("LRU caduca y expulsa el más antiguo", () => {
    const lru = new LruCache<number>(2, 1000);
    lru.set("a", 1, 0);
    lru.set("b", 2, 0);
    lru.get("a", 1);
    lru.set("c", 3, 2);
    expect(lru.get("b", 3)).toBeUndefined();
    expect(lru.get("a", 3)).toBe(1);
    expect(lru.get("a", 5000)).toBeUndefined();
  });
});

// ───────────── API pública con fetch simulado y caché real ─────────────

describe("getQuotes", () => {
  it("agrupa cripto en una sola petición, cachea 60 s y sirve caducado si el proveedor cae", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-02T10:00:00Z"));
    mockFetch(
      (u) =>
        u.pathname.endsWith("/simple/price")
          ? { body: { "q-coin-a": { usd: 100, usd_24h_change: 5 }, "q-coin-b": { usd: 2, usd_24h_change: -1 } } }
          : null,
      (u) =>
        u.pathname.includes("/v8/finance/chart/QTEST.L")
          ? { body: yahooChartBody({ symbol: "QTEST.L", currency: "GBp", price: 250, changePct: 1, points: [["2026-12-01", 250]] }) }
          : null,
    );
    const refs = [
      { provider: "coingecko" as const, providerId: "q-coin-a" },
      { provider: "coingecko" as const, providerId: "q-coin-b" },
      { provider: "yahoo" as const, providerId: "QTEST.L" },
    ];
    const first = await getQuotes(refs);
    expect(calls.filter((c) => c.includes("simple/price"))).toHaveLength(1);
    expect(first["coingecko:q-coin-a"]).toMatchObject({ price: 100, currency: "USD", change24h: 0.05 });
    expect(first["yahoo:QTEST.L"]).toMatchObject({ price: 2.5, currency: "GBP" });

    // Dentro del TTL: sin red.
    calls.length = 0;
    vi.setSystemTime(new Date("2026-12-02T10:00:30Z"));
    const second = await getQuotes(refs);
    expect(calls).toHaveLength(0);
    expect(second["coingecko:q-coin-a"]?.stale).toBeUndefined();

    // Pasado el TTL y con todo caído: dato anterior con stale = true; sin caché → null.
    vi.setSystemTime(new Date("2026-12-02T10:02:00Z"));
    mockFetch(() => ({ status: 500, body: {} }));
    const third = await getQuotes([...refs, { provider: "yahoo", providerId: "NEVER-SEEN" }]);
    expect(third["coingecko:q-coin-a"]).toMatchObject({ price: 100, stale: true });
    expect(third["yahoo:QTEST.L"]).toMatchObject({ price: 2.5, stale: true });
    expect(third["yahoo:NEVER-SEEN"]).toBeNull();
  });

  describe("respaldos por símbolo cuando CoinGecko no da precio", () => {
    /** CoinGecko limitado y los precios que dan Yahoo y Coinbase para un símbolo. */
    async function quoteWithout(id: string, symbol: string, yahoo: number | null, coinbase: number | null) {
      await writeCache(`meta:coingecko:${id}`, { price: 0, currency: "", meta: { symbol } });
      mockFetch(
        (u) => (u.pathname.endsWith("/simple/price") ? { body: {} } : null),
        (u) =>
          yahoo !== null && u.pathname.includes(`/chart/${symbol}-USD`)
            ? { body: yahooChartBody({ symbol: `${symbol}-USD`, currency: "USD", price: yahoo, points: [["2026-12-01", yahoo]] }) }
            : null,
        (u) => (coinbase !== null && u.pathname === `/products/${symbol}-USD/stats` ? { body: { last: String(coinbase), open: String(coinbase) } } : null),
      );
      return (await getQuotes([{ provider: "coingecko", providerId: id }]))[`coingecko:${id}`];
    }

    it("sin precio anterior, vale si dos fuentes coinciden", async () => {
      expect(await quoteWithout("fb-agree", "FBA", 7, 7.05)).toMatchObject({ price: 7.05, currency: "USD" });
    });

    it("sin precio anterior, una sola fuente no basta: UBTC en Yahoo es United Bitcoin, no Unit Bitcoin", async () => {
      expect(await quoteWithout("fb-unit-bitcoin", "UBTC", 1.04, null)).toBeNull();
    });

    it("si las dos fuentes no coinciden, no se elige ninguna", async () => {
      expect(await quoteWithout("fb-jupiter", "JUP", 0.0000049, 0.19)).toBeNull();
    });

    it("con un precio anterior de CoinGecko, se queda con la fuente que encaja", async () => {
      await writeCache("coingecko:fb-known:latest", { price: 0.2, currency: "USD", meta: null, fetchedAt: Date.now() - 60 * 60_000 }, 60_000);
      expect(await quoteWithout("fb-known", "FBK", 0.0000049, 0.19)).toMatchObject({ price: 0.19 });
    });
  });
});

describe("getHistoricalPrice", () => {
  it("un sábado devuelve el cierre del viernes y lo guarda para siempre", async () => {
    mockFetch((u) =>
      u.pathname.includes("/chart/HIST.DE")
        ? {
            body: yahooChartBody({
              symbol: "HIST.DE",
              currency: "EUR",
              price: 170,
              gmtoffset: 3600,
              points: [
                ["2024-03-07", 115.1],
                ["2024-03-08", 115.12],
                ["2024-03-11", 114.5],
              ],
            }),
          }
        : null,
    );
    const h = await getHistoricalPrice({ provider: "yahoo", providerId: "HIST.DE" }, "2024-03-09");
    expect(h).toEqual({ price: 115.12, currency: "EUR", date: "2024-03-08" });
    const p1 = new URL(calls[0]).searchParams.get("period1");
    expect(Number(p1)).toBeLessThan(ts("2024-03-09"));

    // Ya cacheado: aunque el proveedor caiga, sigue disponible (sin red).
    mockFetch(() => ({ status: 500, body: {} }));
    calls.length = 0;
    expect(await getHistoricalPrice({ provider: "yahoo", providerId: "HIST.DE" }, "2024-03-09")).toEqual(h);
    expect(calls).toHaveLength(0);
  });

  it("cripto con más de un año: no llama a CoinGecko (plan público) y usa Yahoo", async () => {
    await writeCache("meta:coingecko:old-coin", { price: 0, currency: "", meta: { symbol: "OLD" } });
    mockFetch((u) =>
      u.pathname.includes("/chart/OLD-USD")
        ? { body: yahooChartBody({ symbol: "OLD-USD", currency: "USD", price: 9, points: [["2023-05-01", 3.5]] }) }
        : null,
    );
    const h = await getHistoricalPrice({ provider: "coingecko", providerId: "old-coin" }, "2023-05-01");
    expect(h).toEqual({ price: 3.5, currency: "USD", date: "2023-05-01" });
    expect(calls.some((c) => c.includes("coingecko.com"))).toBe(false);
  });

  it("cripto reciente: CoinGecko primero; si falla, Coinbase", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-02T10:00:00Z"));
    await writeCache("meta:coingecko:cb-coin", { price: 0, currency: "", meta: { symbol: "CBC" } });
    mockFetch(
      (u) => (u.hostname === "api.exchange.coinbase.com" ? { body: [[ts("2026-11-20"), 1, 2, 1, 42, 1]] } : null),
      () => ({ status: 500, body: {} }),
    );
    const h = await getHistoricalPrice({ provider: "coingecko", providerId: "cb-coin" }, "2026-11-20");
    expect(h).toEqual({ price: 42, currency: "USD", date: "2026-11-20" });
    expect(calls[0]).toContain("coingecko.com");
  });

  it("fecha no válida → null; sin datos y sin caché → null", async () => {
    mockFetch(() => ({ status: 500, body: {} }));
    expect(await getHistoricalPrice({ provider: "yahoo", providerId: "AAPL" }, "2024-02-30")).toBeNull();
    expect(await getHistoricalPrice({ provider: "yahoo", providerId: "NOPE" }, "2024-03-01")).toBeNull();
  });
});

describe("getFxRate", () => {
  /** Yahoo con solo los pares del dólar: `USDxxx=X`. */
  const perDollar = (rates: Record<string, number>) => (u: URL) => {
    const currency = /\/chart\/USD([A-Z]{3})(?:%3D|=)X/.exec(u.pathname)?.[1];
    const price = currency ? rates[currency] : undefined;
    return currency && price ? { body: yahooChartBody({ symbol: `USD${currency}=X`, currency, price, points: [["2026-12-01", price]] }) } : null;
  };

  it("misma moneda = 1 sin red; fin de semana usa el día hábil anterior (Frankfurter)", async () => {
    const fn = mockFetch((u) =>
      u.hostname === "api.frankfurter.dev" && u.pathname === "/v1/2024-03-09"
        ? { body: { amount: 1, base: "EUR", date: "2024-03-08", rates: { USD: 1.0932 } } }
        : null,
    );
    expect(await getFxRate("eur", "EUR")).toBe(1);
    expect(fn).not.toHaveBeenCalled();
    expect(await getFxRate("EUR", "USD", "2024-03-09")).toBe(1.0932);
    expect(calls[0]).toContain("base=EUR&symbols=USD");
  });

  it("si Frankfurter no publica la moneda, usa Yahoo", async () => {
    mockFetch(
      (u) => (u.hostname === "api.frankfurter.dev" ? { status: 404, body: { message: "not found" } } : null),
      perDollar({ ARS: 1500, EUR: 0.8 }),
    );
    expect(await getFxRate("EUR", "ARS")).toBeCloseTo(1875, 9);
  });

  it("entre dos monedas poco negociadas, o con una muy baja, pasa por el dólar", async () => {
    mockFetch(
      (u) => (u.hostname === "api.frankfurter.dev" ? { status: 404, body: { message: "not found" } } : null),
      perDollar({ ARS: 1500, COP: 3900, VND: 26000, EUR: 0.8 }),
    );
    expect(await getFxRate("ARS", "COP")).toBeCloseTo(2.6, 9);
    expect(await getFxRate("VND", "EUR")).toBeCloseTo(0.8 / 26000, 12);
    expect(await getFxRate("COP", "USD")).toBeCloseTo(1 / 3900, 12);
  });

  it("caché 1 h para el último cambio y valor caducado si todo falla", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-02T10:00:00Z"));
    mockFetch((u) => (u.hostname === "api.frankfurter.dev" ? { body: { rates: { CHF: 0.93 } } } : null));
    expect(await getFxRate("EUR", "CHF")).toBe(0.93);
    vi.setSystemTime(new Date("2026-12-02T12:00:00Z"));
    mockFetch(() => ({ status: 500, body: {} }));
    expect(await getFxRate("EUR", "CHF")).toBe(0.93);
    const entry = await readCache("fx:EUR:CHF:latest");
    expect(entry?.fetchedAt).toBe(Date.parse("2026-12-02T10:00:00Z"));
    expect(await getFxRate("EUR", "XYZ")).toBeNull();
    expect(await getFxRate("EUR", "nope")).toBeNull();
  });
});

describe("searchAssets y series", () => {
  it("cripto desde CoinGecko; acciones filtradas desde Yahoo; errores → lista vacía", async () => {
    mockFetch(
      (u) => (u.pathname.endsWith("/search") && u.hostname.includes("coingecko") ? { body: { coins: [{ id: "bitcoin", name: "Bitcoin", symbol: "btc" }] } } : null),
      (u) =>
        u.pathname.endsWith("/finance/search")
          ? { body: { quotes: [{ symbol: "AAPL", quoteType: "EQUITY", shortname: "Apple" }, { symbol: "APLE", quoteType: "ETF", shortname: "x" }] } }
          : null,
    );
    expect((await searchAssets("bitc", "crypto")).map((r) => r.providerId)).toEqual(["bitcoin"]);
    expect((await searchAssets("appl", "stock")).map((r) => r.providerId)).toEqual(["AAPL"]);
    expect(await searchAssets("   ")).toEqual([]);
    mockFetch(() => ({ status: 500, body: {} }));
    expect(await searchAssets("zzzz-nothing", "etf")).toEqual([]);
  });

  it("serie de Yahoo cacheada; si cae, devuelve la última guardada", async () => {
    mockFetch((u) =>
      u.pathname.includes("/chart/SER.MC")
        ? { body: yahooChartBody({ symbol: "SER.MC", currency: "EUR", price: 3, points: [["2026-11-28", 2], ["2026-12-01", 3]] }) }
        : null,
    );
    const s = await getPriceSeries({ provider: "yahoo", providerId: "SER.MC" }, "1M");
    expect(s).toEqual([
      { date: "2026-11-28", price: 2 },
      { date: "2026-12-01", price: 3 },
    ]);
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.now() + 24 * 60 * 60_000);
    mockFetch(() => ({ status: 500, body: {} }));
    expect(await getPriceSeries({ provider: "yahoo", providerId: "SER.MC" }, "1M")).toEqual(s);
    expect(await getPriceSeries({ provider: "yahoo", providerId: "NONE.MC" }, "1M")).toEqual([]);
  });
});

// ───────────── QA: validación, caché y transporte ─────────────

describe("QA: identificadores y logos", () => {
  it("lista blanca de ids antes de construir URLs", () => {
    for (const ok of ["bitcoin", "usd-coin", "VWCE.DE", "BRK-B", "EURUSD=X", "GC=F", "M&M.NS", "^GSPC", "0P0000XXXX.F"]) {
      const provider = /^[a-z0-9-]+$/.test(ok) ? "coingecko" : "yahoo";
      expect(isValidProviderId(provider, ok), ok).toBe(true);
    }
    for (const bad of ["", ".", "..", "a..b", "../v7/finance", "a/b", "a?b=1", "a#b", "a b", "%2e%2e", "a\b", "x".repeat(81)]) {
      expect(isValidProviderId("coingecko", bad), bad).toBe(false);
      expect(isValidProviderId("yahoo", bad), bad).toBe(false);
    }
    expect(isValidProviderId("manual", "bitcoin")).toBe(false);
  });

  it("ids no válidos no salen a la red", async () => {
    const fn = mockFetch(() => ({ body: {} }));
    const q = await getQuotes([{ provider: "yahoo", providerId: "../../v7/finance/quote" }]);
    expect(q["yahoo:../../v7/finance/quote"]).toBeNull();
    expect(await getHistoricalPrice({ provider: "yahoo", providerId: "a/b" }, "2024-03-01")).toBeNull();
    expect(await getPriceSeriesWithCurrency({ provider: "coingecko", providerId: "a?x=1" }, "1M")).toBeNull();
    expect(fn).not.toHaveBeenCalled();
  });

  it("logos: solo https de los hosts de imágenes de CoinGecko", () => {
    expect(safeLogoUrl("https://coin-images.coingecko.com/coins/images/1/large/bitcoin.png")).toContain("coin-images.coingecko.com");
    expect(safeLogoUrl("http://coin-images.coingecko.com/x.png")).toBeNull();
    expect(safeLogoUrl("https://evil.example/x.png")).toBeNull();
    expect(safeLogoUrl("https://user:pw@assets.coingecko.com/x.png")).toBeNull();
    expect(safeLogoUrl("javascript:alert(1)")).toBeNull();
    expect(parseCoinGeckoSearch({ coins: [{ id: "a", name: "A", symbol: "a", large: "https://tracker.example/p.gif" }] })[0].logoUrl).toBeNull();
  });

  it("USX (centavos de dólar) se normaliza como GBp", () => {
    expect(normalizeCurrency("USX")).toEqual({ currency: "USD", divisor: 100 });
  });
});

describe("QA: transporte HTTP", () => {
  it("no sigue redirecciones: se piden con redirect manual y un 302 cuenta como fallo", async () => {
    const inits: (RequestInit | undefined)[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_input: string | URL | Request, init?: RequestInit) => {
        inits.push(init);
        return new Response("", { status: 302, headers: { location: "https://elsewhere.example/" } });
      }),
    );
    const q = await getQuotes([{ provider: "yahoo", providerId: "REDIR.DE" }]);
    expect(q["yahoo:REDIR.DE"]).toBeNull();
    expect(inits.length).toBeGreaterThan(0);
    expect(inits.every((i) => i?.redirect === "manual")).toBe(true);
  });

  it("un timeout no se reintenta en el mismo host (antes: 2 intentos × 8 s por host)", async () => {
    const fn = vi.fn(async () => {
      throw new DOMException("The operation was aborted due to timeout", "TimeoutError");
    });
    vi.stubGlobal("fetch", fn);
    const q = await getQuotes([{ provider: "yahoo", providerId: "SLOW.DE" }]);
    expect(q["yahoo:SLOW.DE"]).toBeNull();
    // Un intento por host (query1 y query2), sin reintentos.
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it("respuestas desmesuradas se rechazan", async () => {
    const valid = yahooChartBody({ symbol: "HUGE.DE", currency: "EUR", price: 1, points: [["2026-12-01", 1]] });
    mockFetch((u) => (u.pathname.includes("/chart/HUGE.DE") ? { body: { ...valid, padding: "a".repeat(5_000_001) } } : null));
    expect(await getPriceSeries({ provider: "yahoo", providerId: "HUGE.DE" }, "1M")).toEqual([]);
  });
});

describe("QA: caché", () => {
  it("un cierre reciente aún no publicado no se guarda para siempre", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-02T10:00:00Z"));
    mockFetch((u) =>
      u.pathname.includes("/chart/REC.DE")
        ? { body: yahooChartBody({ symbol: "REC.DE", currency: "EUR", price: 10, points: [["2026-11-30", 10]] }) }
        : null,
    );
    const ref = { provider: "yahoo" as const, providerId: "REC.DE" };
    expect(await getHistoricalPrice(ref, "2026-12-01")).toEqual({ price: 10, currency: "EUR", date: "2026-11-30" });

    // Horas después Yahoo ya publica el cierre del día 1.
    vi.setSystemTime(new Date("2026-12-02T17:00:00Z"));
    mockFetch((u) =>
      u.pathname.includes("/chart/REC.DE")
        ? { body: yahooChartBody({ symbol: "REC.DE", currency: "EUR", price: 11, points: [["2026-11-30", 10], ["2026-12-01", 11]] }) }
        : null,
    );
    expect(await getHistoricalPrice(ref, "2026-12-01")).toEqual({ price: 11, currency: "EUR", date: "2026-12-01" });
  });

  it("fecha del usuario un día por delante del servidor → precio en vivo con esa fecha", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-02T10:00:00Z"));
    mockFetch((u) =>
      u.pathname.includes("/chart/TZ.DE")
        ? { body: yahooChartBody({ symbol: "TZ.DE", currency: "EUR", price: 12, points: [["2026-12-02", 12]] }) }
        : null,
    );
    const h = await getHistoricalPrice({ provider: "yahoo", providerId: "TZ.DE" }, "2026-12-03");
    expect(h).toEqual({ price: 12, currency: "EUR", date: "2026-12-03" });
  });

  it("una búsqueda con un proveedor caído se recuerda solo unos minutos", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-02T10:00:00Z"));
    mockFetch(
      (u) => (u.hostname.includes("coingecko") ? { status: 500, body: {} } : null),
      (u) => (u.pathname.endsWith("/finance/search") ? { body: { quotes: [{ symbol: "PART", quoteType: "EQUITY", shortname: "Part" }] } } : null),
    );
    expect((await searchAssets("partialq")).map((r) => r.providerId)).toEqual(["PART"]);

    vi.setSystemTime(new Date("2026-12-02T10:05:00Z"));
    mockFetch(
      (u) => (u.hostname.includes("coingecko") ? { body: { coins: [{ id: "partial-coin", name: "Partial", symbol: "prt" }] } } : null),
      (u) => (u.pathname.endsWith("/finance/search") ? { body: { quotes: [{ symbol: "PART", quoteType: "EQUITY", shortname: "Part" }] } } : null),
    );
    expect((await searchAssets("partialq")).map((r) => r.providerId)).toEqual(["partial-coin", "PART"]);
  });
});

// ───────────── Splits ─────────────

/** Forma real verificada (NVDA 10:1, 2024-06-10; la marca es la apertura 13:30 UTC). */
function yahooSplitsBody(splits: Record<string, unknown> | undefined, gmtoffset = -14400) {
  return {
    chart: {
      result: [
        {
          meta: { currency: "USD", symbol: "NVDA", gmtoffset },
          timestamp: [ts("2024-06-01")],
          ...(splits === undefined ? {} : { events: { splits } }),
          indicators: { quote: [{ close: [120] }] },
        },
      ],
      error: null,
    },
  };
}

describe("splits de Yahoo", () => {
  it("interpreta events.splits: fecha local de la bolsa y ratio numerador/denominador, ordenados", () => {
    const body = yahooSplitsBody({
      "1718026200": { date: 1718026200, numerator: 10, denominator: 1, splitRatio: "10:1" },
      "1402320600": { date: 1402320600, numerator: 7, denominator: 1, splitRatio: "7:1" },
      "1600000000": { date: 1600000000, numerator: 1, denominator: 10, splitRatio: "1:10" },
    });
    expect(parseYahooSplits(body)).toEqual([
      { date: "2014-06-09", ratio: 7 },
      { date: "2020-09-13", ratio: 0.1 },
      { date: "2024-06-10", ratio: 10 },
    ]);
  });

  it("sin events, con splits vacío o con entradas rotas → []", () => {
    expect(parseYahooSplits(yahooSplitsBody(undefined))).toEqual([]);
    expect(parseYahooSplits(yahooSplitsBody({}))).toEqual([]);
    expect(
      parseYahooSplits(
        yahooSplitsBody({
          a: { date: 1718026200, numerator: 10, denominator: 0 },
          b: { date: null, numerator: 2, denominator: 1 },
          c: { date: 1718026200, numerator: 1, denominator: 1 },
          d: "x",
        }),
      ),
    ).toEqual([]);
    expect(() => parseYahooSplits({ chart: { result: null } })).toThrow();
  });

  it("dividendos: ordenados, en la moneda principal y sin entradas rotas", () => {
    const body = (currency: string, dividends?: Record<string, unknown>) => ({
      chart: { result: [{ meta: { currency, gmtoffset: 0 }, ...(dividends ? { events: { dividends } } : {}) }], error: null },
    });
    expect(
      parseYahooDividends(body("GBp", { b: { date: ts("2026-08-06"), amount: 25 }, a: { date: ts("2026-02-05"), amount: 20 }, c: { date: null, amount: 1 }, d: { date: 1, amount: 0 } })),
    ).toEqual({ currency: "GBP", events: [{ date: "2026-02-05", amount: 0.2 }, { date: "2026-08-06", amount: 0.25 }] });
    expect(parseYahooDividends(body("USD"))).toEqual({ currency: "USD", events: [] });
    expect(() => parseYahooDividends({ chart: { result: null } })).toThrow();
  });

  it("las series largas se piden por fechas, y cada semana lleva el día en que cerró", async () => {
    const asked: URLSearchParams[] = [];
    mockFetch((u) => {
      if (!u.pathname.includes("/chart/WEEK.DE")) return null;
      asked.push(u.searchParams);
      return { body: yahooChartBody({ symbol: "WEEK.DE", currency: "EUR", price: 12, points: [["2020-03-14", 10], ["2020-03-21", 11.123456789], ["2020-03-23", 12]] }) };
    });
    const ref = { provider: "yahoo" as const, providerId: "WEEK.DE" };
    // La vela del sábado 14 cierra el viernes 20: el jueves 19 su precio todavía no se conocía.
    expect((await getPriceSeries(ref, "MAX")).slice(0, 2)).toEqual([{ date: "2020-03-20", price: 10 }, { date: "2020-03-22", price: 11.123456789 }]);
    expect((await getPriceSeries(ref, "DAILY"))[1]).toEqual({ date: "2020-03-21", price: 11.12346 });
    expect(asked.map((q) => [q.get("range"), q.get("period1"), q.get("interval")])).toEqual([[null, "946684800", "1wk"], [null, "946684800", "1d"]]);
  });

  it("dividendos: una petición al día por valor; sin respuesta, null y no vacío", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-02T10:00:00Z"));
    const fn = mockFetch((u) =>
      u.pathname.includes("/chart/DIVI") && u.searchParams.get("events") === "div" && u.searchParams.get("period1") === "0" && !u.searchParams.has("range")
        ? { body: { chart: { result: [{ meta: { currency: "USD", gmtoffset: 0 }, events: { dividends: { a: { date: ts("2026-08-06"), amount: 0.25 } } } }], error: null } } }
        : null,
    );
    const refs = [{ provider: "yahoo" as const, providerId: "DIVI" }, { provider: "coingecko" as const, providerId: "bitcoin" }];
    const expected = { "yahoo:DIVI": { currency: "USD", events: [{ date: "2026-08-06", amount: 0.25 }] }, "coingecko:bitcoin": null };
    expect((await getMarketData({ dividends: refs })).dividends).toEqual(expected);
    expect((await getMarketData({ dividends: refs })).dividends).toEqual(expected);
    expect(fn).toHaveBeenCalledTimes(1);
    expect((await getMarketData({ dividends: [{ provider: "yahoo", providerId: "NODIVDATA" }] })).dividends).toEqual({ "yahoo:NODIVDATA": null });
    vi.useRealTimers();
  });

  it("getSplits: cripto sin red; Yahoo una vez al día (caché) y nunca lanza", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-02T10:00:00Z"));
    const fn = mockFetch((u) =>
      u.pathname.includes("/chart/SPLT") && u.searchParams.get("events") === "split"
        ? { body: yahooSplitsBody({ "1718026200": { date: 1718026200, numerator: 10, denominator: 1 } }) }
        : null,
    );
    expect(await getSplits({ provider: "coingecko", providerId: "bitcoin" })).toEqual([]);
    expect(fn).not.toHaveBeenCalled();

    const ref = { provider: "yahoo" as const, providerId: "SPLT" };
    expect(await getSplits(ref)).toEqual([{ date: "2024-06-10", ratio: 10 }]);
    expect(await getSplits(ref)).toEqual([{ date: "2024-06-10", ratio: 10 }]);
    expect(fn).toHaveBeenCalledTimes(1);

    // Pasado un día y con Yahoo caído: último dato guardado, sin lanzar.
    vi.setSystemTime(new Date("2026-12-03T11:00:00Z"));
    mockFetch(() => ({ status: 500, body: {} }));
    expect(await getSplits(ref)).toEqual([{ date: "2024-06-10", ratio: 10 }]);
    // Sin nada guardado: [] y no se reintenta en la hora siguiente.
    const down = mockFetch(() => ({ status: 500, body: {} }));
    expect(await getSplits({ provider: "yahoo", providerId: "NOSPLITDATA" })).toEqual([]);
    const callsAfterFirst = down.mock.calls.length;
    expect(await getSplits({ provider: "yahoo", providerId: "NOSPLITDATA" })).toEqual([]);
    expect(down.mock.calls.length).toBe(callsAfterFirst);
  });
});

// ───────────── Redis: caducidad nativa, lotes y memoria por proceso ─────────────

type KvFn = (...args: unknown[]) => Promise<unknown>;

/** Cuenta las órdenes que llegan al almacén (peticiones y órdenes facturables: MULTI/EXEC cuenta cada orden). */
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
    get requests() {
      return Object.values(counts).reduce((a, b) => a + b, 0);
    },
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

const DAY_MS = 24 * 60 * 60_000;

function marketRoutes(prices: Record<string, number>): Route[] {
  return [
    (u) => {
      if (!u.pathname.endsWith("/simple/price")) return null;
      const ids = (u.searchParams.get("ids") ?? "").split(",");
      return { body: Object.fromEntries(ids.filter((id) => prices[id]).map((id) => [id, { usd: prices[id], usd_24h_change: 1 }])) };
    },
    (u) => {
      const m = /\/v8\/finance\/chart\/([^/?]+)/.exec(u.pathname);
      if (!m) return null;
      const symbol = decodeURIComponent(m[1]);
      if (u.searchParams.get("events") === "split") return { body: yahooSplitsBody({}) };
      if (!prices[symbol]) return { status: 404, body: { chart: { result: null, error: { code: "Not Found" } } } };
      const points: [string, number][] = [["2026-11-30", prices[symbol]], ["2026-12-01", prices[symbol]]];
      return { body: yahooChartBody({ symbol, currency: "EUR", price: prices[symbol], points }) };
    },
    (u) => (u.hostname === "api.frankfurter.dev" ? { body: { rates: { EUR: 0.9 } } } : null),
  ];
}

describe("Redis: caducidad, lotes y memoria", () => {
  it("cada entrada se conserva bastante más que su frescura (para servirla caducada) y nunca para siempre", () => {
    expect(retentionSeconds(TTL.quote)).toBe(MIN_RETENTION_S);
    expect(MIN_RETENTION_S).toBe(7 * 24 * 3600);
    expect(retentionSeconds(TTL.splits)).toBe(10 * 24 * 3600);
    expect(retentionSeconds(TTL.forever)).toBe(FOREVER_RETENTION_S);
    expect(FOREVER_RETENTION_S).toBe(400 * 24 * 3600);
    for (const ttl of [TTL.quote, TTL.fxLatest, TTL.series, TTL.seriesLong, TTL.splits]) {
      expect(retentionSeconds(ttl) * 1000).toBeGreaterThan(ttl * 10 - 1);
    }
  });

  it("una cotización se sirve caducada hasta 7 días después; luego Redis la ha borrado sola", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const t0 = Date.parse("2026-12-02T10:00:00Z");
    vi.setSystemTime(t0);
    mockFetch(...marketRoutes({ "KEEP.DE": 42 }));
    const ref = { provider: "yahoo" as const, providerId: "KEEP.DE" };
    expect((await getQuotes([ref]))[refKey(ref)]).toMatchObject({ price: 42 });

    mockFetch(() => ({ status: 500, body: {} }));
    vi.setSystemTime(t0 + 6 * DAY_MS);
    expect((await getQuotes([ref]))[refKey(ref)]).toMatchObject({ price: 42, stale: true });
    vi.setSystemTime(t0 + 8 * DAY_MS);
    expect((await getQuotes([ref]))[refKey(ref)]).toBeNull();
  });

  it("un cierre definitivo dura 400 días en Redis, no para siempre", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const t0 = Date.parse("2026-12-02T10:00:00Z");
    vi.setSystemTime(t0);
    mockFetch((u) =>
      u.pathname.includes("/chart/OLDCLOSE.DE")
        ? { body: yahooChartBody({ symbol: "OLDCLOSE.DE", currency: "EUR", price: 9, points: [["2025-01-10", 7]] }) }
        : null,
    );
    const ref = { provider: "yahoo" as const, providerId: "OLDCLOSE.DE" };
    expect(await getHistoricalPrice(ref, "2025-01-10")).toMatchObject({ price: 7 });
    mockFetch(() => ({ status: 500, body: {} }));
    vi.setSystemTime(t0 + 399 * DAY_MS);
    expect(await getHistoricalPrice(ref, "2025-01-10")).toMatchObject({ price: 7 });
    vi.setSystemTime(t0 + 401 * DAY_MS);
    expect(await getHistoricalPrice(ref, "2025-01-10")).toBeNull();
  });

  it("getQuotes de N activos: 1 MGET y 1 MULTI/EXEC; los fallos no se guardan; en caliente 0 órdenes", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-02T10:00:00Z"));
    mockFetch(...marketRoutes({ "batch-a": 10, "batch-b": 20, "BAT1.DE": 1, "BAT2.DE": 2, "BAT3.DE": 3 }));
    const refs = [
      { provider: "coingecko" as const, providerId: "batch-a" },
      { provider: "coingecko" as const, providerId: "batch-b" },
      { provider: "yahoo" as const, providerId: "BAT1.DE" },
      { provider: "yahoo" as const, providerId: "BAT2.DE" },
      { provider: "yahoo" as const, providerId: "BAT3.DE" },
      { provider: "yahoo" as const, providerId: "BATFAIL.DE" },
    ];
    const kv = countKv();
    try {
      const q = await getQuotes(refs);
      expect(q["yahoo:BAT3.DE"]).toMatchObject({ price: 3 });
      expect(q["yahoo:BATFAIL.DE"]).toBeNull();
      // Frío: una lectura para las 6 claves y una escritura para las 5 que llegaron (la fallida no se guarda).
      expect(kv.counts).toEqual({ mget: 1, atomic: 1 });
      expect(kv.billed).toBe(1 + 5);
      expect(await readCache("yahoo:BATFAIL.DE:latest")).toBeNull();

      // Misma instancia, segundos después: la memoria del proceso evita releer Redis.
      kv.reset();
      vi.setSystemTime(new Date("2026-12-02T10:00:05Z"));
      await getQuotes(refs.slice(0, 5));
      expect(kv.requests).toBe(0);

      // Otra instancia (sin memoria) dentro del TTL: 1 lectura y nada más.
      kv.reset();
      clearCacheMemo();
      await getQuotes(refs.slice(0, 5));
      expect(kv.counts).toEqual({ mget: 1 });
    } finally {
      kv.restore();
    }
  });

  it("al refrescar una cotización guardada hace menos de 5 min no se reescribe Redis; pasado ese tiempo, sí", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const t0 = Date.parse("2026-12-02T11:00:00Z");
    vi.setSystemTime(t0);
    mockFetch(...marketRoutes({ "THR.DE": 5 }));
    const ref = { provider: "yahoo" as const, providerId: "THR.DE" };
    await getQuotes([ref]);
    const kv = countKv();
    try {
      vi.setSystemTime(t0 + 2 * 60_000);
      mockFetch(...marketRoutes({ "THR.DE": 6 }));
      expect((await getQuotes([ref]))[refKey(ref)]).toMatchObject({ price: 6 });
      expect(kv.counts).toEqual({ mget: 1 });
      // La misma instancia ya tiene el precio nuevo en memoria.
      kv.reset();
      expect((await getQuotes([ref]))[refKey(ref)]).toMatchObject({ price: 6 });
      expect(kv.requests).toBe(0);

      kv.reset();
      clearCacheMemo();
      vi.setSystemTime(t0 + 6 * 60_000);
      mockFetch(...marketRoutes({ "THR.DE": 7 }));
      expect((await getQuotes([ref]))[refKey(ref)]).toMatchObject({ price: 7 });
      expect(kv.counts).toEqual({ mget: 1, set: 1 });
      expect((await readCache("yahoo:THR.DE:latest"))?.price).toBe(7);
    } finally {
      kv.restore();
    }
  });

  it("getMarketData: cotizaciones, cambios, splits y series en 1 MGET + 1 MULTI/EXEC", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-02T12:00:00Z"));
    mockFetch(...marketRoutes({ "md-coin": 100, "MD1.DE": 10, "MD2.DE": 20 }));
    const y1 = { provider: "yahoo" as const, providerId: "MD1.DE" };
    const y2 = { provider: "yahoo" as const, providerId: "MD2.DE" };
    const c1 = { provider: "coingecko" as const, providerId: "md-coin" };
    const kv = countKv();
    try {
      const md = await getMarketData({
        quotes: [y1, y2, c1],
        fx: [{ from: "USD", to: "EUR" }, { from: "EUR", to: "EUR" }, { from: "usd", to: "eur" }],
        splits: [y1, y2, c1],
        series: [{ ref: y1, range: "1M" }],
      });
      expect(md.quotes[refKey(c1)]).toMatchObject({ price: 100, currency: "USD" });
      expect(md.fx[fxKey("USD", "EUR")]).toBe(0.9);
      expect(md.fx[fxKey("EUR", "EUR")]).toBe(1);
      expect(md.splits[refKey(y1)]).toEqual([]);
      expect(md.splits[refKey(c1)]).toEqual([]);
      expect(md.series[seriesKey(y1, "1M")]?.points).toHaveLength(2);
      // 3 cotizaciones + 1 cambio + 2 splits + 1 serie = 7 claves, leídas y guardadas de una vez.
      expect(kv.counts).toEqual({ mget: 1, atomic: 1 });
      expect(kv.billed).toBe(1 + 7);
    } finally {
      kv.restore();
    }
  });

  it("si Redis no responde, los precios siguen llegando del proveedor (la caché es solo una optimización)", async () => {
    mockFetch(...marketRoutes({ "DOWN.DE": 3 }));
    const holder = (globalThis as unknown as { __caudalKV: { kv: Record<string, unknown> } }).__caudalKV;
    const { mget, atomic, set } = holder.kv;
    const boom = async () => {
      throw new Error("Upstash caído");
    };
    holder.kv.mget = boom;
    holder.kv.atomic = boom;
    holder.kv.set = boom;
    try {
      const q = await getQuotes([{ provider: "yahoo", providerId: "DOWN.DE" }]);
      expect(q["yahoo:DOWN.DE"]).toMatchObject({ price: 3 });
    } finally {
      Object.assign(holder.kv, { mget, atomic, set });
    }
  });

  it("las series se guardan recortadas (como mucho MAX_SERIES_POINTS, con el primer y el último punto)", async () => {
    const many = Array.from({ length: 3000 }, (_, i) => ({ date: new Date(Date.UTC(2000, 0, 1) + i * DAY_MS).toISOString().slice(0, 10), price: i + 1 }));
    const capped = capPoints(many);
    expect(capped).toHaveLength(MAX_SERIES_POINTS);
    expect(capped[0]).toEqual(many[0]);
    expect(capped.at(-1)).toEqual(many.at(-1));
    expect(capPoints(many.slice(0, 10))).toHaveLength(10);

    mockFetch((u) =>
      u.pathname.includes("/chart/LONG.DE")
        ? { body: yahooChartBody({ symbol: "LONG.DE", currency: "EUR", price: 1, points: many.map((p) => [p.date, p.price] as [string, number]) }) }
        : null,
    );
    expect(await getPriceSeries({ provider: "yahoo", providerId: "LONG.DE" }, "MAX")).toHaveLength(MAX_SERIES_POINTS);
    const stored = await readCache("series:yahoo:LONG.DE:MAX");
    expect((stored?.meta?.points as unknown[]).length).toBe(MAX_SERIES_POINTS);
    const daily = { ref: { provider: "yahoo" as const, providerId: "LONG.DE" }, range: "DAILY" as const };
    // La que se pide para una sola vez se usa entera, pero no ocupa la caché de todos.
    expect((await getMarketData({ series: [{ ...daily, oneOff: true }] })).series[seriesKey(daily.ref, "DAILY")]?.points).toHaveLength(3000);
    expect(await readCache("series:yahoo:LONG.DE:DAILY")).toBeNull();
    expect(await getPriceSeries(daily.ref, "DAILY")).toHaveLength(3000);
  });
});
