/**
 * Vencimientos y cobros previstos de las inversiones, para enseñarlos en una agenda. Puro: recibe las filas
 * tal como se guardan y devuelve fechas, textos e importes.
 */

import type { Asset, DividendPayment, InvestmentOp, Payout } from "@/lib/db/schema";
import { addMonths, daysBetween, type ISODate } from "@/lib/dates";
import { LOCALES, translator, type Lang } from "@/lib/i18n";
import { formatUnits, toCents } from "@/lib/money";
import { unitsTolerance } from "./calc";
import { isLoan, openingSide, type LoanDetails } from "./products";

export type ScheduledKind = "maturity" | "interest" | "expiry" | "dividend";

export interface ScheduledEvent {
  assetId: string;
  date: ISODate;
  text: string;
  /** Bruto, en céntimos de `currency`. null si no se puede saber (una opción que vence). */
  amountCents: number | null;
  currency: string;
  type: ScheduledKind;
}

/** Dividendo estimado: los de Investor (`DividendEntry`), que ya descuentan lo cobrado. */
export interface EstimatedDividend {
  assetId: string;
  date: ISODate;
  units: number;
  perUnit: number;
  currency: string;
}

export interface ScheduleInput {
  assets: readonly Asset[];
  ops: readonly InvestmentOp[];
  payments: readonly DividendPayment[];
  /** Solo para quien tenga acceso a los previstos de Investor. */
  dividends?: readonly EstimatedDividend[];
}

const PAYOUT_MONTHS: Record<Exclude<Payout, "maturity">, number> = { month: 1, quarter: 3, half: 6, year: 12 };
/** Días de diferencia con los que un cobro apuntado aún es el que se esperaba. */
const MAX_SHIFT = 45;

type SimpleOp = Pick<InvestmentOp, "date" | "side" | "units">;

/** Nominal vivo al acabar un día. */
function nominalOn(ops: readonly SimpleOp[], date: ISODate): number {
  let units = 0;
  let bought = 0;
  for (const op of ops) {
    if (op.date > date) continue;
    units += op.side === "buy" ? op.units : -op.units;
    if (op.side === "buy") bought += op.units;
  }
  return units <= unitsTolerance(bought) ? 0 : units;
}

/** Interés simple de un periodo, con el nominal que hay cada día (base de 365 días). */
function accrued(ops: readonly SimpleOp[], rate: number, from: ISODate, to: ISODate): number {
  const cuts = [...new Set([from, ...ops.map((op) => op.date).filter((d) => d > from && d < to), to])].sort();
  return cuts.slice(1).reduce((sum, end, i) => sum + (nominalOn(ops, cuts[i]) * rate * daysBetween(cuts[i], end)) / 365, 0);
}

interface Coupon {
  from: ISODate;
  date: ISODate;
}

/** Periodos de interés: hacia atrás desde el vencimiento o, si no lo hay, hacia delante desde el principio. */
function couponsOf(terms: LoanDetails, start: ISODate, until: ISODate): Coupon[] {
  const { maturityDate, payout } = terms;
  if (payout === "maturity") return maturityDate ? [{ from: start, date: maturityDate }] : [];
  const step = PAYOUT_MONTHS[payout];
  const dates: ISODate[] = [];
  if (maturityDate) {
    for (let n = 0, date = maturityDate; date > start; date = addMonths(maturityDate, -step * ++n)) dates.unshift(date);
  } else {
    // Un periodo más allá del final, para que un cobro adelantado se compare con el suyo.
    for (let n = 1, date = addMonths(start, step); ; date = addMonths(start, step * ++n)) {
      dates.push(date);
      if (date > until) break;
    }
  }
  return dates.map((date, i) => ({ from: dates[i - 1] ?? start, date }));
}

