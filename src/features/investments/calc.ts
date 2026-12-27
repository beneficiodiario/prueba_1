/**
 * Cálculos de inversiones (puros, sin E/S): unidades a partir de un importe,
 * posición por coste medio, valor actual y P&L en la moneda base, totales de
 * cartera, reparto y serie de valor en el tiempo.
 *
 * Convenciones:
 * - Importes guardados en céntimos (unidades menores) de su moneda.
 * - `unitPrice` en la moneda de cotización del activo (quote).
 * - `fxRate` de una operación = unidades de quote por 1 unidad de la moneda de la operación.
 * - `fxToBase` = unidades de la moneda base por 1 unidad de quote (tipo actual o del día).
 */

import { todayISO } from "@/lib/dates";
import { LOCALES, translator, type Lang } from "@/lib/i18n";
import { fromCents, toCents } from "@/lib/money";
import { addDaysISO, diffDaysISO, lastOnOrBefore } from "@/server/market/util";
import type { PricePoint, SplitEvent } from "@/server/market/types";

export type OpSide = "buy" | "sell";

export class InvestmentCalcError extends Error {
  constructor(
    message: string,
    public readonly field?: string,
  ) {
    super(message);
    this.name = "InvestmentCalcError";
  }
}

/** Operación lista para calcular. `baseAmountCents` = importe en la moneda base del usuario. */
export interface CalcOp {
  id: string;
  side: OpSide;
  date: string;
  amountCents: number;
  currency: string;
  units: number;
  unitPrice: number;
  fxRate: number;
  feeCents: number;
  baseAmountCents: number;
  /**
   * Día en que se registró la operación ("YYYY-MM-DD", de `createdAt`). Sus unidades
   * están en "acciones de ese día": los splits posteriores hay que aplicarlos al leer.
   */
  recordedOn?: string;
}

/**
 * Factor por el que multiplicar las unidades de una operación por los splits que
 * aún no conocía: los efectivos DESPUÉS del día en que se registró (Yahoo ya da los
 * precios históricos ajustados por los anteriores) y no anteriores a su fecha.
 */
export function splitFactor(splits: readonly SplitEvent[], op: { date: string; recordedOn?: string }): number {
  if (!op.recordedOn || splits.length === 0) return 1;
  let factor = 1;
  for (const s of splits) {
    if (s.date > op.recordedOn && s.date >= op.date && Number.isFinite(s.ratio) && s.ratio > 0) factor *= s.ratio;
  }
  return factor;
}

/**
 * Expresa las operaciones de un activo en acciones de hoy: unidades × factor y
 * precio unitario ÷ factor (el importe no cambia). Pura e idempotente sobre las filas
 * guardadas (no se reescriben). Idempotente: la operación ajustada pasa a estar
 * "registrada" en el día del último split aplicado. Sin splits devuelve lo mismo.
 */
export function applySplits<T extends CalcOp>(ops: T[], splits: readonly SplitEvent[]): T[] {
  if (splits.length === 0) return ops;
  return ops.map((op) => {
    const f = splitFactor(splits, op);
    if (f === 1) return op;
    const last = splits.reduce((m, s) => (s.date > (op.recordedOn ?? "") && s.date >= op.date && s.date > m ? s.date : m), "");
    return { ...op, units: roundUnits(op.units * f), unitPrice: op.unitPrice / f, recordedOn: last };
  });
}

const EPS = 1e-9;

/**
 * ¿La fecha no es futura? El servidor puede ir por detrás del día del usuario
 * (servidor en UTC, usuario en España pasada la medianoche), así que se admite
 * hasta un día por delante del "hoy" del servidor.
 */
export function isNotFutureDate(date: string, today: string = todayISO()): boolean {
  return date <= addDaysISO(today, 1);
}

/**
 * Margen al vender: lo que la interfaz redondea al mostrar unidades (8 decimales
 * por debajo de 1, 4 hasta 1.000 y 2 por encima, como `formatUnits`). Vender la
 * cifra mostrada debe cerrar la posición, no fallar por 0,000000004 unidades.
 */
