import { emptyReading, isinOf, securityKey, settleFee, splitTax, type Holding, type Income, type Instrument, type Reading, type Trade } from "./model";

/**
 * Informe «Activity Flex Query» de Interactive Brokers en XML: operaciones, movimientos de efectivo y posiciones abiertas.
 * Puro. Qué es cada campo: https://www.ibkrguides.com/reportingreference/reportguide/tradesfq.htm,
 * https://www.ibkrguides.com/reportingreference/reportguide/cash%20transactionsfq.htm y
 * https://www.ibkrguides.com/reportingreference/reportguide/open%20positionsfq.htm
 */

export interface XmlTag {
  name: string;
  attributes: Record<string, string>;
}

const TAG_RE = /<([A-Za-z][\w.]*)((?:\s+[\w:.]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*\/?>/g;
const ATTRIBUTE_RE = /([\w:.]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

const decode = (text: string) =>
  text.replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|(\w+));/gi, (whole, decimal?: string, hex?: string, name?: string) => {
    if (name) return ENTITIES[name] ?? whole;
    const code = decimal ? Number(decimal) : parseInt(hex ?? "", 16);
    return code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });

/** Las etiquetas con sus atributos, que es donde lo pone todo. No resuelve entidades propias ni sigue nada de fuera. */
export function* xmlTags(xml: string): Generator<XmlTag> {
  for (const [, name, attributes] of xml.matchAll(TAG_RE)) {
    yield { name, attributes: Object.fromEntries([...attributes.matchAll(ATTRIBUTE_RE)].map(([, key, a, b]) => [key, decode(a ?? b ?? "")])) };
  }
}

/** El texto de una etiqueta sin atributos: `<Status>Success</Status>` → "Success". */
export function xmlText(xml: string, name: string): string | null {
  const text = new RegExp(`<${name}>([^<]*)</${name}>`).exec(xml)?.[1];
  return text === undefined ? null : decode(text).trim();
}

/** Una fila de cualquier sección, con los nombres de campo del XML. */
export type FlexRow = Record<string, string>;
type Row = FlexRow;

const numberOf = (text: string | undefined): number | null => {
  const value = text ? Number(text.replaceAll(",", "")) : NaN;
  return Number.isFinite(value) ? value : null;
};

/** "20261201;093015", "20261201", "2026-12-01, 09:30:15" → "2026-12-01". Otros formatos se eligen en la plantilla y no se adivinan. */
function dateOf(...texts: (string | undefined)[]): string | null {
  for (const text of texts) {
    const [, year, month, day] = /^(\d{4})-?(\d{2})-?(\d{2})(?!\d)/.exec(text ?? "") ?? [];
    if (year) return `${year}-${month}-${day}`;
  }
  return null;
}

const word = (text: string | undefined) => (text ?? "").toLowerCase().replace(/[^a-z]/g, "");

function instrumentOf(row: Row): Instrument | null {
  const isin = isinOf(row.isin);
  const code = isin ?? (row.conid || row.symbol);
  if (!code || !row.currency) return null;
  const symbol = row.symbol || code;
  return { key: securityKey(code, row.currency), kind: word(row.assetCategory) === "fund" ? "fund" : "security", symbol, isin, name: row.description || symbol, currency: row.currency };
}

/** Acciones, ETF y fondos. Las divisas son cambios de moneda, no inversiones; el resto no se puede apuntar. */
const SUPPORTED = new Set(["stk", "fund", ""]);
const isCurrencyExchange = (row: Row) => word(row.assetCategory) === "cash";

function tradeOf(row: Row): { instrument: Instrument; trade: Trade } | null {
  const instrument = instrumentOf(row);
  const id = row.tradeID || row.transactionID || row.ibExecID || row.ibOrderID;
  const date = dateOf(row.tradeDate, row.dateTime);
  const quantity = numberOf(row.quantity);
  const price = numberOf(row.tradePrice);
  if (!instrument || !id || !date || !quantity || price === null) return null;
  // Manda el signo: una venta anulada llega como «SELL (Ca.)» con unidades en positivo, y deshace la venta.
  const side = quantity < 0 || word(row.buySell) === "sell" ? "sell" : "buy";
  const units = Math.abs(quantity);
  const gross = units * price * (numberOf(row.multiplier) || 1);
  const sameCurrency = !row.ibCommissionCurrency || row.ibCommissionCurrency === row.currency;
  const fee = (sameCurrency ? Math.abs(numberOf(row.ibCommission) ?? 0) : 0) + Math.abs(numberOf(row.taxes) ?? 0);
  const settled = settleFee({ side, moved: numberOf(row.netCash) || gross, fee, gross });
  return { instrument, trade: { type: "trade", ref: `trade:${id}`, key: instrument.key, side, date, units, price, ...settled, currency: row.currency } };
}

export const BROKER_CASH: Omit<Instrument, "currency"> = { key: "cash", kind: "cash", symbol: "", isin: null, name: "Interactive Brokers" };

/** Un dividendo y lo que le retienen llegan en filas aparte, y a veces se corrigen con otras: se suman las del mismo valor y día. */
function incomeOf(rows: readonly Row[]): { instruments: Instrument[]; income: Income[]; skipped: number } {
  const groups = new Map<string, { instrument: Instrument; date: string; kind: Income["kind"]; gross: number; tax: number }>();
  let skipped = 0;
  for (const row of rows) {
    const type = word(row.type);
    const interest = type === "brokerinterestreceived";
    const dividend = type.includes("dividend");
    const tax = type.startsWith("withholdingtax");
    if (type === "bondinterestreceived") skipped += 1;
    if (!interest && !dividend && !tax) continue;
    const amount = numberOf(row.amount);
    const date = dateOf(row.settleDate, row.dateTime, row.reportDate);
    const onCash = interest || (tax && !row.symbol && !row.isin);
    const instrument = onCash && row.currency ? { ...BROKER_CASH, currency: row.currency } : instrumentOf(row);
    if (!instrument || amount === null || !date) {
      skipped += 1;
      continue;
    }
    const id = `${row.accountId ?? ""}:${instrument.key}:${instrument.currency}:${date}`;
    const group = groups.get(id) ?? { instrument, date, kind: onCash ? "interest" : "dividend", gross: 0, tax: 0 };
    if (tax) group.tax -= amount;
    else group.gross += amount;
    groups.set(id, group);
  }
  const paid = [...groups].filter(([, g]) => g.gross > 0);
  return {
    instruments: paid.map(([, g]) => g.instrument),
    income: paid.map(([id, g]): Income => {
      const withheld = Math.min(Math.max(g.tax, 0), g.gross);
      return { type: "income", ref: `cash:${id}`, key: g.instrument.key, kind: g.kind, date: g.date, gross: g.gross, ...splitTax(g.instrument.isin, withheld), currency: g.instrument.currency };
    }),
    skipped,
  };
}

function holdingOf(row: Row): { instrument: Instrument; holding: Holding } | null {
  const instrument = instrumentOf(row);
  const units = numberOf(row.position ?? row.quantity);
  if (!instrument || !units || units < 0) return null;
  return { instrument, holding: { key: instrument.key, units, cost: numberOf(row.costBasisPrice), price: numberOf(row.markPrice) } };
}

/** Solo las filas de un nivel de detalle: la plantilla puede llevar la misma operación en varios. */
function atLevel(rows: readonly Row[], levels: readonly string[]): Row[] {
  for (const level of levels) {
    const found = rows.filter((row) => word(row.levelOfDetail) === level);
    if (found.length > 0) return found;
  }
  return rows.filter((row) => !row.levelOfDetail);
}

export interface FlexRows {
  Trade: Row[];
  CashTransaction: Row[];
  OpenPosition: Row[];
}

/** Null si no es un informe de este tipo o no lleva ninguna de las tres secciones. */
export function parseFlex(xml: string): Reading | null {
  const rows: FlexRows = { Trade: [], CashTransaction: [], OpenPosition: [] };
  const sections = new Set<string>();
  for (const { name, attributes } of xmlTags(xml)) {
    if (name === "Trades" || name === "CashTransactions" || name === "OpenPositions") sections.add(name);
    if (Object.hasOwn(rows, name)) rows[name as keyof FlexRows].push(attributes);
  }
  if (!xml.includes("<FlexQueryResponse") || (sections.size === 0 && Object.values(rows).every((r) => r.length === 0))) return null;
  return readFlexRows(rows, sections.has("OpenPositions"));
}

export function readFlexRows(rows: FlexRows, hasPositions = false): Reading {
  const trades = atLevel(rows.Trade, ["execution", "order"]).filter((row) => !isCurrencyExchange(row));
  const supported = trades.filter((row) => SUPPORTED.has(word(row.assetCategory)));
  const read = supported.map(tradeOf);
  const found = read.flatMap((r) => (r ? [r] : []));
  const cash = incomeOf(atLevel(rows.CashTransaction, ["detail", "summary"]));
  const held = atLevel(rows.OpenPosition, ["summary", "lot"]).filter((row) => SUPPORTED.has(word(row.assetCategory)));
  const holdings = held.flatMap((row) => holdingOf(row) ?? []);
  return {
    ...emptyReading(),
    instruments: [...found.map((r) => r.instrument), ...cash.instruments, ...holdings.map((h) => h.instrument)],
    entries: [...found.map((r) => r.trade), ...cash.income],
    holdings: hasPositions || rows.OpenPosition.length > 0 ? holdings.map((h) => h.holding) : null,
    skipped: trades.length - found.length + cash.skipped,
  };
}
