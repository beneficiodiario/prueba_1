import "server-only";
import { isISODate, todayISO } from "@/lib/dates";
import {
  cached,
  freshFrom,
  LruCache,
  readCacheMany,
  rememberCacheEntry,
  staleFrom,
  TTL,
  writeCacheMany,
  type CachedResult,
  type CacheEntry,
  type CacheWrite,
} from "./cache";
import { coingeckoSearch } from "./coingecko";
import { cryptoHistorical, cryptoQuotes, cryptoSeries, rememberCoinSymbol, saveCoinSymbol } from "./crypto";
import { fetchFxRate } from "./fx";
import type {
  AssetRef,
  AssetSearchKind,
  AssetSearchResult,
  DividendEvent,
  DividendHistory,
  HistoricalPrice,
  MarketData,
  MarketDataRequest,
  PricePoint,
  Quote,
  SeriesRange,
  SeriesRequest,
  SplitEvent,
} from "./types";
import { fxKey, isValidProviderId, refKey, seriesKey } from "./types";
import { diffDaysISO } from "./util";
import { yahooDividends, yahooHistorical, yahooQuote, yahooSearch, yahooSeries, yahooSplits } from "./yahoo";

export * from "./types";

/**
 * API pública del módulo de mercado. CONTRATO ESTABLE: no cambiar las firmas.
 *
 * Fuentes (públicas, sin clave): CoinGecko (+ Yahoo/Coinbase/Binance de respaldo)
 * para cripto, Yahoo Finance para acciones/ETF/fondos/materias primas y
 * Frankfurter (BCE, + Yahoo de respaldo) para divisas. Todo pasa por la caché de
 * Redis (`pc:*`); si un proveedor falla se sirve el último dato con `stale: true`
 * y, si no hay nada guardado, `null`. Nunca lanza por errores del proveedor.
 *
 * Coste en Redis: `getMarketData` (y todo lo que se apoya en ella: `getQuotes`,
 * `getFxRate`, `getSplits`, `getPriceSeriesWithCurrency`) lee TODAS sus claves con
 * un único MGET y guarda lo refrescado en una única petición MULTI/EXEC.
 */

const YAHOO_CONCURRENCY = 4;
const FETCH_CONCURRENCY = 4;
/** Días tras los que un cierre histórico se considera definitivo y se cachea "para siempre" (400 días). */
const HISTORY_SETTLE_DAYS = 5;
/** Una búsqueda con algún proveedor caído se recuerda poco tiempo. */
const PARTIAL_SEARCH_TTL_MS = 2 * 60_000;
/** Máximo de puntos guardados por serie (5 años diarios ≈ 1.260 caben enteros). `DAILY` no se recorta. */
export const MAX_SERIES_POINTS = 1500;

const quoteKey = (ref: AssetRef) => `${refKey(ref)}:latest`;

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  });
  await Promise.all(workers);
  return out;
}

// ───────────── codificación de cada tipo de dato ─────────────

function encodeQuote(q: Quote): Omit<CacheEntry, "fetchedAt"> {
  return { price: q.price, currency: q.currency, meta: { change24h: q.change24h, asOf: q.asOf } };
}

function decodeQuote(e: CacheEntry): Quote | null {
  if (!(e.price > 0)) return null;
  const change = e.meta?.change24h;
  const asOf = e.meta?.asOf;
  return {
    price: e.price,
    currency: e.currency,
    change24h: typeof change === "number" ? change : null,
    asOf: typeof asOf === "number" ? asOf : e.fetchedAt,
  };
}

const decodeRate = (e: CacheEntry): number | null => (e.price > 0 ? e.price : null);

function decodeSplits(e: CacheEntry): SplitEvent[] | null {
  const raw = e.meta?.splits;
  if (!Array.isArray(raw)) return null;
  return raw.filter(
    (s): s is SplitEvent => isRecord(s) && typeof s.date === "string" && isISODate(s.date) && typeof s.ratio === "number" && s.ratio > 0,
  );
}

function decodeDividends(e: CacheEntry): DividendHistory | null {
  const raw = e.meta?.dividends;
  if (!Array.isArray(raw)) return null;
  const events = raw.filter(
    (d): d is DividendEvent => isRecord(d) && typeof d.date === "string" && isISODate(d.date) && typeof d.amount === "number" && d.amount > 0,
  );
  return { currency: e.currency, events };
}

