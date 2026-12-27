import type { FileRecord } from "@/features/transactions/import/csv";
import { isISODate } from "@/lib/dates";
import { emptyReading, isinOf, securityKey, splitTax, type Income, type Instrument } from "../model";
import { cell, column, numbered, tableWith, title, type FileReader, type Table } from "./table";

/**
 * Los dos archivos de DEGIRO, en español y en inglés: «Transacciones» (compras y ventas) y «Estado de cuenta» (dividendos e
 * intereses). No publica las columnas: salen de los archivos de prueba de
 * https://github.com/coitelo-progresivo/open-renta (packages/tax-engine, capital-gains/__fixtures__),
 * https://github.com/mxmhos/degiro y https://github.com/VibeNL/GhostfolioSidekick (TestFiles/DeGiro).
 * Varias columnas no tienen nombre: llevan la moneda o el importe de la que tienen a la izquierda.
 */

/** El decimal no depende del idioma: lo dicen los precios, que siempre lo llevan. */
function decimalMark(table: Table, columns: readonly number[]): "," | "." {
  let commas = 0;
  let points = 0;
  for (const row of table.rows) {
    for (const index of columns) {
      const last = /[.,](?=\d*$)/.exec(cell(row, index))?.[0];
      if (last === ",") commas += 1;
      else if (last === ".") points += 1;
    }
  }
  return commas > points ? "," : ".";
}

function reader(mark: "," | ".") {
  const thousands = mark === "," ? /[.\s]/g : /[,\s]/g;
  return (text: string): number | null => {
    const plain = text.replace(thousands, "").replace(",", ".");
    return /^[+-]?\d+(\.\d+)?$/.test(plain) ? Number(plain) : null;
  };
}

/** "16-03-2026" (o con barras, en Excel) → "2026-03-16". */
function dateOf(text: string): string | null {
  const [, day, month, year] = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/.exec(text) ?? [];
  const date = year ? `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}` : "";
  return isISODate(date) ? date : null;
}

const timeAt = (date: string, time: string) => (/^\d{2}:\d{2}$/.test(time) ? Date.parse(`${date}T${time}:00Z`) : undefined);
const currencyCode = (text: string) => (/^[A-Z]{3}$/i.test(text) ? text.toUpperCase() : null);

function instrumentOf(row: FileRecord, product: number, isinAt: number, currency: string): Instrument | null {
  const isin = isinOf(cell(row, isinAt));
  return isin ? { key: securityKey(isin, currency), kind: "security", symbol: isin, isin, name: cell(row, product) || isin, currency } : null;
}

/** Lo que se separan unidades × precio y el valor que da el archivo, por redondeos. */
const MAX_GAP = 0.02;

