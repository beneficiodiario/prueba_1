import "server-only";
import { readCache, TTL, writeCache } from "./cache";
import { COINGECKO_HISTORY_DAYS, coingeckoHistorical, coingeckoQuotes, coingeckoSeries, coingeckoSymbol } from "./coingecko";
import { binanceHistorical, binanceQuote, coinbaseHistorical, coinbaseQuote } from "./exchanges";
import type { HistoricalPrice, PricePoint, Quote, SeriesRange } from "./types";
import { diffDaysISO } from "./util";
import { yahooHistorical, yahooQuote, yahooSeries } from "./yahoo";

/**
 * Cripto: CoinGecko como fuente principal y cadena de respaldos
 * (Yahoo `SYM-USD` → Coinbase → Binance) cuando CoinGecko no responde, limita
 * peticiones o la fecha queda fuera de su ventana pública de 365 días.
 */

const symbolMemo = new Map<string, string>();
const yahooVerdict = new Map<string, boolean>();

/** Recuerda el símbolo de un id de CoinGecko visto en una búsqueda (sin coste). */
export function rememberCoinSymbol(id: string, symbol: string): void {
  if (symbolMemo.size > 5000) symbolMemo.clear();
  symbolMemo.set(id, symbol.toUpperCase());
}

const symbolKey = (id: string) => `meta:coingecko:${id}`;

/** Guarda el símbolo de forma duradera (400 días): lo usan los respaldos si CoinGecko cae. */
export async function saveCoinSymbol(id: string, symbol: string): Promise<void> {
  rememberCoinSymbol(id, symbol);
  await writeCache(symbolKey(id), { price: 0, currency: "", meta: { symbol: symbol.toUpperCase() } }, TTL.forever);
}

export async function getCoinSymbol(id: string): Promise<string | null> {
  const memo = symbolMemo.get(id);
  if (memo) return memo;
  const hit = await readCache(symbolKey(id));
  const cachedSymbol = hit?.meta && typeof hit.meta.symbol === "string" ? hit.meta.symbol : null;
  if (cachedSymbol) {
    symbolMemo.set(id, cachedSymbol);
    return cachedSymbol;
  }
  // Las altas de activos guardan el símbolo (ver `saveCoinSymbol`); si no está, se pregunta a CoinGecko.
  let symbol: string | null = null;
  try {
    symbol = (await coingeckoSymbol(id))?.symbol ?? null;
  } catch {
    symbol = null;
  }
  if (symbol) await saveCoinSymbol(id, symbol);
  return symbol;
}

/**
 * Comprueba que `SYM-USD` en Yahoo es el mismo activo comparando su precio actual
 * con la última cotización conocida de CoinGecko (evita colisiones de símbolos).
 */
async function yahooSymbolMatches(id: string, symbol: string): Promise<boolean> {
  const memo = yahooVerdict.get(id);
  if (memo !== undefined) return memo;
  const ref = await readCache(`coingecko:${id}:latest`);
  if (!ref || ref.price <= 0) return true;
  let ok = true;
  try {
    const q = await yahooQuote(`${symbol}-USD`);
    const ratio = q.price / ref.price;
    ok = ratio > 0.75 && ratio < 1.33;
  } catch {
    return true;
  }
  yahooVerdict.set(id, ok);
  return ok;
}

async function firstOf<T>(attempts: Array<() => Promise<T | null>>): Promise<T | null> {
  let lastError: unknown = null;
  let sawEmpty = false;
  for (const attempt of attempts) {
    try {
      const v = await attempt();
      if (v !== null) return v;
      sawEmpty = true;
    } catch (error) {
      lastError = error;
    }
  }
  if (sawEmpty) return null;
  throw lastError instanceof Error ? lastError : new Error("Sin proveedores disponibles");
}

/** Mismo activo si los dos precios se parecen (el margen cubre lo que se mueve una moneda en unos días). */
const agrees = (a: number, b: number) => a / b > 0.75 && a / b < 1.33;

/**
 * Respaldo de una cotización. Los exchanges y Yahoo se consultan por símbolo y un símbolo no identifica
 * a una moneda (en Yahoo, UBTC es United Bitcoin a 1 $ y no Unit Bitcoin a 45.000 $), así que el precio
 * solo vale si encaja con el último conocido de CoinGecko o, sin él, si dos fuentes coinciden.
 */
async function fallbackQuote(id: string, symbol: string): Promise<Quote | null> {
  const known = await readCache(`coingecko:${id}:latest`);
  const seen: number[] = known && known.price > 0 ? [known.price] : [];
  const hasReference = seen.length > 0;
  for (const source of [() => yahooQuote(`${symbol}-USD`), () => coinbaseQuote(symbol), () => binanceQuote(symbol)]) {
    const quote = await source().catch(() => null);
    if (!quote) continue;
    if (seen.some((price) => agrees(quote.price, price))) return quote;
    if (!hasReference) seen.push(quote.price);
  }
  return null;
}

/** Cotizaciones de varios coins: un lote a CoinGecko y respaldo individual para los que falten. */
export async function cryptoQuotes(ids: string[]): Promise<Record<string, Quote>> {
  let out: Record<string, Quote> = {};
  try {
    out = await coingeckoQuotes(ids);
  } catch {
    out = {};
  }
  const missing = ids.filter((id) => !out[id]);
  await Promise.all(
    missing.map(async (id) => {
      const symbol = await getCoinSymbol(id);
      if (!symbol) return;
      // Sin dato: el llamador servirá la caché caducada si la hay.
      const q = await fallbackQuote(id, symbol);
      if (q) out[id] = q;
    }),
  );
  return out;
}

export async function cryptoHistorical(id: string, date: string, today: string): Promise<HistoricalPrice | null> {
  const withinCoinGecko = diffDaysISO(date, today) <= COINGECKO_HISTORY_DAYS;
  const fallbacks: Array<() => Promise<HistoricalPrice | null>> = [
    async () => {
      const symbol = await getCoinSymbol(id);
      if (!symbol || !(await yahooSymbolMatches(id, symbol))) return null;
      return yahooHistorical(`${symbol}-USD`, date);
    },
    async () => {
      const symbol = await getCoinSymbol(id);
      return symbol ? coinbaseHistorical(symbol, date) : null;
    },
    async () => {
      const symbol = await getCoinSymbol(id);
      return symbol ? binanceHistorical(symbol, date) : null;
    },
  ];
  return firstOf(withinCoinGecko ? [() => coingeckoHistorical(id, date), ...fallbacks] : fallbacks);
}

const RANGE_DAYS: Record<SeriesRange, number> = { "1M": 30, "3M": 90, "6M": 180, "1Y": 365, "5Y": 1826, MAX: 100_000, DAILY: 100_000 };

export async function cryptoSeries(id: string, range: SeriesRange): Promise<PricePoint[] | null> {
  const viaCoinGecko = async () => {
    const pts = await coingeckoSeries(id, RANGE_DAYS[range]);
    return pts.length > 0 ? pts : null;
  };
  const viaYahoo = async () => {
    const symbol = await getCoinSymbol(id);
    if (!symbol || !(await yahooSymbolMatches(id, symbol))) return null;
    const s = await yahooSeries(`${symbol}-USD`, range);
    return s.points.length > 0 ? s.points : null;
  };
  // El plan público de CoinGecko no pasa de 365 días: para 5 años o más, Yahoo primero.
  return firstOf(RANGE_DAYS[range] <= 365 ? [viaCoinGecko, viaYahoo] : [viaYahoo, viaCoinGecko]);
}