export function unitsTolerance(units: number): number {
  const abs = Math.abs(units);
  const display = abs >= 1000 ? 5e-3 : abs >= 1 ? 5e-5 : 5e-9;
  return Math.max(display, abs * EPS);
}

/** Redondea unidades a 12 cifras significativas para evitar ruido de coma flotante. */
export function roundUnits(units: number): number {
  if (!Number.isFinite(units) || units === 0) return 0;
  return Number(units.toPrecision(12));
}

function assertPositive(value: number, field: string, message: string): void {
  if (!Number.isFinite(value) || value <= 0) throw new InvestmentCalcError(message, field);
}

export interface UnitsFromAmountInput {
  side: OpSide;
  amountCents: number;
  feeCents?: number;
  currency: string;
  unitPrice: number;
  fxRate: number;
}

/**
 * Unidades que se obtienen (compra) o que hay que vender para recibir un importe.
 * Compra: units = (importe − comisión) × fx / precio.
 * Venta:  units = (importe recibido + comisión) × fx / precio.
 */
export function unitsFromAmount(
  { side, amountCents, feeCents = 0, currency, unitPrice, fxRate }: UnitsFromAmountInput,
  lang: Lang = "es",
): number {
  const t = translator(lang);
  assertPositive(amountCents, "amountCents", t("El importe debe ser mayor que cero.", "The amount must be greater than zero."));
  assertPositive(unitPrice, "unitPrice", t("El precio unitario debe ser mayor que cero.", "The price per unit must be greater than zero."));
  assertPositive(fxRate, "fxRate", t("Falta el tipo de cambio de esa fecha.", "The exchange rate for that date is missing."));
  if (!Number.isFinite(feeCents) || feeCents < 0) throw new InvestmentCalcError(t("La comisión no puede ser negativa.", "The fee can’t be negative."), "feeCents");
  if (side === "buy" && feeCents >= amountCents) {
    throw new InvestmentCalcError(t("La comisión no puede ser igual o mayor que el importe invertido.", "The fee can’t be equal to or greater than the amount invested."), "feeCents");
  }
  const net = side === "buy" ? amountCents - feeCents : amountCents + feeCents;
  return roundUnits((fromCents(net, currency) * fxRate) / unitPrice);
}

export interface AmountFromUnitsInput {
  side: OpSide;
  units: number;
  feeCents?: number;
  currency: string;
  unitPrice: number;
  fxRate: number;
}

/** Importe (céntimos de `currency`) que corresponde a unas unidades: compra = bruto + comisión; venta = bruto − comisión. */
export function amountFromUnits(
  { side, units, feeCents = 0, currency, unitPrice, fxRate }: AmountFromUnitsInput,
  lang: Lang = "es",
): number {
  const t = translator(lang);
  assertPositive(units, "units", t("Las unidades deben ser mayores que cero.", "Units must be greater than zero."));
  assertPositive(unitPrice, "unitPrice", t("El precio unitario debe ser mayor que cero.", "The price per unit must be greater than zero."));
  assertPositive(fxRate, "fxRate", t("Falta el tipo de cambio de esa fecha.", "The exchange rate for that date is missing."));
  if (!Number.isFinite(feeCents) || feeCents < 0) throw new InvestmentCalcError(t("La comisión no puede ser negativa.", "The fee can’t be negative."), "feeCents");
  const gross = toCents((units * unitPrice) / fxRate, currency);
  const amount = side === "buy" ? gross + feeCents : gross - feeCents;
  if (amount <= 0) throw new InvestmentCalcError(t("La comisión es mayor que el importe de la venta.", "The fee is greater than the sale amount."), "feeCents");
  return amount;
}