const degiroTrades: FileReader = (records) => {
  const table = tableWith(records, ["fecha", "producto", "isin", "numero", "precio", "valor local"]) ?? tableWith(records, ["date", "product", "isin", "quantity", "price", "local value"]);
  if (!table) return null;
  const at = {
    date: column(table, "fecha", "date"),
    time: column(table, "hora", "time"),
    product: column(table, "producto", "product"),
    isin: column(table, "isin"),
    units: column(table, "numero", "quantity"),
    price: column(table, "precio", "price"),
    local: column(table, "valor local", "local value"),
    auto: column(table, /^(comision autofx|autofx fee)/),
    costs: column(table, /^(costes de transaccion|transaction)/),
    total: column(table, /^total( [a-z]{3})?$/),
  };
  if (at.total < 0) return null;
  const number = reader(decimalMark(table, [at.price, at.local, at.total]));
  const named = currencyCode(table.titles[at.total].slice("total ".length));
  const unique = numbered();
  const reading = emptyReading();
  for (const row of table.rows) {
    const date = dateOf(cell(row, at.date));
    const quantity = number(cell(row, at.units));
    const price = number(cell(row, at.price));
    const local = number(cell(row, at.local));
    const total = number(cell(row, at.total));
    const quote = currencyCode(cell(row, at.price + 1));
    const currency = named ?? currencyCode(cell(row, at.total + 1));
    const instrument = quote && instrumentOf(row, at.product, at.isin, quote);
    // Si no cuadra es que no se ha leído bien, p. ej. por el separador de miles: mejor fuera que mal.
    const fits = quantity !== null && price !== null && local !== null && Math.abs(Math.abs(quantity * price) - Math.abs(local)) <= Math.max(MAX_GAP * Math.abs(local), 0.02);
    if (!date || !quantity || !fits || total === null || !currency || !instrument) {
      reading.skipped += 1;
      continue;
    }
    const time = cell(row, at.time);
    const moment = timeAt(date, time);
    reading.instruments.push(instrument);
    reading.entries.push({
      type: "trade",
      // El id de la orden se repite en cada parte ejecutada, y en unos archivos falta.
      ref: `trade:${unique([date, time, instrument.isin, quantity, price, total].join(":"))}`,
      key: instrument.key,
      side: quantity < 0 ? "sell" : "buy",
      date,
      ...(moment === undefined ? {} : { at: moment }),
      units: Math.abs(quantity),
      price,
      amount: Math.abs(total),
      fee: Math.abs(number(cell(row, at.auto)) ?? 0) + Math.abs(number(cell(row, at.costs)) ?? 0),
      currency,
    });
  }
  return { broker: "degiro", source: "file-degiro", reading, part: "trades" };
};

const DIVIDEND_RE = /^(dividendo|dividend)$/;
const TAX_RE = /^(retencion del dividendo|dividend tax)$/;
const INTEREST_RE = /^(interes|interest|flatex interest income)$/;
const CASH: Omit<Instrument, "currency"> = { key: "cash", kind: "cash", symbol: "", isin: null, name: "DEGIRO" };

const degiroAccount: FileReader = (records) => {
  const table = tableWith(records, ["fecha", "producto", "isin", "descripcion", "variacion", "saldo"]) ?? tableWith(records, ["date", "product", "isin", "description", "change", "balance"]);
  if (!table) return null;
  const at = {
    date: column(table, "fecha", "date"),
    product: column(table, "producto", "product"),
    isin: column(table, "isin"),
    description: column(table, "descripcion", "description"),
    change: column(table, "variacion", "change"),
  };
  const number = reader(decimalMark(table, [at.change + 1, at.change + 3]));
  const reading = emptyReading();
  const incomes = new Map<string, { instrument: Instrument; date: string; kind: Income["kind"]; gross: number; tax: number }>();
  for (const row of table.rows) {
    const what = title(cell(row, at.description));
    const interest = INTEREST_RE.test(what);
    const tax = TAX_RE.test(what);
    if (!interest && !tax && !DIVIDEND_RE.test(what)) continue;
    const date = dateOf(cell(row, at.date));
    // Al revés que en «Transacciones»: la columna con nombre lleva la moneda, y la siguiente, el importe.
    const currency = currencyCode(cell(row, at.change));
    const amount = number(cell(row, at.change + 1));
    const instrument = currency && (interest ? { ...CASH, currency } : instrumentOf(row, at.product, at.isin, currency));
    if (!date || !instrument || amount === null) {
      reading.skipped += 1;
      continue;
    }
    const id = `${instrument.key}:${currency}:${date}`;
    const group = incomes.get(id) ?? { instrument, date, kind: interest ? "interest" : "dividend", gross: 0, tax: 0 };
    if (tax) group.tax -= amount;
    else group.gross += amount;
    incomes.set(id, group);
  }
  for (const [id, { instrument, date, kind, gross, tax }] of incomes) {
    if (!(gross > 0)) continue;
    reading.instruments.push(instrument);
    reading.entries.push({ type: "income", ref: `income:${id}`, key: instrument.key, kind, date, gross, ...splitTax(instrument.isin, Math.min(Math.max(tax, 0), gross)), currency: instrument.currency });
  }
  return { broker: "degiro", source: "file-degiro", reading, part: "income" };
};

export const degiroFile: FileReader = (records) => degiroTrades(records) ?? degiroAccount(records);
