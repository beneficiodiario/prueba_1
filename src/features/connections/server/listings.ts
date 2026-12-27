import "server-only";
import { sameListing } from "@/features/investments/service";
import type { Asset, AssetKind } from "@/lib/db/schema";
import { newId } from "@/lib/db";
import { tr } from "@/server/i18n";
import { getMarketData, isValidProviderId, refKey, safeLogoUrl, type AssetSearchResult, type Quote } from "@/server/market";
import { fetchJson, isRecord, num, str } from "@/server/market/http";
import { normalizeCurrency, yahooSearch } from "@/server/market/yahoo";
import type { Instrument, Reading, Trade } from "../model";
import { ownPriceId } from "../providers";

/**
 * Qué activo de Velora es cada valor de un bróker. El precio en vivo sale de las mismas fuentes que el resto de
 * Inversiones; si no se encuentra allí, se crea un activo con el precio que da el propio bróker, que se actualiza en cada
 * lectura. Todo esto es red: fuera del cerrojo.
 */

const SEARCHES_AT_ONCE = 4;
const MAX_CANDIDATES = 5;
/** El precio del bróker y el nuestro son del mismo valor si no se llevan más del doble. */
const MAX_PRICE_RATIO = 2;

interface Listing {
  provider: "coingecko" | "yahoo";
  providerId: string;
  kind: AssetKind;
  symbol: string;
  name: string;
  quoteCurrency: string;
  price: number;
  logoUrl: string | null;
}

export interface Linked {
  /** Valor en el proveedor → activo, existente o por crear. */
  assets: Map<string, Asset>;
  /** Alguna fuente no ha contestado: faltan valores por casar y hay que repetirlo. */
  incomplete: boolean;
}

export interface LinkInput {
  userId: string;
  /** De dónde sale: va en el id de los activos con precio del bróker. */
  source: string;
  reading: Pick<Reading, "instruments" | "entries" | "holdings">;
  links: Record<string, string>;
  /** Los de la persona y los que están por crear. */
  known: readonly Asset[];
}

/** Lo que vale ahora según el bróker, en la moneda del valor. Sin posición, el de la última operación, que puede ser antigua. */
function lastPrices({ entries, holdings }: LinkInput["reading"]): Map<string, { price: number; exact: boolean }> {
  // Cada proveedor y cada archivo ordena a su manera.
  const last = new Map<string, Trade>();
  for (const e of entries) if (e.type === "trade" && e.price && !(e.date < (last.get(e.key)?.date ?? ""))) last.set(e.key, e);
  const prices = new Map([...last].map(([key, e]) => [key, { price: e.price ?? 0, exact: false }]));
  for (const h of holdings ?? []) if (h.price) prices.set(h.key, { price: h.price, exact: true });
  return prices;
}

const alike = (a: number, b: number) => a > 0 && b > 0 && Math.max(a, b) / Math.min(a, b) <= MAX_PRICE_RATIO;

/** La moneda con más capitalización de cada símbolo. https://docs.coingecko.com/reference/coins-markets */
async function coinListings(symbols: readonly string[]): Promise<Map<string, Listing & { eur: number }>> {
  const found = new Map<string, Listing & { eur: number }>();
  const valid = symbols.filter((s) => /^[A-Z0-9.$-]{1,20}$/i.test(s));
  if (valid.length === 0) return found;
  const query = new URLSearchParams({ vs_currency: "eur", symbols: valid.map((s) => s.toLowerCase()).join(","), per_page: "250" });
  const key = process.env.COINGECKO_API_KEY?.trim();
  const json = await fetchJson(`https://api.coingecko.com/api/v3/coins/markets?${query}`, { provider: "coingecko", headers: key ? { "x-cg-demo-api-key": key } : {} });
  for (const coin of Array.isArray(json) ? json : []) {
    if (!isRecord(coin)) continue;
    const id = str(coin.id);
    const symbol = str(coin.symbol)?.toUpperCase();
    const price = num(coin.current_price);
    if (!id || !symbol || !price || found.has(symbol) || !isValidProviderId("coingecko", id)) continue;
    found.set(symbol, { provider: "coingecko", providerId: id, kind: "crypto", symbol, name: str(coin.name) ?? symbol, quoteCurrency: "USD", price, eur: price, logoUrl: safeLogoUrl(str(coin.image)) });
  }
  return found;
}

const KINDS: Partial<Record<AssetSearchResult["kind"], AssetKind>> = { stock: "stock", etf: "etf", fund: "fund" };

/** Por ISIN salen las cotizaciones de ese valor; por símbolo, cualquiera que se le parezca: solo vale el mismo símbolo. */
async function candidatesFor(instrument: Instrument): Promise<AssetSearchResult[]> {
  const results = await yahooSearch(instrument.isin ?? instrument.symbol);
  const symbol = instrument.symbol.toUpperCase();
  return results.filter((r) => KINDS[r.kind] && isValidProviderId("yahoo", r.providerId) && (instrument.isin !== null || r.symbol.split(".")[0].toUpperCase() === symbol)).slice(0, MAX_CANDIDATES);
}

/** Primero el que la persona ya sigue; si no, el que cotiza en la misma moneda; si no, el primero. */
function choose(instrument: Instrument, candidates: readonly AssetSearchResult[], quotes: Record<string, Quote | null>, input: LinkInput, price: { price: number; exact: boolean } | undefined, toCurrency: (amount: number, from: string, to: string) => number | null): Listing | null {
  const { currency, divisor } = normalizeCurrency(instrument.currency);
  const listed = candidates.flatMap((c): Listing[] => {
    const quote = quotes[refKey(c)];
    const kind = KINDS[c.kind];
    if (!quote || !kind) return [];
    const converted = toCurrency(quote.price, quote.currency, currency);
    // Sin ISIN, solo la moneda y el precio dicen que es el mismo valor. El de una operación antigua no sirve para comparar.
    if (price?.exact && converted !== null && !alike(converted, price.price / divisor)) return [];
    if (!instrument.isin && quote.currency !== currency) return [];
    return [{ provider: "yahoo", providerId: c.providerId, kind, symbol: c.symbol, name: c.name, quoteCurrency: quote.currency, price: quote.price, logoUrl: null }];
  });
  return listed.find((l) => input.known.some((a) => sameListing(a, l))) ?? listed.find((l) => l.quoteCurrency === currency) ?? listed[0] ?? null;
}