/** Ordena cronológicamente; el mismo día, compras antes que ventas (orden estable). */
export function sortOps<T extends Pick<CalcOp, "date" | "side">>(ops: T[]): T[] {
  return ops
    .map((op, i) => ({ op, i }))
    .sort((a, b) => {
      if (a.op.date !== b.op.date) return a.op.date < b.op.date ? -1 : 1;
      if (a.op.side !== b.op.side) return a.op.side === "buy" ? -1 : 1;
      return a.i - b.i;
    })
    .map((x) => x.op);
}

export interface PositionState {
  /** Unidades en cartera. */
  units: number;
  /** Coste (base) de las unidades en cartera por el método de coste medio. */
  costBaseCents: number;
  /** Coste en moneda de cotización (sin comisiones) de las unidades en cartera. */
  costQuote: number;
  /** Ganancia/pérdida realizada acumulada en las ventas (base). */
  realizedCents: number;
  /** Total aportado (base) en todas las compras, histórico. */
  contributedCents: number;
  /** Total recibido (base) en todas las ventas. */
  withdrawnCents: number;
  firstDate: string | null;
}

export function emptyPosition(): PositionState {
  return { units: 0, costBaseCents: 0, costQuote: 0, realizedCents: 0, contributedCents: 0, withdrawnCents: 0, firstDate: null };
}

/** Aplica una operación al estado (inmutable). Lanza si se venden más unidades de las que hay. */
export function applyOp(
  state: PositionState,
  op: Pick<CalcOp, "side" | "date" | "units" | "unitPrice" | "baseAmountCents">,
  lang: Lang = "es",
): PositionState {
  const t = translator(lang);
  if (!Number.isFinite(op.units) || op.units <= 0) throw new InvestmentCalcError(t("Las unidades deben ser mayores que cero.", "Units must be greater than zero."), "units");
  const next = { ...state, firstDate: state.firstDate ?? op.date };
  if (op.side === "buy") {
    next.units = state.units + op.units;
    next.costBaseCents = state.costBaseCents + op.baseAmountCents;
    next.costQuote = state.costQuote + op.units * op.unitPrice;
    next.contributedCents = state.contributedCents + op.baseAmountCents;
    return next;
  }
  if (!(state.units > 0) || op.units > state.units + unitsTolerance(state.units)) {
    throw new InvestmentCalcError(
      t(
        `No puedes vender ${formatPlain(op.units)} unidades el ${op.date}: en esa fecha solo tenías ${formatPlain(state.units)}.`,
        `You can’t sell ${formatPlain(op.units, lang)} units on ${op.date}: you only had ${formatPlain(state.units, lang)} on that date.`,
      ),
      "units",
    );
  }
  const fraction = Math.min(1, op.units / state.units);
  // Cierra si se vende todo (o la cifra redondeada que se ve) o si el resto no llegaría a mostrarse.
  const closesAll = fraction >= 1 - EPS || state.units - op.units < 5e-9;
  const costOut = closesAll ? state.costBaseCents : Math.round(state.costBaseCents * fraction);
  next.units = closesAll ? 0 : roundUnits(state.units - op.units);
  next.costBaseCents = state.costBaseCents - costOut;
  next.costQuote = closesAll ? 0 : state.costQuote * (1 - fraction);
  next.realizedCents = state.realizedCents + (op.baseAmountCents - costOut);
  next.withdrawnCents = state.withdrawnCents + op.baseAmountCents;
  return next;
}

function formatPlain(n: number, lang: Lang = "es"): string {
  return new Intl.NumberFormat(LOCALES[lang], { maximumFractionDigits: 8 }).format(n);
}

/** Reproduce todas las operaciones de un activo (en orden cronológico). */
export function replayOps(ops: CalcOp[], lang: Lang = "es"): PositionState {
  return sortOps(ops).reduce((state, op) => applyOp(state, op, lang), emptyPosition());
}

const flipSides = <T extends Pick<CalcOp, "side">>(ops: readonly T[]): T[] => ops.map((op) => ({ ...op, side: op.side === "buy" ? "sell" : "buy" }));

