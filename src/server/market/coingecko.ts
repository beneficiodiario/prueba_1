import "server-only";
import { fetchJson, isRecord, num, ProviderError, str } from "./http";
import { safeLogoUrl, type AssetSearchResult, type HistoricalPrice, type PricePoint, type Quote } from "./types";
import { toDMY, utcDateFromSeconds } from "./util";

/**
 * CoinGecko (API pública; si existe COINGECKO_API_KEY se envía como clave demo).
 * Limitaciones verificadas del plan público: histórico de 365 días como máximo
 * y límite de peticiones por minuto bajo → siempre detrás de la caché.
 */

const BASE = "https://api.coingecko.com/api/v3";
/** El plan público solo permite consultar los últimos 365 días. */
export const COINGECKO_HISTORY_DAYS = 364;

function headers(): Record<string, string> {
  const key = process.env.COINGECKO_API_KEY?.trim();
  return key ? { "x-cg-demo-api-key": key } : {};
}

function get(path: string): Promise<unknown> {
  return fetchJson(`${BASE}${path}`, { provider: "coingecko", headers: headers() });
}

export function parseCoinGeckoSearch(json: unknown): AssetSearchResult[] {
  if (!isRecord(json) || !Array.isArray(json.coins)) return [];
  const out: AssetSearchResult[] = [];
  for (const c of json.coins) {
    if (!isRecord(c)) continue;
    const id = str(c.id);
    const name = str(c.name);
    const symbol = str(c.symbol);
    if (!id || !name || !symbol) continue;
    out.push({
      provider: "coingecko",
      providerId: id,
      kind: "crypto",
      symbol: symbol.toUpperCase(),
      name,
      currency: "USD",
      exchange: null,
      logoUrl: safeLogoUrl(str(c.large)) ?? safeLogoUrl(str(c.thumb)),
    });
  }
  return out;
}

export async function coingeckoSearch(query: string): Promise<AssetSearchResult[]> {
  return parseCoinGeckoSearch(await get(`/search?query=${encodeURIComponent(query)}`));
}

/** `/simple/price` → mapa id → Quote (USD). Los ids sin dato no aparecen. */
export function parseCoinGeckoSimplePrice(json: unknown): Record<string, Quote> {
  const out: Record<string, Quote> = {};
  if (!isRecord(json)) return out;
  for (const [id, v] of Object.entries(json)) {
    if (!isRecord(v)) continue;
    const price = num(v.usd);
    if (price === null || price <= 0) continue;
    const change = num(v.usd_24h_change);
    const updated = num(v.last_updated_at);
    out[id] = {
      price,
      currency: "USD",
      change24h: change !== null ? change / 100 : null,
      asOf: updated !== null ? updated * 1000 : Date.now(),
    };
  }
  return out;
}

/** Cotizaciones en una sola petición por lotes de hasta 100 ids. */
export async function coingeckoQuotes(ids: string[]): Promise<Record<string, Quote>> {
  const out: Record<string, Quote> = {};
  for (let i = 0; i < ids.length; i += 100) {
    const chunk = ids.slice(i, i + 100);
    const json = await get(
      `/simple/price?ids=${chunk.map(encodeURIComponent).join(",")}&vs_currencies=usd&include_24hr_change=true&include_last_updated_at=true`,
    );
    Object.assign(out, parseCoinGeckoSimplePrice(json));
  }
  return out;
}

export function parseCoinGeckoHistory(json: unknown, date: string): HistoricalPrice | null {
  if (!isRecord(json)) return null;
  if (isRecord(json.error) || isRecord(json.status)) {
    throw new ProviderError("coingecko", 401, "Fecha fuera del rango del plan público");
  }
  const md = isRecord(json.market_data) ? json.market_data : null;
  const cp = md && isRecord(md.current_price) ? md.current_price : null;
  const price = cp ? num(cp.usd) : null;
  return price !== null && price > 0 ? { price, currency: "USD", date } : null;
}

export async function coingeckoHistorical(id: string, date: string): Promise<HistoricalPrice | null> {
  const json = await get(`/coins/${encodeURIComponent(id)}/history?date=${toDMY(date)}&localization=false`);
  return parseCoinGeckoHistory(json, date);
}

/** `/market_chart` → puntos diarios (el último del día gana). */
export function parseCoinGeckoMarketChart(json: unknown): PricePoint[] {
  if (!isRecord(json) || !Array.isArray(json.prices)) {
    throw new ProviderError("coingecko", null, "Serie de CoinGecko inesperada");
  }
  const byDate = new Map<string, number>();
  for (const p of json.prices) {
    if (!Array.isArray(p)) continue;
    const ms = num(p[0]);
    const price = num(p[1]);
    if (ms === null || price === null || price <= 0) continue;
    byDate.set(utcDateFromSeconds(ms / 1000), price);
  }
  return [...byDate.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([date, price]) => ({ date, price }));
}

export async function coingeckoSeries(id: string, days: number): Promise<PricePoint[]> {
  const d = Math.min(days, 365);
  return parseCoinGeckoMarketChart(
    await get(`/coins/${encodeURIComponent(id)}/market_chart?vs_currency=usd&days=${d}&interval=daily`),
  );
}

/** Símbolo del coin ("bitcoin" → "BTC") para usar los respaldos de exchanges. */
export async function coingeckoSymbol(id: string): Promise<{ symbol: string; name: string } | null> {
  const json = await get(
    `/coins/${encodeURIComponent(id)}?localization=false&tickers=false&market_data=false&community_data=false&developer_data=false&sparkline=false`,
  );
  if (!isRecord(json)) return null;
  const symbol = str(json.symbol);
  const name = str(json.name);
  return symbol ? { symbol: symbol.toUpperCase(), name: name ?? symbol } : null;
}
