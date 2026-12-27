import { coin, dayOf, emptyReading, isinOf, securityKey, splitTax, type Income, type Instrument } from "../model";
import { cell, column, decimal, numbered, tableWith, utc, type FileReader } from "./table";

/**
 * Exportación de movimientos de Trade Republic en CSV. No publica las columnas: salen de los archivos de prueba y el lector
 * de Portfolio Performance, https://github.com/portfolio-performance/portfolio (datatransfer/traderepublic).
 */

const CASH: Instrument = { key: "cash", kind: "cash", symbol: "", isin: null, name: "Trade Republic", currency: "EUR" };
const DIVIDENDS = new Set(["DIVIDEND", "DISTRIBUTION", "DIVIDEND_EQUIVALENT_PAYMENT"]);
const INTERESTS = new Set(["INTEREST_PAYMENT", "INTEREST_PAYMENT_CANCELLED"]);
const SECURITIES = new Set(["STOCK", "FUND"]);
/** No cambian lo que se tiene, o ya lo sabemos por otro lado: los splits salen de la cotización. */
const NEUTRAL = new Set(["SPLIT", "MIGRATION", "EARNINGS", "PRE_DETERMINED_TAX_BASE", "TAX_OPTIMIZATION", "TAX"]);

export const tradeRepublicFile: FileReader = (records) => {
  const table = tableWith(records, ["datetime", "date", "category", "type", "symbol", "shares", "amount", "currency", "transaction_id"]);
  if (!table) return null;
  const names = ["datetime", "date", "category", "type", "asset_class", "name", "symbol", "shares", "price", "amount", "fee", "tax", "currency", "transaction_id"] as const;
  const at = Object.fromEntries(names.map((name) => [name, column(table, name)])) as Record<(typeof names)[number], number>;
  const unique = numbered();
  const reading = emptyReading();
  /** Las correcciones llegan como otra fila en negativo: se suman las del mismo valor y día. */
  const incomes = new Map<string, { instrument: Instrument; date: string; kind: Income["kind"]; gross: number; tax: number }>();

  for (const row of table.rows) {
    const text = (name: keyof typeof at) => cell(row, at[name]);
    const number = (name: keyof typeof at) => decimal(text(name)) ?? 0;
    const type = text("type").toUpperCase();
    const kind = text("asset_class").toUpperCase();
    const symbol = text("symbol").toUpperCase();
    const currency = text("currency").toUpperCase();
    const when = utc(text("datetime"));
    const date = when ? dayOf(when.getTime()) : dayOf(text("date"));
    const isin = isinOf(symbol);
    const instrument: Instrument | null =
      kind === "CRYPTO" && /^[A-Z0-9]{1,15}$/.test(symbol)
        ? { ...coin(symbol), name: text("name") || symbol }
        : isin && (SECURITIES.has(kind) || !kind)
          ? { key: securityKey(isin, currency), kind: "security", symbol: isin, isin, name: text("name") || isin, currency }
          : null;

    if (type === "BUY" || type === "SELL") {
      const units = Math.abs(number("shares"));
      if (!instrument || !units || !number("amount") || !date || !text("transaction_id")) {
        reading.skipped += 1;
        continue;
      }
      const side = type === "BUY" ? "buy" : "sell";
      // El importe no lleva la comisión. Al comprar, los impuestos son otro coste; al vender, lo retenido por la ganancia no lo es.
      const moved = number("amount") + number("fee") + (side === "buy" ? number("tax") : 0);
      const fee = Math.abs(number("fee")) + (side === "buy" ? Math.abs(number("tax")) : 0);
      reading.instruments.push(instrument);
      reading.entries.push({
        type: "trade",
        ref: `trade:${unique(text("transaction_id"))}`,
        key: instrument.key,
        side,
        date,
        ...(when ? { at: when.getTime() } : {}),
        units,
        price: decimal(text("price")),
        amount: Math.abs(moved),
        fee,
        currency,
      });
    } else if (DIVIDENDS.has(type) || INTERESTS.has(type)) {
      const interest = INTERESTS.has(type);
      const source = interest ? { ...CASH, currency } : instrument;
      if (!source || !date) {
        reading.skipped += 1;
        continue;
      }
      const id = `${source.key}:${currency}:${date}`;
      const group = incomes.get(id) ?? { instrument: source, date, kind: interest ? "interest" : "dividend", gross: 0, tax: 0 };
      group.gross += number("amount");
      group.tax -= number("tax");
      incomes.set(id, group);
    } else if (text("category").toUpperCase() !== "CASH" && type && !NEUTRAL.has(type)) reading.skipped += 1;
  }

  for (const [id, { instrument, date, kind, gross, tax }] of incomes) {
    if (!(gross > 0)) {
      reading.skipped += 1;
      continue;
    }
    reading.instruments.push(instrument);
    reading.entries.push({ type: "income", ref: `income:${id}`, key: instrument.key, kind, date, gross, ...splitTax(instrument.isin, Math.min(Math.max(tax, 0), gross)), currency: instrument.currency });
  }
  return { broker: "traderepublic", source: "file-traderepublic", reading };
};