/**
 * Como `replayOps`, también para una posición vendida (`short`): se abre vendiendo y se cierra comprando.
 * Se calcula del revés y se le da la vuelta: unidades y coste salen negativos (la prima cobrada resta de
 * lo invertido y recomprarla cuesta dinero) y se gana lo que baje su precio.
 */
export function replayPosition(ops: CalcOp[], short: boolean, lang: Lang = "es"): PositionState {
  if (!short) return replayOps(ops, lang);
  const s = replayOps(flipSides(ops), lang);
  return {
    units: 0 - s.units,
    costBaseCents: 0 - s.costBaseCents,
    costQuote: 0 - s.costQuote,
    realizedCents: 0 - s.realizedCents,
    contributedCents: s.withdrawnCents,
    withdrawnCents: s.contributedCents,
    firstDate: s.firstDate,
  };
}

/** Precio medio al que se abrieron las unidades en cartera (quote). */
export function averagePrice(state: PositionState): number | null {
  return state.units !== 0 ? state.costQuote / state.units : null;
}

export interface Valuation {
  valueCents: number;
  pnlCents: number;
  pnlRatio: number | null;
  dayChangeCents: number | null;
}

/**
 * Valor actual en la moneda base: units × precio × fx(quote→base).
 * Si no hay precio, se valora al coste (P&L 0) para no inventar datos.
 * Un precio 0 es un dato (activo manual que ya no vale nada), no su ausencia:
 * los proveedores de mercado nunca devuelven 0 (se filtra al leerlos).
 */
export function valuePosition(
  state: PositionState,
  market: { price: number | null; fxToBase: number | null; change24h: number | null },
  baseCurrency: string,
): Valuation {
  const { price, fxToBase, change24h } = market;
  if (price === null || fxToBase === null || !(price >= 0) || !Number.isFinite(price) || !(fxToBase > 0)) {
    return { valueCents: state.costBaseCents, pnlCents: 0, pnlRatio: state.costBaseCents !== 0 ? 0 : null, dayChangeCents: null };
  }
  const valueCents = state.units !== 0 ? toCents(state.units * price * fxToBase, baseCurrency) : 0;
  const pnlCents = valueCents - state.costBaseCents;
  // Lo vendido tiene el coste en negativo: el porcentaje va sobre la prima cobrada.
  const pnlRatio = state.costBaseCents !== 0 ? pnlCents / Math.abs(state.costBaseCents) : null;
  const dayChangeCents =
    change24h !== null && Number.isFinite(change24h) && change24h > -1 && state.units > 0
      ? Math.round(valueCents - valueCents / (1 + change24h))
      : null;
  return { valueCents, pnlCents, pnlRatio, dayChangeCents };
}

export interface TotalsInput {
  valueCents: number;
  costBaseCents: number;
  realizedCents: number;
  dayChangeCents: number | null;
}

export interface PortfolioTotals {
  valueCents: number;
  investedCents: number;
  pnlCents: number;
  pnlRatio: number | null;
  realizedCents: number;
  dayChangeCents: number | null;
  dayChangeRatio: number | null;
}

export function portfolioTotals(items: TotalsInput[]): PortfolioTotals {
  let valueCents = 0;
  let investedCents = 0;
  let realizedCents = 0;
  let day = 0;
  let anyDay = false;
  for (const it of items) {
    valueCents += it.valueCents;
    investedCents += it.costBaseCents;
    realizedCents += it.realizedCents;
    if (it.dayChangeCents !== null) {
      day += it.dayChangeCents;
      anyDay = true;
    }
  }
  const pnlCents = valueCents - investedCents;
  const prev = valueCents - day;
  return {
    valueCents,
    investedCents,
    pnlCents,
    pnlRatio: investedCents > 0 ? pnlCents / investedCents : null,
    realizedCents,
    dayChangeCents: anyDay ? day : null,
    dayChangeRatio: anyDay && prev > 0 ? day / prev : null,
  };
}

