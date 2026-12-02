import "server-only";
import { fetchJson, isRecord, num, ProviderError, str } from "./http";
import type { AssetSearchKind, AssetSearchResult, HistoricalPrice, PricePoint, Quote, SeriesRange, SplitEvent } from "./types";
import { addDaysISO, lastOnOrBefore, utcDateFromSeconds } from "./util";

/**
 * Yahoo Finance (endpoints públicos sin clave): búsqueda y `/v8/finance/chart`
 * para cotización, histórico y series. Sirve acciones, ETF, fondos, materias
 * primas, divisas (`EURUSD=X`) y, como respaldo, cripto (`BTC-USD`).
 */

const HOSTS = ["https://query1.finance.yahoo.com", "https://query2.finance.yahoo.com"];

/** Monedas que Yahoo da en subunidades (peniques, centavos…). */
const SUBUNIT_CURRENCIES: Record<string, { currency: string; divisor: number }> = {
  GBp: { currency: "GBP", divisor: 100 },
  GBX: { currency: "GBP", divisor: 100 },
  ZAc: { currency: "ZAR", divisor: 100 },
  ZAC: { currency: "ZAR", divisor: 100 },
  ILA: { currency: "ILS", divisor: 100 },
  USX: { currency: "USD", divisor: 100 },
};

/** "GBp" → { GBP, 0.01 } · "usd" → { USD, 1 }. */
export function normalizeCurrency(raw: string | null | undefined): { currency: string; divisor: number } {
  if (!raw) return { currency: "USD", divisor: 1 };
  const sub = SUBUNIT_CURRENCIES[raw];
  if (sub) return sub;
  return { currency: raw.toUpperCase(), divisor: 1 };
}

export interface ParsedChart {
  symbol: string;
  name: string | null;
  currency: string;
  price: number | null;
  change24h: number | null;
  asOf: number;
  points: PricePoint[];
}

/** Interpreta la respuesta de `/v8/finance/chart/<symbol>` (precios ya en moneda normalizada). */
export function parseYahooChart(json: unknown): ParsedChart {
  if (!isRecord(json) || !isRecord(json.chart)) throw new ProviderError("yahoo", null, "Respuesta de Yahoo inesperada");
  const results = json.chart.result;
  if (!Array.isArray(results) || !isRecord(results[0])) throw new ProviderError("yahoo", 404, "Símbolo sin datos en Yahoo");
  const r = results[0];
  const meta = isRecord(r.meta) ? r.meta : {};
  const { currency, divisor } = normalizeCurrency(str(meta.currency));
  const gmtoffset = num(meta.gmtoffset) ?? 0;

  const timestamps = Array.isArray(r.timestamp) ? r.timestamp : [];
  const indicators = isRecord(r.indicators) ? r.indicators : {};
  const quote0 = Array.isArray(indicators.quote) && isRecord(indicators.quote[0]) ? indicators.quote[0] : {};
  const closes = Array.isArray(quote0.close) ? quote0.close : [];

  const byDate = new Map<string, number>();
  for (let i = 0; i < timestamps.length; i++) {
    const ts = num(timestamps[i]);
    const close = num(closes[i]);
    if (ts === null || close === null || close <= 0) continue;
    byDate.set(utcDateFromSeconds(ts + gmtoffset), close / divisor);
  }
  const points = [...byDate.entries()]
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
    .map(([date, price]) => ({ date, price }));

  const rawPrice = num(meta.regularMarketPrice);
  const price = rawPrice !== null && rawPrice > 0 ? rawPrice / divisor : (points.at(-1)?.price ?? null);

  let change24h: number | null = null;
  const pct = num(meta.regularMarketChangePercent);
  if (pct !== null) {
    change24h = pct / 100;
  } else {
    const prevRaw = num(meta.previousClose);
    const prev = prevRaw !== null ? prevRaw / divisor : (points.at(-2)?.price ?? null);
    if (price !== null && prev) change24h = price / prev - 1;
  }

  const t = num(meta.regularMarketTime);
  return {
    symbol: str(meta.symbol) ?? "",
    name: str(meta.longName) ?? str(meta.shortName),
    currency,
    price,
    change24h,
    asOf: t !== null ? t * 1000 : Date.now(),
    points,
  };
}

async function chart(symbol: string, query: string): Promise<ParsedChart> {
  let lastError: unknown = null;
  for (const host of HOSTS) {
    try {
      const json = await fetchJson(`${host}/v8/finance/chart/${encodeURIComponent(symbol)}?${query}`, {
        provider: "yahoo",
      });
      return parseYahooChart(json);
    } catch (error) {
      lastError = error;
      // 404 = el símbolo no existe: no tiene sentido probar el otro host.
      if (error instanceof ProviderError && error.status === 404) break;
    }
  }
  throw lastError instanceof Error ? lastError : new ProviderError("yahoo", null, "Yahoo no responde");
}

export async function yahooQuote(symbol: string): Promise<Quote> {
  const c = await chart(symbol, "range=5d&interval=1d");
  if (c.price === null) throw new ProviderError("yahoo", 404, "Sin precio en Yahoo");
  return { price: c.price, currency: c.currency, change24h: c.change24h, asOf: c.asOf };
}