function draftOf(userId: string, listing: Listing): Asset {
  const { provider, providerId, kind, symbol, name, quoteCurrency, logoUrl } = listing;
  return { id: newId(), userId, kind, provider, providerId, symbol, name: name.slice(0, 120), quoteCurrency, manualPrice: null, logoUrl, createdAt: Date.now() };
}

/** Sin cotización pública: vale lo que diga el bróker. El efectivo solo sirve para apuntar sus intereses. */
function ownPriceDraft({ userId, source }: LinkInput, instrument: Instrument, price: number | null): Asset {
  const { currency, divisor } = normalizeCurrency(instrument.currency);
  const kind = instrument.kind === "fund" || instrument.kind === "pension" || instrument.kind === "crypto" ? instrument.kind : "custom";
  const name = instrument.kind === "cash" ? tr(`Intereses de ${instrument.name}`, `Interest from ${instrument.name}`) : instrument.name;
  return {
    id: newId(),
    userId,
    kind,
    provider: "manual",
    providerId: ownPriceId(source, instrument.key),
    symbol: instrument.symbol.slice(0, 40),
    name: name.slice(0, 120),
    quoteCurrency: currency,
    manualPrice: price === null ? null : price / divisor,
    logoUrl: null,
    ...(kind === "pension" ? { details: { kind, byUnits: true } } : {}),
    createdAt: Date.now(),
  };
}

export async function linkInstruments(input: LinkInput): Promise<Linked> {
  const { userId, source, reading, links, known } = input;
  const used = new Set([...reading.entries.map((e) => e.key), ...(reading.holdings ?? []).map((h) => h.key)]);
  const byId = new Map(known.map((a) => [a.id, a]));
  const assets = new Map<string, Asset>();
  const pending: Instrument[] = [];
  for (const instrument of reading.instruments) {
    if (!used.has(instrument.key)) continue;
    const linked = byId.get(links[instrument.key] ?? "") ?? known.find((a) => a.provider === "manual" && a.providerId === ownPriceId(source, instrument.key));
    if (linked) assets.set(instrument.key, linked);
    else pending.push(instrument);
  }

  const prices = lastPrices(reading);
  let incomplete = false;
  /** Dos valores del bróker pueden ser el mismo activo: el segundo usa el que se acaba de preparar. */
  const place = (key: string, listing: Listing) => {
    const same = [...known, ...assets.values()].find((a) => sameListing(a, listing));
    assets.set(key, same ?? draftOf(userId, listing));
  };
  const keepOwnPrice = (instrument: Instrument) => assets.set(instrument.key, ownPriceDraft(input, instrument, prices.get(instrument.key)?.price ?? null));

  const coins = pending.filter((i) => i.kind === "crypto");
  const listings = await coinListings(coins.map((i) => i.symbol)).catch(() => null);
  for (const instrument of coins) {
    const listing = listings?.get(instrument.symbol.toUpperCase());
    const price = prices.get(instrument.key);
    // El precio de un exchange español está en euros.
    if (listing && !(price?.exact && !alike(listing.eur, price.price))) place(instrument.key, listing);
    else if (listings) keepOwnPrice(instrument);
    else incomplete = true;
  }

  const securities = pending.filter((i) => i.kind === "security" || i.kind === "fund");
  const found: { instrument: Instrument; candidates: AssetSearchResult[] | null }[] = [];
  for (let i = 0; i < securities.length; i += SEARCHES_AT_ONCE) {
    const batch = securities.slice(i, i + SEARCHES_AT_ONCE);
    found.push(...(await Promise.all(batch.map(async (instrument) => ({ instrument, candidates: await candidatesFor(instrument).catch(() => null) })))));
  }
  const refs = found.flatMap((f) => f.candidates ?? []);
  const { quotes } = await getMarketData({ quotes: refs });
  const currencies = [...new Set([...Object.values(quotes).flatMap((q) => (q ? [q.currency] : [])), ...securities.map((i) => normalizeCurrency(i.currency).currency)])];
  const { fx } = await getMarketData({ fx: currencies.length > 1 ? currencies.map((from) => ({ from, to: "EUR" })) : [] });
  const inEuros = (currency: string) => (currency === "EUR" ? 1 : (fx[`${currency}:EUR:latest`] ?? null));
  const convert = (amount: number, from: string, to: string) => {
    if (from === to) return amount;
    const [a, b] = [inEuros(from), inEuros(to)];
    return a && b ? (amount * a) / b : null;
  };
  for (const { instrument, candidates } of found) {
    const listing = candidates && choose(instrument, candidates, quotes, input, prices.get(instrument.key), convert);
    if (listing) place(instrument.key, listing);
    // Con candidatos pero sin ninguna cotización, lo que falla es la fuente de precios.
    else if (!candidates || (candidates.length > 0 && candidates.every((c) => !quotes[refKey(c)]))) incomplete = true;
    else keepOwnPrice(instrument);
  }

  // Los planes de pensiones no cotizan, y el efectivo no es un valor.
  for (const instrument of pending) if (instrument.kind === "pension" || instrument.kind === "cash") keepOwnPrice(instrument);
  return { assets, incomplete };
}