/** Aclara una serie demasiado larga conservando el primer y el último punto. */
export function capPoints(points: PricePoint[], max = MAX_SERIES_POINTS): PricePoint[] {
  if (points.length <= max) return points;
  const step = (points.length - 1) / (max - 1);
  const out: PricePoint[] = [];
  for (let i = 0; i < max; i++) out.push(points[Math.round(i * step)]);
  return out;
}

interface SeriesValue {
  currency: string;
  points: PricePoint[];
}

function encodeSeries({ points, currency }: SeriesValue): Omit<CacheEntry, "fetchedAt"> {
  return { price: points.at(-1)?.price ?? 0, currency, meta: { points } };
}

function decodeSeries(e: CacheEntry): SeriesValue | null {
  const raw = e.meta?.points;
  if (!Array.isArray(raw)) return null;
  const points = raw.filter((p): p is PricePoint => isRecord(p) && typeof p.date === "string" && typeof p.price === "number");
  return { currency: e.currency, points };
}

// ───────────── lote: una lectura, una escritura ─────────────

interface Spec<T> {
  /** Clave en la caché (sin el prefijo `pc:`). */
  cacheKey: string;
  ttlMs: number;
  decode: (e: CacheEntry) => T | null;
  encode: (v: T) => Omit<CacheEntry, "fetchedAt">;
  /**
   * Si lo guardado en Redis tiene menos de esto, el dato recién traído no se reescribe
   * allí (solo en la memoria del proceso). Para las cotizaciones: con un sondeo cada
   * 2 min, una cotización de 60 s ya habría caducado cuando alguien la leyera, así que
   * reescribirla en cada consulta solo gastaría órdenes; basta con renovar el respaldo
   * (dato caducado para cuando el proveedor cae) cada pocos minutos.
   */
  persistEveryMs?: number;
  /** No se guarda (ver `SeriesRequest`). */
  oneOff?: boolean;
}

/** Cada cuánto se renueva en Redis el respaldo de una cotización. */
export const QUOTE_PERSIST_MS = 5 * 60_000;

/**
 * Resuelve un grupo de entradas ya leídas: devuelve las frescas, pide el resto a
 * `fetchMissing` (que nunca debe lanzar; clave ausente = error, null = no existe) y
 * cae al dato caducado si no hay respuesta. Las escrituras se acumulan en `writes`.
 */
async function settle<T>(
  specs: Spec<T>[],
  hits: Map<string, CacheEntry | null>,
  now: number,
  writes: CacheWrite[],
  fetchMissing: (missing: Spec<T>[]) => Promise<Map<string, T | null>>,
): Promise<Map<string, CachedResult<T> | null>> {
  const out = new Map<string, CachedResult<T> | null>();
  const missing: Spec<T>[] = [];
  for (const s of specs) {
    const hit = hits.get(s.cacheKey) ?? null;
    const fresh = freshFrom(hit, s.ttlMs, s.decode, now);
    if (fresh !== null && hit) out.set(s.cacheKey, { value: fresh, fetchedAt: hit.fetchedAt, stale: false });
    else missing.push(s);
  }
  if (missing.length === 0) return out;
  let fetched = new Map<string, T | null>();
  try {
    fetched = await fetchMissing(missing);
  } catch {
    // Cubierto por la caché caducada.
  }
  for (const s of missing) {
    const value = fetched.get(s.cacheKey);
    if (value !== undefined && value !== null) {
      const entry = { ...s.encode(value), fetchedAt: now };
      const stored = hits.get(s.cacheKey);
      if (s.persistEveryMs !== undefined && stored && now - stored.fetchedAt < s.persistEveryMs) rememberCacheEntry(s.cacheKey, entry);
      else if (!s.oneOff) writes.push({ key: s.cacheKey, entry, ttlMs: s.ttlMs });
      out.set(s.cacheKey, { value, fetchedAt: now, stale: false });
    } else {
      out.set(s.cacheKey, staleFrom(hits.get(s.cacheKey) ?? null, s.decode));
    }
  }
  return out;
}

