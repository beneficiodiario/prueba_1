/**
 * Hipoteca de cuota constante (sistema francés, el habitual en España) y qué cambia si se adelanta
 * dinero. Puro: se usa en la calculadora pública, sin servidor.
 */

import { splitPayment } from "@/features/recurring/calc";

export interface Loan {
  principalCents: number;
  /** Tipo nominal anual: 0,03 es un 3 %. */
  rate: number;
  months: number;
}

/** `term`: se sigue pagando lo mismo y se acaba antes. `payment`: se acaba a la vez y se paga menos al mes. */
export type PrepaymentMode = "term" | "payment";

export interface Prepayment {
  amountCents: number;
  /** Cuotas pagadas antes de adelantar el dinero (0: ahora mismo). */
  afterMonths: number;
  mode: PrepaymentMode;
}

export interface YearRow {
  year: number;
  interestCents: number;
  /** Capital que se devuelve con las cuotas, sin lo adelantado. */
  principalCents: number;
  prepaidCents: number;
  pendingCents: number;
}

export interface Plan {
  /** Cuota del principio. */
  monthlyCents: number;
  /** Cuota después de adelantar; 0 si con eso se termina de pagar. */
  monthlyAfterCents: number;
  /** Cuotas que se pagan en total. */
  months: number;
  interestCents: number;
  /** Lo que se adelanta de verdad: nunca más de lo que se debe. */
  prepaidCents: number;
  years: YearRow[];
}

export function monthlyPayment({ principalCents, rate, months }: Loan): number {
  const i = rate / 12;
  // expm1 y log1p: con tipos muy bajos, 1 - (1 + i)^-n pierde precisión.
  const exact = i > 0 ? (principalCents * i) / -Math.expm1(-months * Math.log1p(i)) : principalCents / months;
  return Math.max(1, Math.round(exact));
}

/** Mes a mes, con la cuota redondeada al céntimo: la última recoge lo que sobre o falte. */
export function amortize(loan: Loan, prepayment?: Prepayment): Plan {
  const monthlyCents = monthlyPayment(loan);
  const years: YearRow[] = [];
  let pending = loan.principalCents;
  let monthly = monthlyCents;
  let months = 0;
  let interestCents = 0;
  let prepaidCents = 0;

  const rowFor = (month: number): YearRow => {
    const year = Math.floor(month / 12) + 1;
    if (years.at(-1)?.year !== year) years.push({ year, interestCents: 0, principalCents: 0, prepaidCents: 0, pendingCents: pending });
    return years[years.length - 1];
  };

  while (pending > 0) {
    const row = rowFor(months);
    if (prepayment && prepayment.afterMonths === months) {
      prepaidCents = Math.min(pending, prepayment.amountCents);
      pending -= prepaidCents;
      row.prepaidCents = prepaidCents;
      row.pendingCents = pending;
      if (pending === 0) {
        monthly = 0;
        break;
      }
      if (prepayment.mode === "payment") monthly = monthlyPayment({ ...loan, principalCents: pending, months: loan.months - months });
    }
    const split = splitPayment(pending, monthly, loan.rate);
    const principal = months === loan.months - 1 ? pending : split.principalCents;
    pending -= principal;
    interestCents += split.interestCents;
    row.interestCents += split.interestCents;
    row.principalCents += principal;
    row.pendingCents = pending;
    months += 1;
  }
  return { monthlyCents, monthlyAfterCents: monthly, months, interestCents, prepaidCents, years };
}

export interface PrepaymentResult {
  plan: Plan;
  /** Comisión del banco por adelantar. */
  feeCents: number;
  /** Intereses que se dejan de pagar, ya restada la comisión. */
  savedCents: number;
  /** Cuotas que se quitan de en medio. */
  monthsSaved: number;
}

export function comparePrepayment(loan: Loan, prepayment: Prepayment, feeRate = 0): PrepaymentResult {
  const base = amortize(loan);
  const plan = amortize(loan, prepayment);
  const feeCents = Math.round(plan.prepaidCents * feeRate);
  return { plan, feeCents, savedCents: base.interestCents - plan.interestCents - feeCents, monthsSaved: base.months - plan.months };
}
