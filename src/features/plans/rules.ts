/**
 * Reglas de los planes (puras, sin servidor): qué incluye cada uno y hasta cuándo dura lo pagado.
 * Los precios están aparte, en `prices.ts`: mientras no se vendan, no deben llegar al navegador.
 */

import type { PlanPayment } from "@/lib/db/schema";
import { addDays, addMonths, dateInTimeZone, type ISODate } from "@/lib/dates";

export type PlanId = "free" | "investor";

export interface PlanLimits {
  accounts: number;
  /** Cuentas propias compartidas con otras personas. Unirse a la de otra persona no cuenta. */
  sharedAccounts: number;
  /** Wallets y activos de Inversiones, juntos. */
  holdings: number;
  /** Huecos de más que solo valen para ETF. */
  etfHoldings: number;
  /** Tickets con foto al mes. El gasto se guarda siempre: al llenarse, solo falta la foto. */
  receiptPhotosPerMonth: number;
}

export const PLAN_LIMITS: Record<PlanId, PlanLimits> = {
  free: { accounts: 10, sharedAccounts: 0, holdings: 10, etfHoldings: 0, receiptPhotosPerMonth: 35 },
  investor: { accounts: 15, sharedAccounts: 2, holdings: 50, etfHoldings: 5, receiptPhotosPerMonth: 100 },
};

/** Lo que ya tiene alguien, para saber si le cabe algo más. */
export interface HoldingsCount {
  etf: number;
  other: number;
}

/**
 * ¿Cabe lo que se quiere añadir? Los huecos de ETF son de más: da igual en qué orden se añadan las
 * cosas. Quien ya esté por encima (tenía más cuando no había límite) lo conserva, pero no añade.
 */
export function fitsHoldings(limits: PlanLimits, current: HoldingsCount, adding: HoldingsCount): boolean {
  const etf = current.etf + adding.etf;
  const other = current.other + adding.other;
  if (etf + other > limits.holdings + limits.etfHoldings) return false;
  return adding.other === 0 || other <= limits.holdings;
}

export interface PlanPeriod {
  paymentId: string;
  from: ISODate;
  /** Último día incluido. */
  until: ISODate;
}

/** Meses que da cada pago. */
export const PLAN_MONTHS = 12;

/**
 * Qué días cubre cada pago. Quien renueva antes de tiempo no pierde días: el pago nuevo empieza
 * cuando acaba el anterior. Se calcula siempre desde los pagos, así que quitar uno devuelto recoloca el resto.
 */
export function planPeriods(payments: readonly PlanPayment[]): PlanPeriod[] {
  const out: PlanPeriod[] = [];
  let next: ISODate | null = null;
  for (const p of [...payments].sort((a, b) => a.paidAt - b.paidAt)) {
    const paidOn = dateInTimeZone(new Date(p.paidAt));
    const from: ISODate = next !== null && next > paidOn ? next : paidOn;
    next = addMonths(from, PLAN_MONTHS);
    out.push({ paymentId: p.id, from, until: addDays(next, -1) });
  }
  return out;
}

/** Último día de plan pagado, o null si nunca ha pagado (o se le devolvió todo). */
export function paidUntil(payments: readonly PlanPayment[]): ISODate | null {
  return planPeriods(payments).at(-1)?.until ?? null;
}

/** Días antes de que acabe en que se avisa y se ofrece renovar. */
export const RENEWAL_NOTICE_DAYS = 15;