const CURRENCY_RE = /^[A-Z]{3}$/;

/** Símbolos cuyo último intento de leer splits o dividendos falló: no se reintenta durante una hora. */
const eventFailures = new LruCache<true>(1000, 60 * 60_000);

/**
 * Cotizaciones, tipos de cambio, splits y series de una vez: UNA lectura de Redis
 * (MGET) para todo y, si algo se ha refrescado en los proveedores, UNA escritura
 * (MULTI/EXEC). Nunca lanza por errores del proveedor ni de la caché.
 */
export async function getMarketData(req: MarketDataRequest): Promise<MarketData> {
  const now = Date.now();
  const today = todayISO();
  const dividends: Record<string, DividendHistory | null> = {};
  const result: MarketData = { quotes: {}, fx: {}, splits: {}, dividends, series: {} };

  // Cotizaciones
  const quoteRefs = new Map<string, AssetRef>();
  for (const r of req.quotes ?? []) {
    if (!r || !r.providerId) continue;
    if (isValidProviderId(r.provider, r.providerId)) quoteRefs.set(quoteKey(r), r);
    else result.quotes[refKey(r)] = null;
  }
  const quoteSpecs: Spec<Quote>[] = [...quoteRefs.keys()].map((cacheKey) => ({
    cacheKey,
    ttlMs: TTL.quote,
    decode: decodeQuote,
    encode: encodeQuote,
    persistEveryMs: QUOTE_PERSIST_MS,
  }));

  // Tipos de cambio
  const fxPairs = new Map<string, { from: string; to: string; date?: string; outKeys: string[] }>();
  for (const f of req.fx ?? []) {
    const from = (f.from ?? "").toUpperCase();
    const to = (f.to ?? "").toUpperCase();
    const out = fxKey(from, to, f.date);
    if (from === to) {
      result.fx[out] = 1;
      continue;
    }
    if (!CURRENCY_RE.test(from) || !CURRENCY_RE.test(to)) {
      result.fx[out] = null;
      continue;
    }
    const historical = f.date !== undefined && isISODate(f.date) && f.date < today;
    const cacheKey = `fx:${from}:${to}:${historical ? f.date : "latest"}`;
    const pair = fxPairs.get(cacheKey);
    if (pair) pair.outKeys.push(out);
    else fxPairs.set(cacheKey, { from, to, date: historical ? f.date : undefined, outKeys: [out] });
  }
  const fxSpecs: Spec<number>[] = [...fxPairs.entries()].map(([cacheKey, p]) => ({
    cacheKey,
    ttlMs: p.date ? TTL.forever : TTL.fxLatest,
    decode: decodeRate,
    encode: (rate) => ({ price: rate, currency: p.to, meta: null }),
  }));

  // Splits (solo Yahoo)
  const splitRefs = new Map<string, AssetRef>();
  for (const r of req.splits ?? []) {
    if (!r) continue;
    if (r.provider !== "yahoo" || !isValidProviderId(r.provider, r.providerId)) result.splits[refKey(r)] = [];
    else splitRefs.set(`splits:${refKey(r)}`, r);
  }
  const splitSpecs: Spec<SplitEvent[]>[] = [...splitRefs.keys()].map((cacheKey) => ({
    cacheKey,
    ttlMs: TTL.splits,
    decode: decodeSplits,
    encode: (s) => ({ price: s.length, currency: "", meta: { splits: s } }),
  }));

  // Dividendos (solo Yahoo)
  const dividendRefs = new Map<string, AssetRef>();
  for (const r of req.dividends ?? []) {
    if (r.provider !== "yahoo" || !isValidProviderId(r.provider, r.providerId)) dividends[refKey(r)] = null;
    else dividendRefs.set(`dividends:${refKey(r)}`, r);
  }
  const dividendSpecs: Spec<DividendHistory>[] = [...dividendRefs.keys()].map((cacheKey) => ({
    cacheKey,
    ttlMs: TTL.splits,
    decode: decodeDividends,
    encode: (d) => ({ price: d.events.length, currency: d.currency, meta: { dividends: d.events } }),
  }));

  // Series
  const seriesReqs = new Map<string, SeriesRequest>();
  for (const s of req.series ?? []) {
    if (!s?.ref?.providerId || !isValidProviderId(s.ref.provider, s.ref.providerId)) {
      if (s?.ref) result.series[seriesKey(s.ref, s.range)] = null;
      continue;
    }
    seriesReqs.set(`series:${seriesKey(s.ref, s.range)}`, s);
  }
  const seriesSpecs: Spec<SeriesValue>[] = [...seriesReqs.entries()].map(([cacheKey, s]) => ({
    cacheKey,
    ttlMs: s.range === "5Y" || s.range === "MAX" || s.range === "DAILY" ? TTL.seriesLong : TTL.series,
    decode: decodeSeries,
    encode: encodeSeries,
    oneOff: s.oneOff,
  }));

  // Una sola lectura para todo.
  const reads = [...quoteSpecs, ...fxSpecs, ...splitSpecs, ...dividendSpecs, ...seriesSpecs].map((s) => ({ key: s.cacheKey, ttlMs: s.ttlMs }));
  const hits = new Map<string, CacheEntry | null>();
  if (reads.length > 0) {
    const entries = await readCacheMany(reads, now);
    reads.forEach((r, i) => hits.set(r.key, entries[i]));
  }

  const writes: CacheWrite[] = [];
  const [quotes, fx, splits, dividendHits, series] = await Promise.all([
    settle(quoteSpecs, hits, now, writes, async (missing) => {
      const fresh = new Map<string, Quote | null>();
      const refs = missing.map((s) => quoteRefs.get(s.cacheKey)!);
      const cgIds = refs.filter((r) => r.provider === "coingecko").map((r) => r.providerId);
      const yahooRefs = refs.filter((r) => r.provider === "yahoo");
      await Promise.all([
        (async () => {
          if (cgIds.length === 0) return;
          try {
            const got = await cryptoQuotes(cgIds);
            for (const [id, q] of Object.entries(got)) fresh.set(quoteKey({ provider: "coingecko", providerId: id }), q);
          } catch {
            // Cubierto por la caché caducada.
          }
        })(),
        mapLimit(yahooRefs, YAHOO_CONCURRENCY, async (ref) => {
          try {
            fresh.set(quoteKey(ref), await yahooQuote(ref.providerId));
          } catch {
            // Cubierto por la caché caducada.
          }
        }),
      ]);
      return fresh;
    }),
    settle(fxSpecs, hits, now, writes, async (missing) => {
      const fresh = new Map<string, number | null>();
      await mapLimit(missing, FETCH_CONCURRENCY, async (s) => {
        const p = fxPairs.get(s.cacheKey)!;
        try {
          fresh.set(s.cacheKey, await fetchFxRate(p.from, p.to, p.date));
        } catch {
          // Cubierto por la caché caducada.
        }
      });
      return fresh;
    }),
    settle(splitSpecs, hits, now, writes, async (missing) => {
      const fresh = new Map<string, SplitEvent[] | null>();
      await mapLimit(missing, YAHOO_CONCURRENCY, async (s) => {
        if (eventFailures.get(s.cacheKey) !== undefined) return;
        try {
          fresh.set(s.cacheKey, await yahooSplits(splitRefs.get(s.cacheKey)!.providerId));
        } catch {
          eventFailures.set(s.cacheKey, true);
        }
      });
      return fresh;
    }),
    settle(dividendSpecs, hits, now, writes, async (missing) => {
      const fresh = new Map<string, DividendHistory | null>();
      await mapLimit(missing, YAHOO_CONCURRENCY, async (s) => {
        if (eventFailures.get(s.cacheKey) !== undefined) return;
        try {
          fresh.set(s.cacheKey, await yahooDividends(dividendRefs.get(s.cacheKey)!.providerId));
        } catch {
          eventFailures.set(s.cacheKey, true);
        }
      });
      return fresh;
    }),
    settle(seriesSpecs, hits, now, writes, async (missing) => {
      const fresh = new Map<string, SeriesValue | null>();
      await mapLimit(missing, FETCH_CONCURRENCY, async (s) => {
        const { ref, range } = seriesReqs.get(s.cacheKey)!;
        try {
          // Se recorta aquí para que la respuesta en frío y la cacheada sean iguales.
          const cap = range === "DAILY" ? (points: PricePoint[]) => points : capPoints;
          if (ref.provider === "coingecko") {
            const points = await cryptoSeries(ref.providerId, range);
            fresh.set(s.cacheKey, points ? { currency: "USD", points: cap(points) } : null);
          } else {
            const got = await yahooSeries(ref.providerId, range);
            fresh.set(s.cacheKey, got.points.length > 0 ? { currency: got.currency, points: cap(got.points) } : null);
          }
        } catch {
          // Cubierto por la caché caducada.
        }
      });
      return fresh;
    }),
  ]);
  // Una sola escritura para todo lo refrescado.
  await writeCacheMany(writes);

  for (const [cacheKey, ref] of quoteRefs) {
    const r = quotes.get(cacheKey) ?? null;
    result.quotes[refKey(ref)] = r ? (r.stale ? { ...r.value, stale: true } : r.value) : null;
  }
  for (const [cacheKey, p] of fxPairs) {
    const r = fx.get(cacheKey) ?? null;
    for (const out of p.outKeys) result.fx[out] = r?.value ?? null;
  }
  for (const [cacheKey, ref] of splitRefs) result.splits[refKey(ref)] = splits.get(cacheKey)?.value ?? [];
  for (const [cacheKey, ref] of dividendRefs) dividends[refKey(ref)] = dividendHits.get(cacheKey)?.value ?? null;
  for (const [cacheKey, s] of seriesReqs) {
    const r = series.get(cacheKey) ?? null;
    result.series[seriesKey(s.ref, s.range)] = r ? { ...r.value, stale: r.stale } : null;
  }
  return result;
}

