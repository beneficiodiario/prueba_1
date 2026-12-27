/**
 * Compras y ventas de un solo valor, escritas o pegadas, y su resultado por FIFO. El reparto en lotes lo
 * hace `runFifo`; aquí se leen los datos y se aplica la norma de recompra tal como la explica el Manual
 * práctico de Renta 2025. Puro.
 */

import type { CalcOp } from "@/features/investments/calc";
import { runFifo, type FifoSale } from "@/features/investor/fifo";
import { parseDate } from "@/features/transactions/import/values";
import { addDays, addMonths, isISODate, type ISODate } from "@/lib/dates";
import { foldText } from "@/lib/fold";
import type { Lang } from "@/lib/i18n";
import { parseAmountToCents } from "@/lib/money";
import { parseUnits } from "./numbers";

export type TradeSide = CalcOp["side"];

/** Una fila del formulario, tal como está escrita. */
export interface TradeDraft {
  id: string;
  date: string;
  side: TradeSide;
  units: string;
  /** Importe de la operación sin la comisión. */
  amountCents: number | null;
  feeCents: number | null;
}

export const MAX_TRADES = 200;

export type TradeField = "date" | "units" | "amount" | "fee";
export type TradeProblem = "missing" | "invalid" | "ambiguous" | "fee-too-high";
export type TradeErrors = Partial<Record<TradeField, TradeProblem>>;

const isBlank = (row: TradeDraft): boolean => !row.date && !row.units.trim() && row.amountCents === null && row.feeCents === null;

/** Filas completas listas para calcular y, por id, lo que hay que corregir en las demás. Las vacías no cuentan. */
export function readTrades(rows: readonly TradeDraft[], lang: Lang): { ops: CalcOp[]; errors: Map<string, TradeErrors> } {
  const ops: CalcOp[] = [];
  const errors = new Map<string, TradeErrors>();
  for (const row of rows) {
    if (isBlank(row)) continue;
    const found: TradeErrors = {};
    if (!row.date) found.date = "missing";
    else if (!isISODate(row.date) || row.date < "1970-01-01") found.date = "invalid";
    const units = parseUnits(row.units, lang);
    if (!row.units.trim()) found.units = "missing";
    else if (units === "ambiguous") found.units = "ambiguous";
    else if (units === null) found.units = "invalid";
    if (row.amountCents === null) found.amount = "missing";
    const fee = row.feeCents ?? 0;
    if (row.side === "sell" && row.amountCents !== null && fee > row.amountCents) found.fee = "fee-too-high";
    if (Object.keys(found).length > 0 || typeof units !== "number" || row.amountCents === null) {
      errors.set(row.id, found);
      continue;
    }
    // Las comisiones suman al coste de la compra y restan del importe de la venta (art. 35 de la Ley del IRPF).
    const baseAmountCents = row.side === "buy" ? row.amountCents + fee : row.amountCents - fee;
    ops.push({ id: row.id, side: row.side, date: row.date, amountCents: row.amountCents, currency: "EUR", units, unitPrice: row.amountCents / 100 / units, fxRate: 1, feeCents: fee, baseAmountCents });
  }
  return { ops, errors };
}

const SIDES: Record<TradeSide, readonly string[]> = {
  buy: ["compra", "comprar", "c", "buy", "bought", "b"],
  sell: ["venta", "vender", "v", "sell", "sold", "s"],
};

const readSide = (text: string): TradeSide | null => {
  const word = foldText(text).trim();
  return SIDES.buy.includes(word) ? "buy" : SIDES.sell.includes(word) ? "sell" : null;
};

export type PasteProblem = "columns" | "date" | "side" | "units" | "ambiguous" | "amount" | "fee";

export interface PastedTrades {
  trades: Omit<TradeDraft, "id">[];
  /** Línea del texto (desde 1) y qué no se entiende de ella. */
  problems: { line: number; problem: PasteProblem }[];
}

/** Tabuladores (hoja de cálculo), punto y coma (CSV) o espacios. La coma no vale: se confunde con el decimal. */
function cells(line: string): string[] {
  const parts = line.includes("\t") ? line.split("\t") : line.includes(";") ? line.split(";") : line.trim().split(/\s+/);
  const trimmed = parts.map((cell) => cell.trim().replace(/^"(.*)"$/, "$1"));
  while (trimmed.length > 0 && trimmed[trimmed.length - 1] === "") trimmed.pop();
  return trimmed;
}

