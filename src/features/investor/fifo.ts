/**
 * Ganancias y pérdidas por FIFO: se vende primero lo que se compró primero, que es como las pide
 * Hacienda para valores homogéneos (art. 37.2 de la Ley del IRPF). Puro.
 *
 * El valor de adquisición incluye las comisiones de compra y el de transmisión va sin las de venta:
 * así llega `baseAmountCents` en cada operación.
 */

import { sortOps, unitsTolerance, type CalcOp } from "@/features/investments/calc";
import type { AssetKind } from "@/lib/db/schema";
import { addMonths, type ISODate } from "@/lib/dates";

export interface FifoLot {
  buyId: string;
  date: ISODate;
  units: number;
  costCents: number;
}

export interface FifoSale {
  opId: string;
  date: ISODate;
  units: number;
  proceedsCents: number;
  costCents: number;
  gainCents: number;
  /** Compras de las que sale lo vendido, de la más antigua a la más reciente. */
  lots: FifoLot[];
  /** Unidades vendidas que no aparecen en ninguna compra: su coste no se conoce. */
  missingUnits: number;
}

export interface FifoResult {
  sales: FifoSale[];
  /** Lo que queda sin vender. */
  open: FifoLot[];
}

export function runFifo(ops: readonly CalcOp[]): FifoResult {
  const open: FifoLot[] = [];
  const sales: FifoSale[] = [];
  for (const op of sortOps([...ops])) {
    if (op.side === "buy") {
      open.push({ buyId: op.id, date: op.date, units: op.units, costCents: op.baseAmountCents });
      continue;
    }
    const held = open.reduce((n, lot) => n + lot.units, 0);
    // Mismo criterio que `applyOp`: si lo que queda no llegaría a verse, la venta cierra la posición entera.
    const closesAll = held - op.units < 5e-9 || op.units >= held * (1 - 1e-9);
    const missing = op.units - held;
    let left = closesAll ? held : op.units;
    // Restos de coma flotante (0,1 + 0,2): sin esto quedarían lotes de 0,00000000000000003 unidades con su fecha.
    const dust = held * 1e-9;
    const lots: FifoLot[] = [];
    while (left > dust && open.length > 0) {
      const lot = open[0];
      if (left >= lot.units - dust) {
        lots.push(lot);
        left -= lot.units;
        open.shift();
        continue;
      }
      // El último trozo se lleva los céntimos que queden, así la suma siempre cuadra con lo pagado.
      const costCents = Math.round((lot.costCents * left) / lot.units);
      lots.push({ ...lot, units: left, costCents });
      open[0] = { ...lot, units: lot.units - left, costCents: lot.costCents - costCents };
      left = 0;
    }
    const costCents = lots.reduce((n, lot) => n + lot.costCents, 0);
    sales.push({
      opId: op.id,
      date: op.date,
      units: op.units,
      proceedsCents: op.baseAmountCents,
      costCents,
      gainCents: op.baseAmountCents - costCents,
      lots,
      missingUnits: missing > unitsTolerance(held) ? missing : 0,
    });
  }
  return { sales, open };
}

/** Tipos que cotizan en bolsa, a los que se aplica la regla de los dos meses. */
const LISTED: readonly AssetKind[] = ["stock", "etf", "fund"];

export interface RebuyCheck {
  /** Se compró lo mismo en los dos meses de antes o de después y al acabar el año no se había vendido: la pérdida quizá no cuente ese año. */
  rebought: boolean;
  /** Si aún no han pasado los dos meses, hasta cuándo comprar lo mismo tendría ese efecto. */
  openUntil: ISODate | null;
}

/**
 * Regla de los dos meses (art. 33.5.f de la Ley del IRPF): una pérdida en valores cotizados no se
 * cuenta hasta que se venden los valores homogéneos comprados en los dos meses anteriores o posteriores.
 * Si esos también se vendieron dentro del mismo año, cuenta ese año como siempre.
 */
export function checkRebuy(kind: AssetKind, sale: FifoSale, ops: readonly CalcOp[], today: ISODate): RebuyCheck {
  if (sale.gainCents >= 0 || !LISTED.includes(kind)) return { rebought: false, openUntil: null };
  const from = addMonths(sale.date, -2);
  const to = addMonths(sale.date, 2);
  const yearEnd = `${sale.date.slice(0, 4)}-12-31`;
  const boughtNear = (op: CalcOp) => op.side === "buy" && op.date >= from && op.date <= to;
  // Lo recomprado ya en enero se añade sin las ventas de ese año: al acabar el ejercicio seguía sin vender.
  const { open } = runFifo(ops.filter((op) => op.date <= yearEnd || boughtNear(op)));
  const near = new Map(ops.filter(boughtNear).map((op) => [op.id, op.units]));
  const rebought = open.some((lot) => lot.units > unitsTolerance(near.get(lot.buyId) ?? Infinity));
  return { rebought, openUntil: !rebought && to >= today ? to : null };
}