/** Cierre del día pedido o, si el mercado estuvo cerrado, el último anterior (ventana de 10 días). */
export async function yahooHistorical(symbol: string, date: string): Promise<HistoricalPrice | null> {
  const p1 = Math.floor(Date.parse(`${addDaysISO(date, -10)}T00:00:00Z`) / 1000);
  const p2 = Math.floor(Date.parse(`${addDaysISO(date, 2)}T00:00:00Z`) / 1000);
  const c = await chart(symbol, `period1=${p1}&period2=${p2}&interval=1d`);
  const point = lastOnOrBefore(c.points, date);
  return point ? { price: point.price, currency: c.currency, date: point.date } : null;
}

const RANGE_PARAMS: Record<SeriesRange, string> = {
  "1M": "range=1mo&interval=1d",
  "3M": "range=3mo&interval=1d",
  "6M": "range=6mo&interval=1d",
  "1Y": "range=1y&interval=1d",
  "5Y": "range=5y&interval=1d",
  MAX: "range=max&interval=1wk",
};

export async function yahooSeries(symbol: string, range: SeriesRange): Promise<{ currency: string; points: PricePoint[] }> {
  const c = await chart(symbol, RANGE_PARAMS[range]);
  return { currency: c.currency, points: c.points };
}

/**
 * Splits de `/v8/finance/chart/<symbol>?events=split`:
 *   events.splits = { "<ts>": { date: <ts>, numerator: 10, denominator: 1, splitRatio: "10:1" } }
 * `date` es la apertura del día efectivo; se pasa a fecha local de la bolsa (gmtoffset).
 * ratio = numerator / denominator (10:1 → 10; contrasplit 1:10 → 0,1). Ordenados ascendente.
 */
export function parseYahooSplits(json: unknown): SplitEvent[] {
  if (!isRecord(json) || !isRecord(json.chart)) throw new ProviderError("yahoo", null, "Respuesta de Yahoo inesperada");
  const results = json.chart.result;
  if (!Array.isArray(results) || !isRecord(results[0])) throw new ProviderError("yahoo", 404, "Símbolo sin datos en Yahoo");
  const r = results[0];
  const meta = isRecord(r.meta) ? r.meta : {};
  const gmtoffset = num(meta.gmtoffset) ?? 0;
  const events = isRecord(r.events) ? r.events : null;
  const splits = events && isRecord(events.splits) ? events.splits : null;
  if (!splits) return [];
  const out: SplitEvent[] = [];
  for (const s of Object.values(splits)) {
    if (!isRecord(s)) continue;
    const ts = num(s.date);
    const n = num(s.numerator);
    const d = num(s.denominator);
    if (ts === null || n === null || d === null || !(n > 0) || !(d > 0) || n === d) continue;
    out.push({ date: utcDateFromSeconds(ts + gmtoffset), ratio: n / d });
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

/** Todos los splits del símbolo (una petición ligera: rango máximo con velas mensuales). */
export async function yahooSplits(symbol: string): Promise<SplitEvent[]> {
  let lastError: unknown = null;
  for (const host of HOSTS) {
    try {
      const json = await fetchJson(`${host}/v8/finance/chart/${encodeURIComponent(symbol)}?range=max&interval=1mo&events=split`, {
        provider: "yahoo",
      });
      return parseYahooSplits(json);
    } catch (error) {
      lastError = error;
      if (error instanceof ProviderError && error.status === 404) break;
    }
  }
  throw lastError instanceof Error ? lastError : new ProviderError("yahoo", null, "Yahoo no responde");
}

const QUOTE_TYPE_KIND: Record<string, AssetSearchKind> = {
  EQUITY: "stock",
  ETF: "etf",
  MUTUALFUND: "fund",
  FUTURE: "commodity",
  CRYPTOCURRENCY: "crypto",
};

/** Interpreta `/v1/finance/search`. */
export function parseYahooSearch(json: unknown): AssetSearchResult[] {
  if (!isRecord(json) || !Array.isArray(json.quotes)) return [];
  const out: AssetSearchResult[] = [];
  for (const q of json.quotes) {
    if (!isRecord(q)) continue;
    const symbol = str(q.symbol);
    const type = str(q.quoteType);
    const kind = type ? QUOTE_TYPE_KIND[type] : undefined;
    if (!symbol || !kind) continue;
    const name = str(q.longname) ?? str(q.shortname) ?? symbol;
    out.push({
      provider: "yahoo",
      providerId: symbol,
      kind,
      symbol,
      name,
      currency: kind === "crypto" && /-([A-Z]{3})$/.test(symbol) ? symbol.slice(-3) : null,
      exchange: str(q.exchDisp) ?? str(q.exchange),
      logoUrl: null,
    });
  }
  return out;
}

export async function yahooSearch(query: string): Promise<AssetSearchResult[]> {
  const url = `${HOSTS[0]}/v1/finance/search?q=${encodeURIComponent(query)}&quotesCount=12&newsCount=0&listsCount=0&enableFuzzyQuery=false`;
  return parseYahooSearch(await fetchJson(url, { provider: "yahoo" }));
}
