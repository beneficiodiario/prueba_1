import "server-only";
import { createHmac } from "node:crypto";
import { isRecord, num, str } from "@/server/market/http";
import { coin, dayOf, emptyReading, exchangeTrades, isFiat, timeOf, type Coins, type Holding, type Trade } from "../../model";
import { ConnectionError, parseJson, problemOfStatus, providerGet, type ProviderResponse } from "../http";
import type { Adapter, Page, Secrets } from "./types";

/**
 * Bitvavo. Documentación oficial: https://docs.bitvavo.com/docs/rest-api/introduction/ (firma),
 * https://docs.bitvavo.com/docs/rest-api/get-transaction-history/, https://docs.bitvavo.com/docs/rest-api/get-account-balance/,
 * https://docs.bitvavo.com/docs/rest-api/get-staking-balance/, https://docs.bitvavo.com/docs/errors/ y
 * https://docs.bitvavo.com/docs/rate-limits/.
 */

const PAGE_SIZE = 100;
/** Más páginas serían más de 5.000 operaciones, que es lo que cabe. */
const MAX_PAGES = 100;

/** Firma de una petición GET, que no lleva cuerpo: HMAC-SHA256 en hexadecimal de hora + método + ruta con su consulta. */
export const signBitvavo = (secret: string, timestamp: number, path: string, method = "GET", body = ""): string =>
  createHmac("sha256", secret).update(`${timestamp}${method}${path}${body}`).digest("hex");

function request(secrets: Secrets, path: string): Promise<ProviderResponse> {
  const timestamp = Date.now();
  return providerGet("bitvavo", path, {
    "Bitvavo-Access-Key": secrets.key,
    "Bitvavo-Access-Signature": signBitvavo(secrets.secret, timestamp, path),
    "Bitvavo-Access-Timestamp": String(timestamp),
    "Bitvavo-Access-Window": "10000",
  });
}

/** Null si el error no lo cuenta Bitvavo sino algo por el camino, que no contesta en JSON. */
function errorCode(body: string): number | null {
  try {
    const json = parseJson(body);
    return isRecord(json) ? num(json.errorCode) : null;
  } catch {
    return null;
  }
}

function fail({ status, body, headers }: ProviderResponse): never {
  const code = errorCode(body);
  if (code === 105 || status === 429) {
    const reset = Number(headers.get("bitvavo-ratelimit-resetat"));
    throw new ConnectionError("busy", Number.isFinite(reset) && reset > 0 ? Math.max(1_000, reset - Date.now()) : 60_000);
  }
  if (code === 307) throw new ConnectionError("ip");
  if (code === 310 || code === 311 || code === 312) throw new ConnectionError("permissions");
  if (code !== null && code >= 300 && code <= 309) throw new ConnectionError("auth");
  throw new ConnectionError(problemOfStatus(status));
}

async function get(secrets: Secrets, path: string): Promise<unknown> {
  const response = await request(secrets, path);
  return response.status === 200 ? parseJson(response.body) : fail(response);
}

/** Entradas que son dinero de verdad para la persona: recompensas, regalos y reparto de monedas. */
const REWARD_TYPES = new Set(["staking", "fixed_staking", "affiliate", "distribution", "rebate"]);
const TRADE_TYPES = new Set(["buy", "sell", "convert_buy", "convert_sell"]);
/** Mueven monedas de sitio, pero no se compra ni se vende nada. */
const MOVES = new Set(["deposit", "withdrawal", "withdrawal_cancelled", "internal_transfer", "transfer", "external_transferred_funds"]);
/** Movimientos hechos por Bitvavo que sí cambian una moneda por otra. */
const ASSIGNED_SWAPS = new Set(["ASSET_SWAP", "ASSET_MIGRATION", "DELISTING_CONVERSION", "ASSET_CONVERSION"]);

const coins = (currency: unknown, amount: unknown): Coins | null => {
  const code = str(currency);
  const value = num(amount);
  return code && value ? { currency: code.toUpperCase(), amount: Math.abs(value) } : null;
};

