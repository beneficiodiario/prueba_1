import { dayOf, emptyReading, isinOf, securityKey, settleFee, splitTax, type Entry, type Instrument } from "../model";
import { cell, column, decimal, numbered, tableWith, title, utc, type FileReader, type Table } from "./table";

/**
 * Historial de Trading 212 en CSV. El bróker no publica las columnas: salen de los archivos de prueba y los lectores de
 * https://github.com/cgt-calc/capital-gains-calculator (cgt_calc/core/parsers/trading212.py y tests/trading212) y
 * https://github.com/dickwolff/Export-To-Ghostfolio (samples/trading212-export.csv). Las que no se usan no aparecen, y el
 * orden ha ido cambiando.
 */

const CASH: Omit<Instrument, "currency"> = { key: "cash", kind: "cash", symbol: "", isin: null, name: "Trading 212" };

/** "Total" con su moneda en otra columna, o "Total (EUR)" en los archivos antiguos. */
function moneyColumn(table: Table, name: string): { amount: number; currency: number; fixed: string } | null {
  const base = title(name);
  const plain = column(table, base);
  if (plain >= 0) return { amount: plain, currency: column(table, `currency (${base})`), fixed: "" };
  const old = table.titles.findIndex((t) => t.startsWith(`${base} (`) && /\([a-z]{3}\)$/.test(t));
  return old >= 0 ? { amount: old, currency: -1, fixed: table.titles[old].slice(-4, -1).toUpperCase() } : null;
}

const FEES = ["Currency conversion fee", "Transaction fee", "Finra fee", "Stamp duty", "Stamp duty reserve tax", "French transaction tax", "Taxes"];
const TRADE_RE = /\b(buy|sell)$/;
/** Dinero que entra y sale de la cuenta: no es una inversión. */
const MONEY_RE = /^(deposit|withdrawal|card |spending cashback|currency conversion|result adjustment)/;

export const trading212File: FileReader = (records) => {
  const table = tableWith(records, ["action", "ticker", "isin"]);
  const time = table ? column(table, "time (utc)", "time") : -1;
  // En unos países el total va desglosado en bruto y neto.
  const total = table && (moneyColumn(table, "Total") ?? moneyColumn(table, "Net Total") ?? moneyColumn(table, "Gross Total"));
  if (!table || time < 0 || !total) return null;
  const at = { action: column(table, "action"), isin: column(table, "isin"), ticker: column(table, "ticker"), name: column(table, "name"), id: column(table, "id"), units: column(table, "no. of shares"), price: column(table, "price / share"), quote: column(table, "currency (price / share)"), rate: column(table, "exchange rate") };
  const withholding = moneyColumn(table, "Withholding tax");
  const fees = FEES.flatMap((name) => moneyColumn(table, name) ?? []);
  const unique = numbered();
  const reading = emptyReading();

  for (const row of table.rows) {
    const money = (source: typeof total) => ({ amount: decimal(cell(row, source.amount)), currency: source.fixed || cell(row, source.currency).toUpperCase() });
    const action = title(cell(row, at.action));
    if (!action || MONEY_RE.test(action)) continue;
    const when = utc(cell(row, time));
    const date = when && dayOf(when.getTime());
    const paid = money(total);
    const isin = isinOf(cell(row, at.isin));
    const symbol = cell(row, at.ticker);
    const quote = cell(row, at.quote).toUpperCase();
    const units = Math.abs(decimal(cell(row, at.units)) ?? 0);
    const price = decimal(cell(row, at.price));
    const id = cell(row, at.id);
    const add = (instrument: Instrument, entry: Entry) => {
      reading.instruments.push(instrument);
      reading.entries.push(entry);
    };
    if (!when || !date || !paid.amount || !/^[A-Z]{3}$/.test(paid.currency)) {
      reading.skipped += 1;
      continue;
    }
    const amount = Math.abs(paid.amount);
    if (/^(interest on cash|lending interest)/.test(action)) {
      if (paid.amount < 0) continue;
      add({ ...CASH, currency: paid.currency }, { type: "income", ref: `interest:${unique(id || `${when.toISOString()}:${amount}`)}`, key: CASH.key, kind: "interest", date, gross: amount, originTax: 0, spainTax: 0, currency: paid.currency });
      continue;
    }
    const side = TRADE_RE.exec(action)?.[1] as "buy" | "sell" | undefined;
    if (!(isin ?? symbol) || !quote || !units || (!side && !action.startsWith("dividend"))) {
      reading.skipped += 1;
      continue;
    }
    const instrument: Instrument = { key: securityKey(isin ?? symbol, quote), kind: "security", symbol: symbol || (isin ?? ""), isin, name: cell(row, at.name) || symbol, currency: quote };
    if (side) {
      const fee = fees.reduce((sum, source) => {
        const charged = money(source);
        return charged.currency === paid.currency ? sum + Math.abs(charged.amount ?? 0) : sum;
      }, 0);
      // El cambio dice cuánta moneda del valor es una de la cuenta: se divide.
      const rate = decimal(cell(row, at.rate)) ?? (quote === paid.currency ? 1 : null);
      const gross = price !== null && rate ? (units * price * (quote === "GBX" ? 0.01 : 1)) / rate : null;
      const settled = settleFee({ side, moved: amount, fee, gross });
      add(instrument, { type: "trade", ref: `trade:${unique(id || `${when.toISOString()}:${instrument.key}:${side}:${units}`)}`, key: instrument.key, side, date, at: when.getTime(), units, price, ...settled, currency: paid.currency });
      continue;
    }
    if (paid.amount < 0) {
      reading.skipped += 1;
      continue;
    }
    // El total es neto y lo retenido va en la moneda del valor: el cambio sale de lo que se cobró.
    const held = withholding && money(withholding);
    const net = units * (price ?? 0);
    const rate = !held || held.currency === paid.currency ? 1 : held.currency === quote && net > 0 ? amount / net : 0;
    const tax = Math.abs(held?.amount ?? 0) * rate;
    add(instrument, {
      type: "income",
      ref: `dividend:${unique(id || `${when.toISOString()}:${instrument.key}:${amount}`)}`,
      key: instrument.key,
      kind: action.includes("interest") ? "interest" : "dividend",
      date,
      gross: amount + tax,
      ...splitTax(isin, tax),
      currency: paid.currency,
    });
  }
  return { broker: "trading212", source: "file-trading212", reading };
};
