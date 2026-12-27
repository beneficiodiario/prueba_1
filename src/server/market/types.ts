/**
 * Contrato del módulo de mercado (precios en tiempo real e históricos).
 * Lo consumen inversiones, wallets y el panel de inicio.
 */

export type MarketProvider = "coingecko" | "yahoo";

/** Referencia a un activo cotizado en un proveedor. */
export interface AssetRef {
  provider: MarketProvider;
  /** Id de CoinGecko ("bitcoin") o símbolo de Yahoo Finance ("AAPL", "VWCE.DE"). */
  providerId: string;
}

export interface Quote {
  /** Precio unitario actual. */
  price: number;
  /** Moneda del precio (ISO 4217). */
  currency: string;
  /** Variación en las últimas 24 h como ratio (0.012 = +1,2 %), si se conoce. */
  change24h: number | null;
  /** Marca temporal del dato (ms). */
  asOf: number;
  /** true si el dato procede de caché caducada porque el proveedor no respondió. */
  stale?: boolean;
}

export interface HistoricalPrice {
  price: number;
  currency: string;
  /** Fecha real del dato "YYYY-MM-DD" (puede ser anterior a la pedida si el mercado cerró ese día). */
  date: string;
}

export type AssetSearchKind = "crypto" | "stock" | "etf" | "fund" | "commodity";

export interface AssetSearchResult extends AssetRef {
  kind: AssetSearchKind;
  symbol: string;
  name: string;
  /** Moneda de cotización si se conoce. */
  currency: string | null;
  /** Mercado/bolsa ("NASDAQ", "XETRA"…) si aplica. */
  exchange: string | null;
  logoUrl: string | null;
}

export interface PricePoint {
  /** "YYYY-MM-DD" */
  date: string;
  price: number;
}

/**
 * Split (o contrasplit) de un valor. Los cierres históricos de Yahoo ya vienen
 * ajustados por todos los splits conocidos en el momento de la consulta.
 */
export interface SplitEvent {
  /** Primer día de cotización con el nuevo número de acciones, "YYYY-MM-DD" (hora local de la bolsa). */
  date: string;
  /** Acciones nuevas por cada acción antigua: 10:1 → 10; contrasplit 1:10 → 0,1. */
  ratio: number;
}

/** Dividendo por acción. Yahoo lo da ajustado por los splits conocidos, como los precios. */
export interface DividendEvent {
  /** Fecha ex-dividendo, "YYYY-MM-DD" (hora local de la bolsa): lo cobra quien tenía la acción el día anterior. */
  date: string;
  /** Importe bruto por acción, en la moneda de `DividendHistory`. */
  amount: number;
}

export interface DividendHistory {
  currency: string;
  /** Ascendente. */
  events: DividendEvent[];
}

/** `MAX`: un cierre por semana. `DAILY`: todos los días y sin recortar; pesa mucho más, solo para cálculos que necesitan el precio exacto de un día. */
export type SeriesRange = "1M" | "3M" | "6M" | "1Y" | "5Y" | "MAX" | "DAILY";

/**
 * Lista blanca de identificadores antes de construir URLs hacia los proveedores:
 * ids de CoinGecko ("bitcoin", "usd-coin") y símbolos de Yahoo ("VWCE.DE",
 * "BRK-B", "EURUSD=X", "GC=F", "M&M.NS"). Rechaza "..", "/", "?", "#", espacios…
 */
const PROVIDER_ID_RE: Record<MarketProvider, RegExp> = {
  coingecko: /^[a-z0-9][a-z0-9._-]{0,79}$/i,
  yahoo: /^[A-Za-z0-9^][A-Za-z0-9.\-=^&_]{0,39}$/,
};

export function isValidProviderId(provider: string, id: unknown): boolean {
  if (typeof id !== "string") return false;
  const re = provider === "coingecko" || provider === "yahoo" ? PROVIDER_ID_RE[provider] : null;
  return re !== null && re.test(id) && !id.includes("..");
}

/** Hosts de imágenes de CoinGecko: solo esos logos se guardan y se muestran en <img>. */
export const LOGO_HOSTS: readonly string[] = ["coin-images.coingecko.com", "assets.coingecko.com"];

/** Devuelve la URL si es https y de un host de logos conocido; si no, null. */
export function safeLogoUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    const u = new URL(raw);
    return u.protocol === "https:" && !u.username && !u.password && !u.port && LOGO_HOSTS.includes(u.hostname) ? u.href : null;
  } catch {
    return null;
  }
}

/** Clave estable de un AssetRef para usar en mapas: "coingecko:bitcoin". */
export function refKey(ref: AssetRef): string {
  return `${ref.provider}:${ref.providerId}`;
}

// ───────────── Lote de datos de mercado (`getMarketData`) ─────────────

export interface FxRequest {
  from: string;
  to: string;
  /** "YYYY-MM-DD"; sin fecha (o con la de hoy o posterior), el último tipo. */
  date?: string;
}

export interface SeriesRequest {
  ref: AssetRef;
  range: SeriesRange;
  /**
   * No se guarda en la caché compartida. Para las series diarias que pide lo que ha subido una persona: cada una ocupa
   * cientos de KB, y con unos cuantos archivos se llenaría la base de datos de todos.
   */
  oneOff?: boolean;
}

export interface MarketDataRequest {
  quotes?: AssetRef[];
  fx?: FxRequest[];
  splits?: AssetRef[];
  dividends?: AssetRef[];
  series?: SeriesRequest[];
}

export interface SeriesData {
  currency: string;
  points: PricePoint[];
  stale: boolean;
}

export interface MarketData {
  /** Clave: `refKey(ref)`. null si no hay dato. */
  quotes: Record<string, Quote | null>;
  /** Clave: `fxKey(from, to, date)`. Ausente o null si no hay dato. */
  fx: Record<string, number | null>;
  /** Clave: `refKey(ref)`. Vacío para cripto o sin datos. */
  splits: Record<string, SplitEvent[]>;
  /** Clave: `refKey(ref)`. Solo Yahoo. null si no hay dato (sin dividendos: lista vacía). */
  dividends?: Record<string, DividendHistory | null>;
  /** Clave: `seriesKey(ref, range)`. */
  series: Record<string, SeriesData | null>;
}

/** Clave de un tipo de cambio en `MarketData.fx`: "EUR:USD:latest" o "EUR:USD:2024-03-08". */
export function fxKey(from: string, to: string, date?: string): string {
  return `${(from ?? "").toUpperCase()}:${(to ?? "").toUpperCase()}:${date ?? "latest"}`;
}

/** Clave de una serie en `MarketData.series`: "yahoo:VWCE.DE:1M". */
export function seriesKey(ref: AssetRef, range: SeriesRange): string {
  return `${refKey(ref)}:${range}`;
}
