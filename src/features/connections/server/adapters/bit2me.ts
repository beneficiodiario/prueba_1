import "server-only";
import { createHash, createHmac } from "node:crypto";
import { isRecord, num, str } from "@/server/market/http";
import { coin, dayOf, emptyReading, exchangeTrades, isFiat, timeOf, type Coins, type Holding, type Trade } from "../../model";
import { ConnectionError, parseJson, problemOfStatus, providerGet } from "../http";
import type { Adapter, Page, Secrets } from "./types";

/**
 * Bit2Me: monedero, Pro y Earn. Documentación oficial: https://api.bit2me.com/docs/guides/authentication,
 * https://api.bit2me.com/docs/guides/errors, https://api.bit2me.com/docs/wallet/api-reference/wallet/v3/wallet/transaction/get,
 * https://api.bit2me.com/docs/wallet/api-reference/wallet/v1/wallet/pocket/get,
 * https://api.bit2me.com/docs/pro/api-reference/trading/v1/trading/trade/get,
 * https://api.bit2me.com/docs/pro/api-reference/funding/v1/trading/wallet/balance/get,
 * https://api.bit2me.com/docs/earn/api-reference/wallets/v2/earn/wallets/get y
 * https://api.bit2me.com/docs/earn/api-reference/deposits-and-withdrawals/v1/earn/wallets/walletid/movements/get.
 * La API no dice qué permisos tiene la clave.
 */

const WALLET_PAGE = 100;
const TRADE_PAGE = 50;
/** Con más no se puede seguir pidiendo operaciones de Pro, y tampoco caben. */
const MAX_OFFSET = 20_000;
/** Bit2Me abrió en 2014. */
const FIRST_DAY = "2014-01-01";

/** Firma: HMAC-SHA512 en base64 del SHA-256 de "hora:ruta con su consulta". */
export const signBit2me = (secret: string, nonce: number, path: string): string =>
  createHmac("sha512", secret).update(createHash("sha256").update(`${nonce}:${path}`).digest()).digest("base64");

async function get(secrets: Secrets, path: string): Promise<unknown> {
  const nonce = Date.now();
  const { status, body, headers } = await providerGet("bit2me", path, { "x-api-key": secrets.key, "x-nonce": String(nonce), "api-signature": signBit2me(secrets.secret, nonce, path) });
  if (status === 200) return parseJson(body);
  const problem = problemOfStatus(status);
  const wait = Number(headers.get("retry-after"));
  throw new ConnectionError(problem, problem === "busy" ? (Number.isFinite(wait) && wait > 0 ? wait * 1_000 : 20_000) : 0);
}

const rowsOf = (json: unknown): unknown[] => {
  if (!isRecord(json) || !Array.isArray(json.data)) throw new ConnectionError("format");
  return json.data;
};

const OPERATIONS = ["purchase", "sell", "swap"] as const;
type Operation = (typeof OPERATIONS)[number];

type Cursor =
  | { step: Operation; at: string | null; until: string }
  | { step: "pro"; at: number; until: string }
  /** Carteras de Earn que faltan por leer: la primera, desde `at`. */
  | { step: "earn"; wallets: string[]; at: number; until: string };

const seal = (cursor: Cursor) => JSON.stringify(cursor);

/** Una mitad de un movimiento del monedero y lo que valía en euros. */
function legOf(raw: unknown): { coins: Coins; euros: number | null; rate: number | null } | null {
  if (!isRecord(raw)) return null;
  const currency = str(raw.currency)?.toUpperCase();
  const amount = num(raw.amount);
  if (!currency || !amount) return null;
  const pair = isRecord(raw.rate) && isRecord(raw.rate.pair) ? raw.rate.pair : {};
  const rate = isRecord(raw.rate) && pair.base === currency && pair.quote === "EUR" ? num(raw.rate.value) : null;
  return { coins: { currency, amount: Math.abs(amount) }, rate, euros: rate === null ? null : Math.abs(amount) * rate };
}