/** Lee «fecha, compra o venta, unidades, importe, comisión», una operación por línea. La comisión puede faltar. */
export function parsePastedTrades(text: string, lang: Lang): PastedTrades {
  const trades: PastedTrades["trades"] = [];
  const problems: PastedTrades["problems"] = [];
  text.split(/\r\n|\r|\n/).forEach((raw, index) => {
    // Vacía, o la fila de títulos de la hoja.
    if (!raw.trim() || (trades.length === 0 && problems.length === 0 && !/\d/.test(raw))) return;
    const fail = (problem: PasteProblem) => problems.push({ line: index + 1, problem });
    const row = cells(raw);
    if (row.length < 4 || row.length > 5) return fail("columns");
    const [dateText, sideText, units, amountText, feeText = ""] = row;
    const date = parseDate(dateText, /^\d{4}/.test(dateText) ? "ymd" : "dmy");
    if (!date) return fail("date");
    const side = readSide(sideText);
    if (!side) return fail("side");
    const parsedUnits = parseUnits(units.replace(/^[-−]/, ""), lang);
    if (typeof parsedUnits !== "number") return fail(parsedUnits ?? "units");
    // Muchos extractos ponen el signo: compra o venta ya lo dice la segunda columna.
    const amount = parseAmountToCents(amountText);
    if (amount === null) return fail("amount");
    const fee = feeText ? parseAmountToCents(feeText) : null;
    if (feeText && fee === null) return fail("fee");
    trades.push({ date, side, units: units.replace(/^[-−]/, ""), amountCents: Math.abs(amount), feeCents: fee === null ? null : Math.abs(fee) });
  });
  return { trades, problems };
}

/** `listed`: cotiza en un mercado regulado de la UE. `unlisted`: otros valores. `crypto`: criptomonedas. */
export type HoldingKind = "listed" | "unlisted" | "crypto";

export interface Rebuy {
  /** Unidades recompradas que seguían en cartera al acabar el año, sin pasar de las vendidas. */
  units: number;
  /** Si no hay recompra y el plazo sigue abierto, hasta cuándo comprar lo mismo tendría ese efecto. */
  openUntil: ISODate | null;
}

/** Meses del plazo de cada tipo y si también se miran las compras de antes de vender (art. 33.5, letras e, f y g). */
export const REBUY_WINDOW: Record<HoldingKind, { months: number; before: boolean }> = {
  listed: { months: 2, before: true },
  unlisted: { months: 12, before: true },
  crypto: { months: 12, before: false },
};

const total = (lots: readonly { units: number }[]): number => lots.reduce((sum, lot) => sum + lot.units, 0);

/**
 * Norma de recompra sobre una venta con pérdida. Con valores cotizados no se aplica si en los dos meses
 * anteriores solo hubo una compra y antes no se tenía ninguno: se vende parte de lo que se acaba de comprar.
 */
export function checkRebuyWindow(kind: HoldingKind, sale: FifoSale, ops: readonly CalcOp[], today: ISODate): Rebuy {
  if (sale.gainCents >= 0) return { units: 0, openUntil: null };
  const { months, before } = REBUY_WINDOW[kind];
  const from = addMonths(sale.date, -months);
  const to = addMonths(sale.date, months);
  const buys = ops.filter((op) => op.side === "buy" && op.date >= from && op.date <= to);
  const earlier = before ? buys.filter((op) => op.date <= sale.date) : [];
  const later = buys.filter((op) => op.date > sale.date);
  const firstPosition = kind === "listed" && earlier.length === 1 && runFifo(ops.filter((op) => op.date <= addDays(from, -1))).open.length === 0;
  const counted = new Set([...(firstPosition ? [] : earlier), ...later].map((op) => op.id));
  // Lo recomprado ya en enero se añade sin las ventas de ese año: al acabar el ejercicio seguía sin vender.
  const yearEnd = `${sale.date.slice(0, 4)}-12-31`;
  const { open } = runFifo(ops.filter((op) => op.date <= yearEnd || counted.has(op.id)));
  const units = Math.min(sale.units, total(open.filter((lot) => counted.has(lot.buyId))));
  return { units, openUntil: units === 0 && to >= today ? to : null };
}

export interface TradeYear {
  year: string;
  gainCents: number;
  sales: (FifoSale & { rebuy: Rebuy })[];
}

/** Ventas agrupadas por año, del más reciente al más antiguo, y lo que queda sin vender. */
export function fifoReport(ops: readonly CalcOp[], kind: HoldingKind, today: ISODate) {
  const { sales, open } = runFifo(ops);
  const years = new Map<string, TradeYear>();
  for (const sale of sales) {
    const year = sale.date.slice(0, 4);
    const group = years.get(year) ?? { year, gainCents: 0, sales: [] };
    group.gainCents += sale.gainCents;
    group.sales.push({ ...sale, rebuy: checkRebuyWindow(kind, sale, ops, today) });
    years.set(year, group);
  }
  return {
    years: [...years.values()].reverse(),
    openUnits: total(open),
    openCostCents: open.reduce((sum, lot) => sum + lot.costCents, 0),
  };
}