// ───────────── API pública ─────────────

/** Precios actuales de varios activos. Clave del resultado: `refKey(ref)`. null si no hay dato. */
export async function getQuotes(refs: AssetRef[]): Promise<Record<string, Quote | null>> {
  return (await getMarketData({ quotes: refs })).quotes;
}

/** Precio de cierre de un activo en una fecha "YYYY-MM-DD" (o el último disponible anterior). */
export async function getHistoricalPrice(ref: AssetRef, date: string): Promise<HistoricalPrice | null> {
  if (!ref?.providerId || !isISODate(date) || !isValidProviderId(ref.provider, ref.providerId)) return null;
  const today = todayISO();
  if (date >= today) {
    // "Hoy" del usuario puede ir un día por delante del servidor (husos): precio en vivo.
    const q = (await getQuotes([ref]))[refKey(ref)];
    return q ? { price: q.price, currency: q.currency, date } : null;
  }
  // Un cierre reciente puede no estar publicado aún (o ser la vela en curso de otro huso):
  // solo se guarda como definitivo cuando la fecha queda atrás de sobra.
  const settled = diffDaysISO(date, today) > HISTORY_SETTLE_DAYS;
  const res = await cached<HistoricalPrice>({
    key: `${refKey(ref)}:${date}`,
    ttlMs: settled ? TTL.forever : TTL.series,
    fetcher: () =>
      ref.provider === "coingecko" ? cryptoHistorical(ref.providerId, date, today) : yahooHistorical(ref.providerId, date),
    encode: (h) => ({ price: h.price, currency: h.currency, meta: { date: h.date } }),
    decode: (e) =>
      e.price > 0
        ? { price: e.price, currency: e.currency, date: typeof e.meta?.date === "string" ? e.meta.date : date }
        : null,
  });
  return res?.value ?? null;
}