export interface AllocationSlice {
  id: string;
  label: string;
  valueCents: number;
  ratio: number;
}

/** Agrupa por clave y ordena de mayor a menor peso. Ignora valores ≤ 0. */
export function allocation<T>(items: T[], key: (t: T) => string, label: (t: T) => string, value: (t: T) => number): AllocationSlice[] {
  const groups = new Map<string, AllocationSlice>();
  let total = 0;
  for (const it of items) {
    const v = value(it);
    if (!(v > 0)) continue;
    total += v;
    const k = key(it);
    const g = groups.get(k);
    if (g) g.valueCents += v;
    else groups.set(k, { id: k, label: label(it), valueCents: v, ratio: 0 });
  }
  return [...groups.values()]
    .map((g) => ({ ...g, ratio: total > 0 ? g.valueCents / total : 0 }))
    .sort((a, b) => b.valueCents - a.valueCents);
}

/** Hasta `max` fechas repartidas uniformemente entre `from` y `to` (ambas incluidas). */
export function sampleDates(from: string, to: string, max = 180): string[] {
  if (from > to) return [to];
  const days = diffDaysISO(from, to);
  if (days === 0) return [to];
  const count = Math.min(max, days + 1);
  const out: string[] = [];
  for (let i = 0; i < count; i++) {
    const d = addDaysISO(from, Math.round((i * days) / (count - 1)));
    if (out[out.length - 1] !== d) out.push(d);
  }
  return out;
}

export interface SeriesAssetInput {
  ops: CalcOp[];
  /** Precios (quote) ordenados ascendente. */
  prices: PricePoint[];
  /** fx(quote→base) en el tiempo, ascendente. Si falta un día se usa `fxNow`. */
  fx: PricePoint[] | null;
  fxNow: number;
  baseCurrency: string;
  /** Posición vendida: resta (ver `replayPosition`). */
  short?: boolean;
}

export interface ValuePoint {
  date: string;
  valueCents: number;
  investedCents: number;
}

/**
 * Valor de una o varias posiciones en cada fecha: unidades en cartera ese día ×
 * precio de ese día (o el último anterior) × fx de ese día → moneda base.
 * Antes del primer precio conocido se usa el precio de la última operación.
 */
export function buildValueSeries(assets: SeriesAssetInput[], dates: string[]): ValuePoint[] {
  const out: ValuePoint[] = dates.map((date) => ({ date, valueCents: 0, investedCents: 0 }));
  for (const a of assets) {
    const sign = a.short ? -1 : 1;
    const ops = sortOps(a.short ? flipSides(a.ops) : a.ops);
    let state = emptyPosition();
    let idx = 0;
    let lastOpPrice: number | null = null;
    for (let i = 0; i < dates.length; i++) {
      const date = dates[i];
      while (idx < ops.length && ops[idx].date <= date) {
        try {
          state = applyOp(state, ops[idx]);
        } catch {
          // Operación incoherente: se ignora en el gráfico (el servicio ya la valida al guardar).
        }
        lastOpPrice = ops[idx].unitPrice;
        idx++;
      }
      if (state.units <= 0 && state.costBaseCents === 0) continue;
      const price = lastOnOrBefore(a.prices, date)?.price ?? lastOpPrice;
      const fx = (a.fx ? lastOnOrBefore(a.fx, date)?.price : undefined) ?? a.fxNow;
      const value = price !== null ? toCents(state.units * price * fx, a.baseCurrency) : state.costBaseCents;
      out[i].valueCents += sign * value;
      out[i].investedCents += sign * state.costBaseCents;
    }
  }
  return out;
}

/** Invierte una serie de tipos de cambio (USD→EUR a partir de EUR→USD). */
export function invertSeries(points: PricePoint[]): PricePoint[] {
  return points.filter((p) => p.price > 0).map((p) => ({ date: p.date, price: 1 / p.price }));
}
