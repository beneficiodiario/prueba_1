/** Dividendos e intereses cobrados: neto, totales por año y por activo. Puro. */

import type { DividendPayment } from "@/lib/db/schema";
import { fromCents, toCents } from "@/lib/money";

/** Un cobro repartido en sus partes, en céntimos de una misma moneda. */
export interface IncomeParts {
  grossCents: number;
  originTaxCents: number;
  spainTaxCents: number;
  netCents: number;
}

export type PaymentAmounts = Pick<DividendPayment, "grossCents" | "originTaxCents" | "spainTaxCents">;

export const netCentsOf = (p: PaymentAmounts): number => p.grossCents - p.originTaxCents - p.spainTaxCents;

/** El cobro en otra moneda. El neto sale de restar, para que las partes siempre cuadren. */
export function convertParts(p: PaymentAmounts & { currency: string }, rate: number, to: string): IncomeParts {
  const convert = (cents: number) => toCents(fromCents(cents, p.currency) * rate, to);
  const parts = { grossCents: convert(p.grossCents), originTaxCents: convert(p.originTaxCents), spainTaxCents: convert(p.spainTaxCents) };
  return { ...parts, netCents: netCentsOf(parts) };
}

/** Un cobro tal como se enseña. */
export interface PaymentView extends PaymentAmounts {
  id: string;
  assetId: string;
  type: DividendPayment["type"];
  date: string;
  currency: string;
  netCents: number;
  accountId: string | null;
  receivedCents: number | null;
  note: string | null;
  /** En la moneda base, o null si falta el cambio. */
  base: IncomeParts | null;
}

export interface IncomeTotals extends IncomeParts {
  /** Cobros sin cambio a la moneda base, que no están en la suma. */
  missing: number;
}

export function incomeTotals(payments: readonly Pick<PaymentView, "base">[]): IncomeTotals {
  const totals: IncomeTotals = { grossCents: 0, originTaxCents: 0, spainTaxCents: 0, netCents: 0, missing: 0 };
  for (const { base } of payments) {
    if (!base) {
      totals.missing += 1;
      continue;
    }
    totals.grossCents += base.grossCents;
    totals.originTaxCents += base.originTaxCents;
    totals.spainTaxCents += base.spainTaxCents;
    totals.netCents += base.netCents;
  }
  return totals;
}

export const yearOf = (p: Pick<PaymentView, "date">): string => p.date.slice(0, 4);

/** Años con cobros, del más reciente al más antiguo. */
export const incomeYears = (payments: readonly Pick<PaymentView, "date">[]): string[] => [...new Set(payments.map(yearOf))].sort().reverse();

/** Totales de cada activo, del que más ha dado al que menos. */
export function incomeByAsset(payments: readonly PaymentView[]): { assetId: string; count: number; totals: IncomeTotals }[] {
  const groups = new Map<string, PaymentView[]>();
  for (const p of payments) groups.set(p.assetId, [...(groups.get(p.assetId) ?? []), p]);
  return [...groups].map(([assetId, own]) => ({ assetId, count: own.length, totals: incomeTotals(own) })).sort((a, b) => b.totals.netCents - a.totals.netCents);
}

export interface TotalReturn {
  cents: number;
  /** Sobre todo lo puesto en la posición; null si no se puso nada. */
  ratio: number | null;
}

/**
 * Rentabilidad total de una posición: lo que ha subido lo que queda, lo ganado en ventas y lo cobrado neto.
 * Lo cobrado no está en el valor de la posición (ya es dinero en otra parte), así que solo se suma aquí.
 */
export function totalReturn(position: { pnlCents: number; realizedCents: number; openedCents: number }, incomeCents: number): TotalReturn {
  const cents = position.pnlCents + position.realizedCents + incomeCents;
  return { cents, ratio: position.openedCents > 0 ? cents / position.openedCents : null };
}
