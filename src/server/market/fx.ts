import "server-only";
import { fetchJson, isRecord, num, ProviderError } from "./http";
import { yahooHistorical, yahooQuote } from "./yahoo";

/**
 * Tipos de cambio: Frankfurter (referencia del BCE; fines de semana y festivos
 * devuelven el último día hábil) con Yahoo (`USDEUR=X`) como respaldo, que además
 * cubre monedas que el BCE no publica (ARS, COP, CLP, PEN…).
 */

const FRANKFURTER = "https://api.frankfurter.dev/v1";

export function parseFrankfurter(json: unknown, to: string): { rate: number; date: string | null } | null {
  if (!isRecord(json) || !isRecord(json.rates)) return null;
  const rate = num(json.rates[to]);
  if (rate === null || rate <= 0) return null;
  return { rate, date: typeof json.date === "string" ? json.date : null };
}

export async function frankfurterRate(from: string, to: string, date?: string): Promise<number | null> {
  const path = date ? date : "latest";
  const json = await fetchJson(`${FRANKFURTER}/${path}?base=${from}&symbols=${to}`, { provider: "frankfurter", retries: 1 });
  return parseFrankfurter(json, to)?.rate ?? null;
}

/** Cuántas unidades de `currency` vale un dólar. */
async function yahooPerDollar(currency: string, date?: string): Promise<number | null> {
  if (currency === "USD") return 1;
  const symbol = `USD${currency}=X`;
  return date ? ((await yahooHistorical(symbol, date))?.price ?? null) : (await yahooQuote(symbol)).price;
}

/**
 * Siempre pasando por el dólar: Yahoo no tiene el par directo entre dos monedas poco negociadas
 * (`ARSCOP=X`) y el de una moneda muy baja viene redondeado casi a cero (`VNDEUR=X` da 0,0).
 */
export async function yahooFxRate(from: string, to: string, date?: string): Promise<number | null> {
  const [fromPerDollar, toPerDollar] = await Promise.all([yahooPerDollar(from, date), yahooPerDollar(to, date)]);
  return fromPerDollar && toPerDollar ? toPerDollar / fromPerDollar : null;
}

/** Frankfurter primero; si falla o no conoce la moneda, Yahoo. Lanza si ninguno responde. */
export async function fetchFxRate(from: string, to: string, date?: string): Promise<number | null> {
  try {
    const r = await frankfurterRate(from, to, date);
    if (r !== null) return r;
  } catch {
    // 404 = moneda no publicada por el BCE, o proveedor caído: se prueba Yahoo.
  }
  try {
    return await yahooFxRate(from, to, date);
  } catch (error) {
    if (error instanceof ProviderError && error.status === 404) return null;
    throw error;
  }
}