/** Fechas de interés que ya tienen su cobro apuntado: cada cobro vale por la más cercana. */
function paidCoupons(coupons: readonly Coupon[], payments: readonly DividendPayment[]): Set<ISODate> {
  const paid = new Set<ISODate>();
  for (const payment of payments) {
    let best: { date: ISODate; days: number } | null = null;
    for (const { date } of coupons) {
      const days = Math.abs(daysBetween(date, payment.date));
      if (days <= MAX_SHIFT && !paid.has(date) && (!best || days < best.days)) best = { date, days };
    }
    if (best) paid.add(best.date);
  }
  return paid;
}

export interface ScheduleRange {
  from: ISODate;
  to: ISODate;
  lang?: Lang;
}

/** Lo previsto entre dos fechas (ambas incluidas), por orden de fecha. Lo impagado no se espera. */
export function scheduledEvents({ assets, ops, payments, dividends = [] }: ScheduleInput, { from, to, lang = "es" }: ScheduleRange): ScheduledEvent[] {
  const t = translator(lang);
  const inRange = (date: ISODate) => date >= from && date <= to;
  const names = new Map(assets.map((a) => [a.id, a.name]));

  const events = assets.flatMap((asset): ScheduledEvent[] => {
    const { details, name, quoteCurrency: currency } = asset;
    if (!details || details.kind === "metal") return [];
    const own = ops.filter((op) => op.assetId === asset.id).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    if (own.length === 0) return [];
    const base = { assetId: asset.id, currency };

    if (details.kind === "option") {
      const opening = openingSide(details);
      const open = nominalOn(own.map((op) => ({ ...op, side: op.side === opening ? "buy" : "sell" })), to);
      if (open === 0 || !inRange(details.expiry)) return [];
      const contracts = formatUnits(open, LOCALES[lang]);
      const text =
        details.position === "short"
          ? t(`Vence ${name} (${contracts} vendidas)`, `${name} expires (${contracts} sold)`)
          : t(`Vence ${name} (${contracts} compradas)`, `${name} expires (${contracts} bought)`);
      return [{ ...base, date: details.expiry, text, amountCents: null, type: "expiry" }];
    }

    if (!isLoan(details) || (details.kind === "crowdfunding" && details.status === "default")) return [];
    const nominal = nominalOn(own, to);
    if (nominal === 0) return [];
    const out: ScheduledEvent[] = [];
    if (details.annualRate) {
      const rate = details.annualRate;
      const coupons = couponsOf(details, own[0].date, to);
      const paid = paidCoupons(coupons, payments.filter((p) => p.assetId === asset.id && p.type === "interest"));
      for (const { from: start, date } of coupons) {
        if (!inRange(date) || paid.has(date)) continue;
        // Un periodo entero con el mismo nominal paga su parte exacta del año; si no, se cuenta por días.
        const step = details.payout === "maturity" ? null : PAYOUT_MONTHS[details.payout];
        // A fin de mes solo cuadra en un sentido: del 31 de enero al 30 de abril hay tres meses, y al revés no.
        const fits = step !== null && (start === addMonths(date, -step) || date === addMonths(start, step));
        const whole = fits && own.every((op) => op.date <= start || op.date > date);
        const interest = whole ? (nominalOn(own, start) * rate * step) / 12 : accrued(own, rate, start, date);
        out.push({ ...base, date, text: t(`Intereses de ${name}`, `Interest from ${name}`), amountCents: toCents(interest, currency), type: "interest" });
      }
    }
    if (details.maturityDate && inRange(details.maturityDate)) {
      out.push({ ...base, date: details.maturityDate, text: t(`Vence ${name}`, `${name} matures`), amountCents: toCents(nominal, currency), type: "maturity" });
    }
    return out;
  });

  const estimated = dividends
    .filter((d) => inRange(d.date) && names.has(d.assetId))
    .map((d): ScheduledEvent => {
      const name = names.get(d.assetId) ?? "";
      return { assetId: d.assetId, date: d.date, text: t(`Dividendo de ${name} (estimado)`, `${name} dividend (estimated)`), amountCents: toCents(d.units * d.perUnit, d.currency), currency: d.currency, type: "dividend" };
    });

  return [...events, ...estimated].sort((a, b) => (a.date !== b.date ? (a.date < b.date ? -1 : 1) : a.text.localeCompare(b.text)));
}
