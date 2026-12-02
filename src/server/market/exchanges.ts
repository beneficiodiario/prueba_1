import "server-only";
import { fetchJson, isRecord, num, ProviderError } from "./http";
import type { HistoricalPrice, PricePoint, Quote } from "./types";
import { addDaysISO, lastOnOrBefore, utcDateFromSeconds } from "./util";

/**
 * Respaldos para cripto con datos públicos de exchanges (sin clave):
 * Coinbase Exchange (pares en USD) y Binance (pares en USDT ≈ USD).
 */

export function parseCoinbaseStats(json: unknown): Quote {
  if (!isRecord(json)) throw new ProviderError("coinbase", null, "Respuesta de Coinbase inesperada");
  const last = num(json.last);
  const open = num(json.open);
  if (last === null || last <= 0) throw new ProviderError("coinbase", 404, "Sin precio en Coinbase");
  return { price: last, currency: "USD", change24h: open ? last / open - 1 : null, asOf: Date.now() };
}

export async function coinbaseQuote(symbol: string): Promise<Quote> {
  return parseCoinbaseStats(
    await fetchJson(`https://api.exchange.coinbase.com/products/${encodeURIComponent(symbol)}-USD/stats`, {
      provider: "coinbase",
    }),
  );
}

/** Velas diarias de Coinbase: [time, low, high, open, close, volume]. */
export function parseCoinbaseCandles(json: unknown): PricePoint[] {
  if (!Array.isArray(json)) throw new ProviderError("coinbase", null, "Velas de Coinbase inesperadas");
  const points: PricePoint[] = [];
  for (const c of json) {
    if (!Array.isArray(c)) continue;
    const t = num(c[0]);
    const close = num(c[4]);
    if (t === null || close === null || close <= 0) continue;
    points.push({ date: utcDateFromSeconds(t), price: close });
  }
  return points.sort((a, b) => (a.date < b.date ? -1 : 1));
}

export async function coinbaseHistorical(symbol: string, date: string): Promise<HistoricalPrice | null> {
  const start = `${addDaysISO(date, -7)}T00:00:00Z`;
  const end = `${addDaysISO(date, 1)}T00:00:00Z`;
  const json = await fetchJson(
    `https://api.exchange.coinbase.com/products/${encodeURIComponent(symbol)}-USD/candles?granularity=86400&start=${start}&end=${end}`,
    { provider: "coinbase" },
  );
  const p = lastOnOrBefore(parseCoinbaseCandles(json), date);
  return p ? { price: p.price, currency: "USD", date: p.date } : null;
}

/** Klines diarias de Binance: [openTime, open, high, low, close, …]. */
export function parseBinanceKlines(json: unknown): PricePoint[] {
  if (!Array.isArray(json)) throw new ProviderError("binance", null, "Klines de Binance inesperadas");
  const points: PricePoint[] = [];
  for (const k of json) {
    if (!Array.isArray(k)) continue;
    const t = num(k[0]);
    const close = num(k[4]);
    if (t === null || close === null || close <= 0) continue;
    points.push({ date: utcDateFromSeconds(t / 1000), price: close });
  }
  return points.sort((a, b) => (a.date < b.date ? -1 : 1));
}

export async function binanceHistorical(symbol: string, date: string): Promise<HistoricalPrice | null> {
  const start = Date.parse(`${addDaysISO(date, -7)}T00:00:00Z`);
  const end = Date.parse(`${addDaysISO(date, 1)}T00:00:00Z`);
  const json = await fetchJson(
    `https://api.binance.com/api/v3/klines?symbol=${encodeURIComponent(symbol)}USDT&interval=1d&startTime=${start}&endTime=${end}&limit=10`,
    { provider: "binance" },
  );
  const p = lastOnOrBefore(parseBinanceKlines(json), date);
  return p ? { price: p.price, currency: "USD", date: p.date } : null;
}

export async function binanceQuote(symbol: string): Promise<Quote> {
  const json = await fetchJson(`https://api.binance.com/api/v3/ticker/24hr?symbol=${encodeURIComponent(symbol)}USDT`, {
    provider: "binance",
  });
  if (!isRecord(json)) throw new ProviderError("binance", null, "Respuesta de Binance inesperada");
  const price = num(json.lastPrice);
  const pct = num(json.priceChangePercent);
  if (price === null || price <= 0) throw new ProviderError("binance", 404, "Sin precio en Binance");
  return { price, currency: "USD", change24h: pct !== null ? pct / 100 : null, asOf: Date.now() };
}