function walletTrades(raw: unknown): Trade[] | "skipped" {
  if (!isRecord(raw)) return "skipped";
  const id = str(raw.id);
  const date = dayOf(str(raw.completedAt) ?? raw.date);
  const origin = legOf(raw.origin);
  const destination = legOf(raw.destination);
  if (!id || !date || !origin || !destination) return "skipped";
  const sentMoney = isFiat(origin.coins.currency);
  const receivedMoney = isFiat(destination.coins.currency);
  if (!sentMoney && !receivedMoney) {
    // Lo que se recibe vale lo que se entrega menos la comisión: es el importe de las dos mitades.
    const value = destination.euros ?? origin.euros;
    return exchangeTrades({ ref: id, date, at: timeOf(str(raw.completedAt) ?? raw.date), sent: origin.coins, received: destination.coins }).map((t) => (value === null ? t : { ...t, amount: value, currency: "EUR" }));
  }
  const [money, asset] = sentMoney ? [origin, destination] : [destination, origin];
  const euros = money.coins.currency === "EUR" ? asset.euros : null;
  const fee = euros === null ? 0 : Math.max(0, sentMoney ? money.coins.amount - euros : euros - money.coins.amount);
  return exchangeTrades({ ref: id, date, at: timeOf(str(raw.completedAt) ?? raw.date), sent: origin.coins, received: destination.coins }).map((t) => ({ ...t, fee, price: euros === null ? null : asset.rate }));
}

function proTrades(raw: unknown): Trade[] | "skipped" {
  if (!isRecord(raw)) return "skipped";
  const id = str(raw.id);
  const date = dayOf(raw.createdAt);
  const asset = { currency: str(raw.amountCurrency)?.toUpperCase() ?? "", amount: num(raw.amount) ?? 0 };
  const paid = { currency: str(raw.priceCurrency)?.toUpperCase() ?? "", amount: num(raw.cost) ?? 0 };
  if (!id || !date || !asset.currency || !asset.amount || !paid.currency || !paid.amount) return "skipped";
  const fee = { currency: str(raw.feeCurrency)?.toUpperCase() ?? "", amount: num(raw.feeAmount) ?? 0 };
  return exchangeTrades({ ref: `pro:${id}`, date, at: timeOf(raw.createdAt), ...(raw.side === "sell" ? { sent: asset, received: paid } : { sent: paid, received: asset }), fee, price: num(raw.price) });
}

function rewardTrades(raw: unknown): Trade[] {
  // Los depósitos y las retiradas de Earn solo cambian las monedas de sitio.
  if (!isRecord(raw) || raw.type !== "reward" || !isRecord(raw.amount)) return [];
  const id = str(raw.movementId);
  const date = dayOf(raw.createdAt);
  const currency = str(raw.amount.currency)?.toUpperCase();
  const gross = num(raw.amount.value);
  const net = (isRecord(raw.netAmount) ? num(raw.netAmount.value) : null) ?? gross;
  if (!id || !date || !currency || !gross || !net) return [];
  const converted = isRecord(raw.convertedAmount) ? raw.convertedAmount : {};
  const value = num(converted.value);
  const money = str(converted.currency)?.toUpperCase();
  const priced = value !== null && money && isFiat(money) ? { amount: (value * net) / gross, currency: money } : {};
  return exchangeTrades({ ref: `earn:${id}`, date, sent: null, received: { currency, amount: net } }).map((t) => ({ ...t, ...priced }));
}

const page = (read: (Trade[] | "skipped")[], cursor: Cursor | null): Page => {
  const entries = read.flatMap((r) => (r === "skipped" ? [] : r));
  return {
    instruments: [...new Set(entries.map((e) => e.key))].map(coin),
    entries,
    holdings: null,
    skipped: read.filter((r) => r === "skipped").length,
    cursor: cursor && seal(cursor),
  };
};

async function earnWallets(secrets: Secrets): Promise<{ id: string; currency: string; balance: number }[]> {
  const rows = rowsOf(await get(secrets, "/v2/earn/wallets?limit=100"));
  return rows.flatMap((row) => {
    const id = isRecord(row) ? str(row.walletId) : null;
    const currency = isRecord(row) ? str(row.currency)?.toUpperCase() : null;
    return isRecord(row) && id && currency ? [{ id, currency, balance: num(row.balance) ?? 0 }] : [];
  });
}

