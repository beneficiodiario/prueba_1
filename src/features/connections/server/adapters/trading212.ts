import "server-only";
import { isRecord, num, str } from "@/server/market/http";
import { dayOf, emptyReading, isinOf, securityKey, settleFee, splitTax, timeOf, type Entry, type Holding, type Instrument } from "../../model";
import { ConnectionError, parseJson, problemOfStatus, providerGet } from "../http";
import type { Adapter, Page, Secrets } from "./types";

/**
 * Trading 212, cuentas Invest y Stocks ISA. Documentación oficial (API v0, en beta): https://docs.trading212.com/api
 * Acceso con clave y secreto en Basic. La API no dice qué permisos tiene la clave: si le falta alguno de lectura
 * responde 403, y no hay forma de saber si puede operar sin intentarlo.
 */

const ACCOUNT = "/api/v0/equity/account/summary";
const POSITIONS = "/api/v0/equity/positions";
const HISTORY = {
  orders: "/api/v0/equity/history/orders",
  dividends: "/api/v0/equity/history/dividends",
  transactions: "/api/v0/equity/history/transactions",
} as const;
type History = keyof typeof HISTORY;
const AFTER: Record<History, History | null> = { orders: "dividends", dividends: "transactions", transactions: null };
const PAGE_SIZE = 50;

/** Intereses del dinero sin invertir y del préstamo de acciones. */
const INTEREST_TYPES = new Set(["INTEREST_ON_FREE_CASH", "LENDING_INTEREST"]);
const CASH: Omit<Instrument, "currency"> = { key: "cash", kind: "cash", symbol: "", isin: null, name: "Trading 212" };

async function get(secrets: Secrets, path: string): Promise<unknown> {
  const credentials = Buffer.from(`${secrets.key}:${secrets.secret}`).toString("base64");
  const { status, body, headers } = await providerGet("trading212", path, { Authorization: `Basic ${credentials}` });
  if (status === 200) return parseJson(body);
  const problem = problemOfStatus(status);
  if (problem !== "busy") throw new ConnectionError(problem);
  // Segundos desde 1970 en los que vuelve a haber peticiones.
  const reset = Number(headers.get("x-ratelimit-reset"));
  throw new ConnectionError("busy", Number.isFinite(reset) && reset > 0 ? Math.max(1_000, reset * 1_000 - Date.now()) : 30_000);
}

function toInstrument(raw: unknown, ticker: string | null): Instrument | null {
  const data = isRecord(raw) ? raw : {};
  const code = str(data.ticker) ?? ticker;
  const isin = isinOf(str(data.isin));
  const currency = str(data.currency);
  if (!code || !currency) return null;
  // "AAPL_US_EQ" → "AAPL".
  const symbol = code.split("_")[0];
  return { key: securityKey(isin ?? code, currency), kind: "security", symbol, isin, name: str(data.name) ?? symbol, currency };
}

function toTrade(raw: unknown): { instrument: Instrument; entry: Entry } | "skipped" | null {
  if (!isRecord(raw) || !isRecord(raw.fill) || !isRecord(raw.order)) return null;
  const { fill, order } = raw;
  // Los splits, las fusiones y los repartos de acciones no son compras ni ventas.
  if (fill.type !== "TRADE") return "skipped";
  const wallet = isRecord(fill.walletImpact) ? fill.walletImpact : {};
  const instrument = toInstrument(order.instrument, str(order.ticker));
  const id = num(fill.id);
  const units = num(fill.quantity);
  const price = num(fill.price);
  const net = num(wallet.netValue);
  const date = dayOf(fill.filledAt);
  const currency = str(wallet.currency) ?? str(order.currency);
  if (!instrument || id === null || !units || price === null || net === null || !date || !currency) return "skipped";

  const side = units < 0 || order.side === "SELL" ? "sell" : "buy";
  const fees = (Array.isArray(wallet.taxes) ? wallet.taxes : []).reduce((sum: number, tax) => sum + (isRecord(tax) && (str(tax.currency) ?? currency) === currency ? Math.abs(num(tax.quantity) ?? 0) : 0), 0);
  const traded = Math.abs(units) * price * (instrument.currency === "GBX" ? 0.01 : 1);
  const rate = num(wallet.fxRate) ?? 1;
  // Tampoco dice en qué sentido va el cambio: es el que se acerca a lo que se movió de verdad.
  const [gross = null] = rate > 0 ? [traded * rate, traded / rate].sort((a, b) => Math.abs(a - Math.abs(net)) - Math.abs(b - Math.abs(net))) : [];
  // Si el importe ya lleva las comisiones tampoco está documentado.
  const settled = settleFee({ side, moved: net, fee: fees, gross });
  return { instrument, entry: { type: "trade", ref: `fill:${id}`, key: instrument.key, side, date, at: timeOf(fill.filledAt), units: Math.abs(units), price, ...settled, currency } };
}

