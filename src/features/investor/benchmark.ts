/** «¿Y si lo hubieras metido en un índice?»: las mismas aportaciones y retiradas, los mismos días. Puro. */

import { toCents, fromCents } from "@/lib/money";
import type { ISODate } from "@/lib/dates";
import type { AssetRef, PricePoint } from "@/server/market/types";
import { lastOnOrBefore } from "@/server/market/util";

export interface Benchmark {
  id: string;
  name: { es: string; en: string };
  /** Con qué se mide. Los ETF son de acumulación: su precio ya incluye los dividendos. */
  source: { es: string; en: string };
  ref: AssetRef;
  /** Moneda en la que cotiza. */
  currency: string;
  /** Su precio deja fuera los dividendos: los de la cartera tampoco se cuentan. */
  priceOnly?: true;
}

const etf = (id: string, es: string, en: string, fund: string, symbol: string): Benchmark => ({
  id,
  name: { es, en },
  source: {
    es: `Medido con el ETF ${fund} (${symbol}), que reinvierte los dividendos.`,
    en: `Measured with the ${fund} ETF (${symbol}), which reinvests dividends.`,
  },
  ref: { provider: "yahoo", providerId: symbol },
  currency: "EUR",
});

export const BENCHMARKS: readonly Benchmark[] = [
  etf("mundo", "MSCI World", "MSCI World", "iShares Core MSCI World", "EUNL.DE"),
  etf("sp500", "S&P 500", "S&P 500", "iShares Core S&P 500", "SXR8.DE"),
  etf("nasdaq", "Nasdaq 100", "Nasdaq 100", "iShares Nasdaq 100", "SXRV.DE"),
  etf("europa", "MSCI Europe", "MSCI Europe", "iShares Core MSCI Europe", "EUNK.DE"),
  etf("emergentes", "MSCI Emerging Markets", "MSCI Emerging Markets", "iShares Core MSCI EM IMI", "IS3N.DE"),
  {
    id: "ibex",
    name: { es: "IBEX 35", en: "IBEX 35" },
    source: { es: "Medido con el propio índice, que no cuenta los dividendos; por eso los tuyos tampoco entran.", en: "Measured with the index itself, which leaves out dividends, so yours aren’t counted either." },
    ref: { provider: "yahoo", providerId: "^IBEX" },
    currency: "EUR",
    priceOnly: true,
  },
  {
    id: "bitcoin",
    name: { es: "Bitcoin", en: "Bitcoin" },
    source: { es: "Medido con el precio de Bitcoin.", en: "Measured with the price of Bitcoin." },
    ref: { provider: "yahoo", providerId: "BTC-EUR" },
    currency: "EUR",
  },
];

export const DEFAULT_BENCHMARK = BENCHMARKS[0];

/** Dinero que entra (positivo) o sale (negativo) de la cartera, en la moneda base. */
export interface Flow {
  date: ISODate;
  cents: number;
}

export interface BenchmarkResult {
  /** Valor en cada fecha pedida. */
  values: number[];
  /** Primer día en que lo retirado superó lo que quedaba en el índice: desde ahí vale 0. */
  exhaustedOn: ISODate | null;
}

/**
 * Valor en el índice en cada fecha (ascendentes). `initialCents` se invierte en la primera; los
 * movimientos posteriores entran o salen al precio de su día. null si no hay precio el primer día.
 */
export function simulateBenchmark(dates: readonly ISODate[], initialCents: number, flows: readonly Flow[], prices: PricePoint[], currency: string): BenchmarkResult | null {
  const priceOn = (date: ISODate) => lastOnOrBefore(prices, date)?.price ?? null;
  const first = dates.length > 0 ? priceOn(dates[0]) : null;
  if (first === null || !(first > 0)) return null;
  let units = fromCents(initialCents, currency) / first;
  let exhaustedOn: ISODate | null = null;
  const pending = [...flows].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : b.cents - a.cents));
  let next = 0;
  const values = dates.map((date) => {
    for (; next < pending.length && pending[next].date <= date; next++) {
      const flow = pending[next];
      const price = priceOn(flow.date);
      if (price === null || !(price > 0)) continue;
      units += fromCents(flow.cents, currency) / price;
      if (units < 0) {
        // Un céntimo de diferencia al cerrar la cartera no es haberse quedado sin nada.
        if (fromCents(1, currency) / price < -units) exhaustedOn ??= flow.date;
        units = 0;
      }
    }
    return toCents(units * (priceOn(date) ?? 0), currency);
  });
  return { values, exhaustedOn };
}