async function readBalances(secrets: Secrets): Promise<Page> {
  const pockets = await get(secrets, "/v1/wallet/pocket");
  const pro = await get(secrets, "/v1/trading/wallet/balance");
  if (!Array.isArray(pockets) || !Array.isArray(pro)) throw new ConnectionError("format");
  const units = new Map<string, number>();
  const add = (currency: string | null | undefined, amount: number) => {
    const code = currency?.toUpperCase();
    if (code && !isFiat(code)) units.set(code, (units.get(code) ?? 0) + amount);
  };
  for (const row of [...pockets, ...pro]) if (isRecord(row)) add(str(row.currency), (num(row.balance) ?? 0) + (num(row.blockedBalance) ?? 0));
  for (const wallet of await earnWallets(secrets)) add(wallet.currency, wallet.balance);
  const holdings = [...units].filter(([, amount]) => amount > 0).map(([key, amount]): Holding => ({ key, units: amount, cost: null, price: null }));
  return { ...emptyReading(), instruments: holdings.map((h) => coin(h.key)), holdings, cursor: seal({ step: "purchase", at: null, until: new Date().toISOString() }) };
}

async function readWallet(secrets: Secrets, { step, at, until }: Extract<Cursor, { step: Operation }>, since: string | null): Promise<Page> {
  const query = new URLSearchParams({ operation: step, limit: String(WALLET_PAGE), ...(at ? { cursor: at } : {}) });
  const json = await get(secrets, `/v3/wallet/transaction?${query}`);
  const rows = rowsOf(json);
  const info = isRecord(json) && isRecord(json.pageInfo) ? json.pageInfo : {};
  const read = rows.map(walletTrades);
  const last = rows.at(-1);
  const lastDay = isRecord(last) ? dayOf(last.date) : null;
  // De la más nueva a la más antigua: antes de `since` ya se leyó todo.
  const more = info.hasNextPage === true && !(since && lastDay && lastDay < since) ? str(info.endCursor) : null;
  if (more) return page(read, { step, at: more, until });
  const following = OPERATIONS[OPERATIONS.indexOf(step) + 1];
  return page(read, following ? { step: following, at: null, until } : { step: "pro", at: 0, until });
}

async function readPro(secrets: Secrets, { at, until }: Extract<Cursor, { step: "pro" }>, since: string | null): Promise<Page> {
  const query = new URLSearchParams({ startTime: `${since ?? FIRST_DAY}T00:00:00.000Z`, endTime: until, sort: "createdAt", direction: "asc", limit: String(TRADE_PAGE), offset: String(at), amountFormat: "string" });
  const json = await get(secrets, `/v1/trading/trade?${query}`);
  const rows = rowsOf(json);
  const next = at + rows.length;
  const total = isRecord(json) ? (num(json.total) ?? next) : next;
  if (total > MAX_OFFSET) throw new ConnectionError("full");
  if (rows.length > 0 && next < total) return page(rows.map(proTrades), { step: "pro", at: next, until });
  const wallets = (await earnWallets(secrets)).map((w) => w.id);
  return page(rows.map(proTrades), wallets.length > 0 ? { step: "earn", wallets, at: 0, until } : null);
}

async function readEarn(secrets: Secrets, { wallets, at, until }: Extract<Cursor, { step: "earn" }>, since: string | null): Promise<Page> {
  const [wallet, ...rest] = wallets;
  const query = new URLSearchParams({ userCurrency: "EUR", from: `${since ?? FIRST_DAY}T00:00:00.000Z`, to: until, sortDirection: "ascending", limit: String(WALLET_PAGE), offset: String(at) });
  const rows = rowsOf(await get(secrets, `/v1/earn/wallets/${encodeURIComponent(wallet)}/movements?${query}`));
  const read = rows.map(rewardTrades);
  if (rows.length === WALLET_PAGE) return page(read, { step: "earn", wallets, at: at + rows.length, until });
  return page(read, rest.length > 0 ? { step: "earn", wallets: rest, at: 0, until } : null);
}

export const bit2me: Adapter = {
  async check(secrets) {
    await get(secrets, "/v1/wallet/pocket");
    await get(secrets, "/v1/trading/wallet/balance");
  },
  async next(secrets, sealed, since) {
    if (sealed === null) return readBalances(secrets);
    const cursor = JSON.parse(sealed) as Cursor;
    if (cursor.step === "pro") return readPro(secrets, cursor, since);
    if (cursor.step === "earn") return readEarn(secrets, cursor, since);
    return readWallet(secrets, cursor, since);
  },
};