function toTrades(raw: unknown): Trade[] | "skipped" {
  if (!isRecord(raw)) return "skipped";
  const type = str(raw.type) ?? "";
  if (MOVES.has(type)) return [];
  const id = str(raw.transactionId);
  const date = dayOf(raw.executedAt);
  if (!id || !date) return "skipped";
  const at = timeOf(raw.executedAt);
  const sent = coins(raw.sentCurrency, raw.sentAmount);
  const received = coins(raw.receivedCurrency, raw.receivedAmount);
  if (TRADE_TYPES.has(type)) {
    if (!sent || !received) return "skipped";
    return exchangeTrades({ ref: id, date, at, sent, received, fee: coins(raw.feesCurrency, raw.feesAmount), price: num(raw.priceAmount) });
  }
  if (REWARD_TYPES.has(type)) return exchangeTrades({ ref: id, date, at, sent: null, received });
  if (type.startsWith("manually_assigned")) {
    // Las dos mitades de un cambio llegan por separado, cada una con su id.
    if (ASSIGNED_SWAPS.has(str(raw.subType) ?? "")) return exchangeTrades({ ref: id, date, at, sent, received });
    return received ? exchangeTrades({ ref: id, date, at, sent: null, received }) : "skipped";
  }
  return "skipped";
}

async function readBalances(secrets: Secrets): Promise<Page> {
  const [free, staked, prices] = [await get(secrets, "/v2/balance"), await get(secrets, "/v2/stakingBalance"), await get(secrets, "/v2/ticker/price")];
  if (!Array.isArray(free) || !Array.isArray(staked)) throw new ConnectionError("format");
  const units = new Map<string, number>();
  const add = (symbol: unknown, ...amounts: unknown[]) => {
    const code = str(symbol)?.toUpperCase();
    if (!code || isFiat(code)) return;
    units.set(code, amounts.reduce((sum: number, amount) => sum + (num(amount) ?? 0), units.get(code) ?? 0));
  };
  for (const row of free) if (isRecord(row)) add(row.symbol, row.available, row.inOrder);
  for (const row of staked) if (isRecord(row)) add(row.symbol, row.amount);
  const price = new Map((Array.isArray(prices) ? prices : []).flatMap((p) => (isRecord(p) && str(p.market)?.endsWith("-EUR") ? [[String(p.market).slice(0, -4), num(p.price)] as const] : [])));
  const holdings = [...units].filter(([, amount]) => amount > 0).map(([key, amount]): Holding => ({ key, units: amount, cost: null, price: price.get(key) ?? null }));
  return { ...emptyReading(), instruments: holdings.map((h) => coin(h.key)), holdings, cursor: `${Date.now()}|1` };
}

export const bitvavo: Adapter = {
  async check(secrets) {
    await get(secrets, "/v2/balance");
    // Ver las órdenes abiertas exige el permiso de operar: si contesta, la clave tiene de más.
    const orders = await request(secrets, "/v2/ordersOpen?market=BTC-EUR");
    if (orders.status === 200) throw new ConnectionError("trading");
    if (errorCode(orders.body) !== 310) fail(orders);
  },
  async next(secrets, cursor, since) {
    if (cursor === null) return readBalances(secrets);
    // El final queda fijado al empezar: una operación nueva a mitad de la lectura movería las páginas.
    const [until, page] = cursor.split("|").map(Number);
    const query = new URLSearchParams({ toDate: String(until), page: String(page), maxItems: String(PAGE_SIZE) });
    if (since) query.set("fromDate", String(Date.parse(since)));
    const json = await get(secrets, `/v2/account/history?${query}`);
    if (!isRecord(json) || !Array.isArray(json.items)) throw new ConnectionError("format");
    const read = json.items.map(toTrades);
    const entries = read.flatMap((r) => (r === "skipped" ? [] : r));
    const totalPages = num(json.totalPages) ?? page;
    if (totalPages > MAX_PAGES) throw new ConnectionError("full");
    return {
      instruments: [...new Set(entries.map((e) => e.key))].map(coin),
      entries,
      holdings: null,
      skipped: read.filter((r) => r === "skipped").length,
      cursor: page < totalPages ? `${until}|${page + 1}` : null,
    };
  },
};