/**
 * Tipo de cambio: cuántas unidades de `to` vale 1 unidad de `from`.
 * Con `date` devuelve el tipo de ese día; sin ella, el último. Devuelve 1 si from === to.
 */
export async function getFxRate(from: string, to: string, date?: string): Promise<number | null> {
  const f = (from ?? "").toUpperCase();
  const t = (to ?? "").toUpperCase();
  if (f === t) return 1;
  if (!CURRENCY_RE.test(f) || !CURRENCY_RE.test(t)) return null;
  return (await getMarketData({ fx: [{ from: f, to: t, date }] })).fx[fxKey(f, t, date)] ?? null;
}

const searchCache = new LruCache<AssetSearchResult[]>(300, 24 * 60 * 60_000);
const yahooRawCache = new LruCache<AssetSearchResult[]>(300, 24 * 60 * 60_000);

/** Búsqueda en Yahoo cacheada sin filtrar (varias categorías comparten la misma consulta). */
async function yahooSearchCached(q: string): Promise<AssetSearchResult[]> {
  const key = q.toLowerCase();
  const hit = yahooRawCache.get(key);
  if (hit) return hit;
  const results = await yahooSearch(q);
  yahooRawCache.set(key, results);
  return results;
}

/** Busca activos por nombre o símbolo (caché en memoria: no gasta órdenes de Redis). */
export async function searchAssets(query: string, kind?: AssetSearchKind): Promise<AssetSearchResult[]> {
  const q = (query ?? "").trim().slice(0, 64);
  if (q.length < 1) return [];
  const cacheKey = `${kind ?? "all"}:${q.toLowerCase()}`;
  const hit = searchCache.get(cacheKey);
  if (hit) return hit;

  let failed = false;
  const safe = async (fn: () => Promise<AssetSearchResult[]>) => {
    try {
      return await fn();
    } catch {
      failed = true;
      return [];
    }
  };

  let results: AssetSearchResult[];
  if (kind === "crypto") {
    results = (await safe(() => coingeckoSearch(q))).slice(0, 12);
    if (results.length === 0) {
      // Respaldo: cripto listadas en Yahoo ("BTC-USD").
      results = (await safe(() => yahooSearchCached(q))).filter((r) => r.kind === "crypto");
    }
  } else if (kind) {
    results = (await safe(() => yahooSearchCached(q))).filter((r) => r.kind === kind);
  } else {
    const [cg, yh] = await Promise.all([safe(() => coingeckoSearch(q)), safe(() => yahooSearchCached(q))]);
    results = [...cg.slice(0, 5), ...yh.filter((r) => r.kind !== "crypto")];
  }

  for (const r of results) if (r.provider === "coingecko") rememberCoinSymbol(r.providerId, r.symbol);
  if (!failed) searchCache.set(cacheKey, results);
  else if (results.length > 0) searchCache.set(cacheKey, results, Date.now(), PARTIAL_SEARCH_TTL_MS);
  return results;
}

