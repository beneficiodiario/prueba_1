import { isISODate } from "@/lib/dates";
import { coin, dayOf, emptyReading, exchangeTrades, type Coins } from "../model";
import { cell, column, decimal, numbered, tableWith, title, utc, type FileReader } from "./table";

/**
 * Historial de Bitvavo en CSV. No publica las columnas: salen de los archivos de prueba de
 * https://github.com/dickwolff/Export-To-Ghostfolio (samples/bitvavo-export.csv) y
 * https://github.com/VibeNL/GhostfolioSidekick (Parsers.UnitTests/TestFiles/Bitvavo).
 */

const DONE = new Set(["completed", "distributed"]);
const TRADES = new Set(["buy", "sell", "convert_buy", "convert_sell"]);
const REWARDS = new Set(["staking", "fixed_staking", "affiliate", "rebate", "distribution", "campaign_new_user_incentive"]);
const MOVES = new Set(["deposit", "withdrawal", "withdrawal_cancelled", "internal_transfer", "transfer", "external_transferred_funds"]);

export const bitvavoFile: FileReader = (records) => {
  const table = tableWith(records, ["date", "time", "type", "currency", "amount", "received / paid currency", "received / paid amount", "transaction id"]);
  if (!table) return null;
  const at = {
    zone: column(table, "timezone"),
    date: column(table, "date"),
    time: column(table, "time"),
    type: column(table, "type"),
    currency: column(table, "currency"),
    amount: column(table, "amount"),
    quote: column(table, "quote currency"),
    price: column(table, "quote price"),
    paidIn: column(table, "received / paid currency"),
    paid: column(table, "received / paid amount"),
    feeIn: column(table, "fee currency"),
    fee: column(table, "fee amount"),
    status: column(table, "status"),
    id: column(table, "transaction id"),
  };
  const unique = numbered();
  const reading = emptyReading();
  for (const row of table.rows) {
    const type = title(cell(row, at.type)).replaceAll(" ", "_");
    const status = title(cell(row, at.status));
    if (!type || MOVES.has(type) || (status && !DONE.has(status))) continue;
    const coins = (currency: number, amount: number): Coins | null => {
      const code = cell(row, currency).toUpperCase();
      const value = decimal(cell(row, amount));
      return /^[A-Z0-9]{1,15}$/.test(code) && value ? { currency: code, amount: Math.abs(value) } : null;
    };
    const local = cell(row, at.date);
    const when = utc(`${local}T${cell(row, at.time)}`);
    // La hora es la de la zona de la primera columna; casi siempre la de Ámsterdam, que es la de Madrid.
    const date = when && title(cell(row, at.zone)) === "utc" ? dayOf(when.getTime()) : isISODate(local) ? local : null;
    const mine = coins(at.currency, at.amount);
    const other = coins(at.paidIn, at.paid);
    const id = cell(row, at.id);
    if (!date || !mine || !id || !(REWARDS.has(type) || (TRADES.has(type) && other))) {
      reading.skipped += 1;
      continue;
    }
    const selling = type.endsWith("sell");
    const trades = exchangeTrades({
      ref: unique(id),
      date,
      ...(when ? { at: when.getTime() } : {}),
      sent: REWARDS.has(type) ? null : selling ? mine : other,
      received: REWARDS.has(type) || !selling ? mine : other,
      fee: coins(at.feeIn, at.fee),
      price: other && cell(row, at.quote).toUpperCase() === other.currency ? decimal(cell(row, at.price)) : null,
    });
    reading.entries.push(...trades);
    reading.instruments.push(...trades.map((t) => coin(t.key)));
  }
  return { broker: "bitvavo", source: "file-bitvavo", reading };
};