function toDividend(raw: unknown): { instrument: Instrument; entry: Entry } | "skipped" | null {
  if (!isRecord(raw)) return null;
  const instrument = toInstrument(raw.instrument, str(raw.ticker));
  const ref = str(raw.reference);
  const amount = num(raw.amount);
  const date = dayOf(raw.paidOn);
  const currency = str(raw.currency);
  if (!instrument || !ref || amount === null || amount <= 0 || !date || !currency) return "skipped";
  const perShare = num(raw.grossAmountPerShare);
  const units = num(raw.quantity);
  // El bruto llega en la moneda del valor y el neto en la de la cuenta: solo se comparan si son la misma.
  const gross = instrument.currency === currency && perShare !== null && units !== null ? Math.max(amount, perShare * units) : amount;
  const kind = str(raw.type)?.startsWith("INTEREST") ? "interest" : "dividend";
  return { instrument, entry: { type: "income", ref: `dividend:${ref}`, key: instrument.key, kind, date, gross, ...splitTax(instrument.isin, gross - amount), currency } };
}

function toInterest(raw: unknown): { instrument: Instrument; entry: Entry } | null {
  if (!isRecord(raw) || !INTEREST_TYPES.has(str(raw.type) ?? "")) return null;
  const ref = str(raw.reference);
  const amount = num(raw.amount);
  const date = dayOf(raw.dateTime);
  const currency = str(raw.currency);
  if (!ref || amount === null || amount <= 0 || !date || !currency) return null;
  return { instrument: { ...CASH, currency }, entry: { type: "income", ref: `interest:${ref}`, key: CASH.key, kind: "interest", date, gross: amount, originTax: 0, spainTax: 0, currency } };
}

const READERS = { orders: toTrade, dividends: toDividend, transactions: toInterest } as const;

/** De la dirección que da el proveedor solo se toma por dónde seguir: la petición siempre va a la ruta de aquí. */
function nextCursor(nextPagePath: unknown): string | null {
  const path = str(nextPagePath);
  if (!path) return null;
  const query = new URLSearchParams(path.slice(path.indexOf("?") + 1));
  return query.get("cursor");
}

async function readHistory(secrets: Secrets, history: History, cursor: string, since: string | null): Promise<Page> {
  const query = new URLSearchParams({ limit: String(PAGE_SIZE), ...(cursor ? { cursor } : {}) });
  const json = await get(secrets, `${HISTORY[history]}?${query}`);
  if (!isRecord(json) || !Array.isArray(json.items)) throw new ConnectionError("format");
  const read = json.items.map(READERS[history]);
  const found = read.flatMap((r) => (r && r !== "skipped" ? [r] : []));
  const dates = found.map((r) => r.entry.date);
  // De más reciente a más antiguo: en cuanto una página entera es de antes de `since`, lo demás ya se leyó.
  const reachedKnown = since !== null && dates.length > 0 && dates.every((date, i) => date < since && (i === 0 || date <= dates[i - 1]));
  const more = reachedKnown ? null : nextCursor(json.nextPagePath);
  const following = more === null ? AFTER[history] : history;
  return {
    instruments: found.map((r) => r.instrument),
    entries: found.map((r) => r.entry),
    holdings: null,
    skipped: read.filter((r) => r === "skipped").length,
    cursor: following && `${following}|${more ?? ""}`,
  };
}

async function readPositions(secrets: Secrets): Promise<Page> {
  const json = await get(secrets, POSITIONS);
  if (!Array.isArray(json)) throw new ConnectionError("format");
  const read = json.flatMap((raw): { instrument: Instrument; holding: Holding }[] => {
    const instrument = isRecord(raw) ? toInstrument(raw.instrument, null) : null;
    const units = isRecord(raw) ? num(raw.quantity) : null;
    if (!isRecord(raw) || !instrument || units === null) return [];
    return [{ instrument, holding: { key: instrument.key, units, cost: num(raw.averagePricePaid), price: num(raw.currentPrice) } }];
  });
  return { ...emptyReading(), instruments: read.map((r) => r.instrument), holdings: read.map((r) => r.holding), cursor: "orders|" };
}

export const trading212: Adapter = {
  async check(secrets) {
    await get(secrets, ACCOUNT);
    // Cada una pide un permiso distinto: mejor saberlo al conectar que a mitad de la lectura.
    await get(secrets, POSITIONS);
    for (const path of Object.values(HISTORY)) await get(secrets, `${path}?limit=1`);
  },
  next(secrets, cursor, since) {
    if (cursor === null) return readPositions(secrets);
    const [history, position = ""] = cursor.split("|");
    if (!Object.hasOwn(HISTORY, history)) throw new ConnectionError("format");
    return readHistory(secrets, history as History, position, since);
  },
};