/**
 * Guarda el símbolo de un coin de CoinGecko (al dar de alta el activo) para que los
 * respaldos (Yahoo `SYM-USD`, Coinbase, Binance) funcionen aunque CoinGecko no responda.
 * Una escritura; nunca lanza.
 */
export async function rememberAssetSymbol(ref: AssetRef, symbol: string): Promise<void> {
  if (ref?.provider !== "coingecko" || !isValidProviderId(ref.provider, ref.providerId)) return;
  const s = (symbol ?? "").trim().toUpperCase();
  if (!/^[A-Z0-9.-]{1,20}$/.test(s)) return;
  await saveCoinSymbol(ref.providerId, s);
}

/**
 * Splits del activo (ascendente). Solo valores de Yahoo; cripto → []. Caché de un día
 * (una petición por activo y día como mucho). Nunca lanza: si el proveedor cae se
 * usa lo último guardado o [].
 */
export async function getSplits(ref: AssetRef): Promise<SplitEvent[]> {
  if (ref?.provider !== "yahoo" || !isValidProviderId(ref.provider, ref.providerId)) return [];
  try {
    return (await getMarketData({ splits: [ref] })).splits[refKey(ref)] ?? [];
  } catch {
    return [];
  }
}

/** Serie con la moneda de cotización (uso interno de inversiones). */
export async function getPriceSeriesWithCurrency(
  ref: AssetRef,
  range: SeriesRange,
): Promise<{ currency: string; points: PricePoint[]; stale: boolean } | null> {
  if (!ref?.providerId || !isValidProviderId(ref.provider, ref.providerId)) return null;
  return (await getMarketData({ series: [{ ref, range }] })).series[seriesKey(ref, range)] ?? null;
}

/** Serie histórica diaria para gráficos. */
export async function getPriceSeries(ref: AssetRef, range: SeriesRange): Promise<PricePoint[]> {
  return (await getPriceSeriesWithCurrency(ref, range))?.points ?? [];
}
