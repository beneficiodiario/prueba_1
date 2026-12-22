import "server-only";
import { fetchJson, isRecord, num, ProviderError, str } from "./http";
import type { AssetSearchKind, AssetSearchResult, DividendEvent, DividendHistory, HistoricalPrice, PricePoint, Quote, SeriesRange, SplitEvent } from "./types";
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

const RANGE_PARAMS: Record<Exclude<SeriesRange, "MAX" | "DAILY">, string> = {
  "1M": "range=1mo&interval=1d",
  "3M": "range=3mo&interval=1d",
  "6M": "range=6mo&interval=1d",
  "1Y": "range=1y&interval=1d",
  "5Y": "range=5y&interval=1d",
};

/**
 * Todo el historial entre dos fechas. Con `range=max` Yahoo no respeta el intervalo: contesta velas
 * mensuales o trimestrales y, si la vela es de tres meses, solo da un dividendo de cada tres.
 */
const sinceParams = (from: string, interval: "1d" | "1wk" | "1mo") =>
  `period1=${Date.parse(`${from}T00:00:00Z`) / 1000}&period2=${Math.floor(Date.now() / 1000)}&interval=${interval}`;

/** Desde cuándo se piden las series largas: ~1.400 semanas, que caben sin aclararlas. */
const SERIES_START = "2000-01-01";

/**
 * Yahoo fecha cada vela en su primer día, pero el precio es el del último. Se pasa al día anterior a la
 * vela siguiente: así nadie ve un precio antes de que existiera.
 */
function datedAtClose({ points, asOf }: ParsedChart): PricePoint[] {
  const lastDay = new Date(asOf).toISOString().slice(0, 10);
  return points.map((p, i) => {
    const date = i + 1 < points.length ? addDaysISO(points[i + 1].date, -1) : lastDay;
    return date > p.date ? { ...p, date } : p;
  });
}

export async function yahooSeries(symbol: string, range: SeriesRange): Promise<{ currency: string; points: PricePoint[] }> {
  if (range === "MAX") {
    const c = await chart(symbol, sinceParams(SERIES_START, "1wk"));
    return { currency: c.currency, points: datedAtClose(c) };
  }
  if (range === "DAILY") {
    const c = await chart(symbol, sinceParams(SERIES_START, "1d"));
    // Siete cifras bastan y dejan la serie en la mitad de lo que ocuparía.
    return { currency: c.currency, points: c.points.map((p) => ({ ...p, price: Number(p.price.toPrecision(7)) })) };
  }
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

/** Todos los eventos de un tipo (una petición ligera: todo el historial con velas mensuales). */
async function fetchEvents(symbol: string, events: "split" | "div"): Promise<unknown> {
  let lastError: unknown = null;
  for (const host of HOSTS) {
    try {
      return await fetchJson(`${host}/v8/finance/chart/${encodeURIComponent(symbol)}?${sinceParams("1970-01-01", "1mo")}&events=${events}`, {
        provider: "yahoo",
      });
    } catch (error) {
      lastError = error;
      if (error instanceof ProviderError && error.status === 404) break;
    }
  }
  throw lastError instanceof Error ? lastError : new ProviderError("yahoo", null, "Yahoo no responde");
}

export const yahooSplits = async (symbol: string): Promise<SplitEvent[]> => parseYahooSplits(await fetchEvents(symbol, "split"));

/** Interpreta los dividendos de `/v8/finance/chart/<symbol>?events=div`. */
export function parseYahooDividends(json: unknown): DividendHistory {
  if (!isRecord(json) || !isRecord(json.chart)) throw new ProviderError("yahoo", null, "Respuesta de Yahoo inesperada");
  const results = json.chart.result;
  if (!Array.isArray(results) || !isRecord(results[0])) throw new ProviderError("yahoo", 404, "Símbolo sin datos en Yahoo");
  const r = results[0];
  const meta = isRecord(r.meta) ? r.meta : {};
  const gmtoffset = num(meta.gmtoffset) ?? 0;
  const { currency, divisor } = normalizeCurrency(str(meta.currency));
  const raw = isRecord(r.events) && isRecord(r.events.dividends) ? Object.values(r.events.dividends) : [];
  const events: DividendEvent[] = [];
  for (const d of raw) {
    if (!isRecord(d)) continue;
    const ts = num(d.date);
    const amount = num(d.amount);
    if (ts !== null && amount !== null && amount > 0) events.push({ date: utcDateFromSeconds(ts + gmtoffset), amount: amount / divisor });
  }
  return { currency, events: events.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)) };
}

/** Todos los dividendos del símbolo, con la fecha exacta de cada uno (las velas mensuales solo aligeran la respuesta). */
export const yahooDividends = async (symbol: string): Promise<DividendHistory> => parseYahooDividends(await fetchEvents(symbol, "div"));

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
