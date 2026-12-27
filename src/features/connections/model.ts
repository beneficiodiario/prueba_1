import { dateInTimeZone, isISODate } from "@/lib/dates";

/** Lo que se lee de un bróker o de su archivo, igual para todos y antes de casarlo con los activos de Velora. Puro. */

/** Un valor tal como lo llama el proveedor. */
export interface Instrument {
  /** Lo identifica dentro del proveedor (`securityKey`; en las criptomonedas, su símbolo). */
  key: string;
  /** "cash": los intereses del dinero sin invertir, que no son de ningún valor. */
  kind: "security" | "fund" | "pension" | "crypto" | "cash";
  symbol: string;
  isin: string | null;
  name: string;
  /** Moneda en la que cotiza, tal como la da el proveedor ("GBX" son peniques). */
  currency: string;
}

export interface Trade {
  type: "trade";
  /** Id del proveedor: el mismo en todas las lecturas. */
  ref: string;
  key: string;
  side: "buy" | "sell";
  date: string;
  /** Momento exacto, si se sabe: ordena las del mismo día. */
  at?: number;
  units: number;
  /** Por unidad, en la moneda del valor. */
  price: number | null;
  /** Dinero pagado (con la comisión) o recibido (ya sin ella). null si llegaron o salieron sin dinero: se valoran a precio de mercado. */
  amount: number | null;
  fee: number;
  /** Moneda del importe y de la comisión. */
  currency: string;
  /** Traspaso entre fondos: sale de uno y entra en otro sin pasar por la persona. */
  transfer?: boolean;
}

export interface Income {
  type: "income";
  ref: string;
  key: string;
  kind: "dividend" | "interest";
  date: string;
  gross: number;
  originTax: number;
  spainTax: number;
  currency: string;
}

export type Entry = Trade | Income;

export interface Holding {
  key: string;
  units: number;
  /** Lo que costó cada unidad y lo que vale ahora, en la moneda del valor. */
  cost: number | null;
  price: number | null;
}

export interface Reading {
  instruments: Instrument[];
  entries: Entry[];
  /** null si el proveedor no dice lo que se tiene. */
  holdings: Holding[] | null;
  /** Operaciones de un tipo que no se puede apuntar. */
  skipped: number;
}

export const emptyReading = (): Reading => ({ instruments: [], entries: [], holdings: null, skipped: 0 });

/** Añade una página a lo ya leído. Un valor repetido se queda con el último nombre que diga algo más que su símbolo. */
export function mergeReading(a: Reading, b: Reading): Reading {
  const instruments = new Map<string, Instrument>();
  for (const i of [...a.instruments, ...b.instruments]) if (i.name !== i.symbol || !instruments.has(i.key)) instruments.set(i.key, i);
  return {
    instruments: [...instruments.values()],
    entries: [...a.entries, ...b.entries],
    holdings: b.holdings ? [...(a.holdings ?? []), ...b.holdings] : a.holdings,
    skipped: a.skipped + b.skipped,
  };
}

/** Milisegundos de una fecha con hora, para ordenar lo del mismo día. */
export function timeOf(value: unknown): number | undefined {
  const time = typeof value === "string" && value.length > 10 ? Date.parse(value) : NaN;
  return Number.isFinite(time) ? time : undefined;
}

/** El día de una fecha con hora ("2026-12-01T23:30:00Z" o milisegundos), en la hora de la aplicación. Sin hora, tal cual. */
export function dayOf(value: unknown): string | null {
  if (typeof value === "string" && isISODate(value)) return value;
  if (typeof value !== "string" && typeof value !== "number") return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? dateInTimeZone(date) : null;
}

const ISIN_RE = /^[A-Z]{2}[A-Z0-9]{9}\d$/;
/** El ISIN en mayúsculas, o null si no lo es. */
export function isinOf(text: string | null | undefined): string | null {
  const isin = (text ?? "").trim().toUpperCase();
  return ISIN_RE.test(isin) ? isin : null;
}

/** Un mismo valor puede cotizar en varias monedas: cada una es un valor aparte, con sus precios. */
export const securityKey = (code: string, currency: string): string => `${code}.${currency}`;

/** Lo retenido va a España o al país de origen según de dónde sea el valor. */
export function splitTax(isin: string | null, tax: number): { originTax: number; spainTax: number } {
  return isin?.startsWith("ES") ? { originTax: 0, spainTax: tax } : { originTax: tax, spainTax: 0 };
}

/** Criptomonedas que valen siempre una unidad de una moneda: comprar con ellas es pagar en esa moneda. */
const PEGGED: Record<string, string> = { USDC: "USD", USDT: "USD", DAI: "USD", EURC: "EUR", EURI: "EUR", EURS: "EUR" };
const FIAT = new Set(["EUR", "USD", "GBP", "CHF"]);
export const isFiat = (code: string): boolean => FIAT.has(code);
export const pegOf = (code: string): string | null => PEGGED[code] ?? null;

/**
 * Importe con comisión y comisión de una compraventa. Hay proveedores que no documentan si el dinero movido ya lleva la
 * comisión: `gross` (unidades × precio, en la misma moneda) dice cuál de las dos cuentas cuadra.
 */
export function settleFee(input: { side: "buy" | "sell"; moved: number; fee: number; gross: number | null }): { amount: number; fee: number } {
  const moved = Math.abs(input.moved);
  const fee = Math.abs(input.fee);
  const signed = input.side === "buy" ? fee : -fee;
  const missing = input.gross !== null && Math.abs(moved - input.gross) < Math.abs(moved - (input.gross + signed));
  return { amount: missing ? moved + signed : moved, fee };
}

export interface Coins {
  currency: string;
  amount: number;
}

export interface Exchange {
  ref: string;
  date: string;
  at?: number;
  sent: Coins | null;
  received: Coins | null;
  fee?: Coins | null;
  /** Precio de una unidad de lo que se compra o se vende, en la moneda con la que se paga. */
  price?: number | null;
}

const COIN_CURRENCY = "EUR";
export const coin = (symbol: string): Instrument => ({ key: symbol, kind: "crypto", symbol, isin: null, name: symbol, currency: COIN_CURRENCY });

/**
 * Un cambio dentro de un exchange, en compras y ventas. Cambiar una criptomoneda por otra es vender la primera y comprar
 * la segunda; recibir sin dar nada (staking, recompensas) es una compra a precio de mercado.
 */
export function exchangeTrades({ ref, date, at, sent, received, fee = null, price = null }: Exchange): Trade[] {
  const money = (coins: Coins | null) => (coins && isFiat(coins.currency) ? coins.currency : null);
  const paidIn = money(sent) ?? (sent && pegOf(sent.currency));
  const cashedIn = money(received) ?? (received && pegOf(received.currency));
  const trade = (side: Trade["side"], coins: Coins, paid: Coins | null): Trade => {
    const units = Math.abs(coins.amount);
    const base = { type: "trade", ref: `${ref}:${side}`, key: coins.currency, side, date, ...(at === undefined ? {} : { at }), units } as const;
    if (!paid) return { ...base, price: null, amount: null, fee: 0, currency: COIN_CURRENCY };
    // Una moneda que vale lo que otra se valora con ella misma: la comisión va en la otra mitad.
    const charged = fee && fee.currency === paid.currency && paid.currency !== coins.currency ? fee.amount : 0;
    const settled = settleFee({ side, moved: paid.amount, fee: charged, gross: price === null ? null : price * units });
    const currency = money(paid) ?? pegOf(paid.currency) ?? paid.currency;
    // El precio va en la moneda del valor (`coin`): pagando en otra, sale del importe.
    return { ...base, price: currency === COIN_CURRENCY ? price : null, ...settled, currency };
  };
  const trades: Trade[] = [];
  if (sent && !money(sent)) trades.push(trade("sell", sent, cashedIn ? received : pegOf(sent.currency) ? { currency: sent.currency, amount: sent.amount } : null));
  if (received && !money(received)) trades.push(trade("buy", received, paidIn ? sent : pegOf(received.currency) ? { currency: received.currency, amount: received.amount } : null));
  return trades.filter((t) => t.units > 0);
}
