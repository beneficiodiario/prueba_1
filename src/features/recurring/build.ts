import type { RecurringEntry, RecurringExpense, RecurringFrequency, Transaction } from "@/lib/db/schema";
import type { ISODate } from "@/lib/dates";
import type { Translate } from "@/lib/i18n";
import { monthlyEquivalent, recurringKind, sinceAfterReschedule, splitCharge, withEntry } from "./calc";
import { MONTHLY, isMonthly } from "./schedule";

/** Cómo quedan las filas al guardar un recurrente o apuntar un cargo, sin leer ni escribir nada. */

/** Lo que se escribe en el formulario, ya validado. Lo que no venga se queda como estaba. */
export type RecurringData = Pick<RecurringExpense, "name" | "kind" | "currency" | "chargeDay" | "startDate" | "endDate" | "annualRate" | "accountId" | "note"> & {
  amountCents: number;
  frequency?: RecurringFrequency;
  mode?: RecurringExpense["mode"];
  pendingCents?: number | null;
  categoryId?: string;
};

export function recurringRow(
  { amountCents, frequency: chosen, pendingCents, ...data }: RecurringData,
  { before, created, today, now }: { before: RecurringExpense | null; created: Pick<RecurringExpense, "id" | "userId">; today: ISODate; now: number },
): RecurringExpense {
  const kind = recurringKind(data.kind);
  const frequency = chosen ?? before?.frequency ?? MONTHLY;
  const plain = isMonthly(frequency);
  const mode = data.mode ?? (before ? before.mode : "ask");
  const pending = pendingCents === undefined ? (before?.pendingCents ?? null) : pendingCents;
  const row: RecurringExpense = {
    ...(before ?? { ...created, lastPaidMonth: null, createdAt: now }),
    ...data,
    categoryId: data.categoryId ?? kind.categoryId,
    monthlyCents: plain ? amountCents : Math.max(1, monthlyEquivalent(amountCents, frequency)),
    amountCents: plain ? undefined : amountCents,
    frequency: plain ? undefined : frequency,
    pendingCents: kind.hasBalance ? pending : null,
    annualRate: kind.hasBalance ? data.annualRate : null,
    mode,
    updatedAt: now,
  };
  // Uno nuevo cuenta desde hoy: lo de antes, si hacía falta, ya estará apuntado.
  row.since = before ? sinceAfterReschedule(before, row, today) : today;
  // Empezar a apuntarse solo nunca alcanza a lo atrasado: eso se pregunta.
  row.autoFrom = mode !== "auto" ? undefined : before?.mode === "auto" ? before.autoFrom : today;
  return row;
}

export interface Charge {
  /** Fecha prevista: es la que dice qué vez es. */
  date: ISODate;
  amountCents: number;
  /** Día en que se pagó o se cobró de verdad. */
  paidOn?: ISODate;
  auto?: true;
}

/** El movimiento que deja un cargo. Sin categoría ni cuenta: hay que mirar si siguen existiendo. */
export function chargeMovement(row: RecurringExpense, charge: Charge, t: Translate) {
  const { flow, label } = recurringKind(row.kind);
  return {
    kind: flow,
    amountCents: charge.amountCents,
    currency: row.currency,
    date: charge.paidOn ?? charge.date,
    merchant: row.name,
    note:
      flow === "income"
        ? t(`Ingreso recurrente (${label.es.toLowerCase()})`, `Recurring income (${label.en.toLowerCase()})`)
        : t(`Cargo recurrente (${label.es.toLowerCase()})`, `Recurring payment (${label.en.toLowerCase()})`),
    paymentMethod: flow === "income" ? null : "direct_debit",
  } satisfies Partial<Transaction>;
}

/** El recurrente después de apuntar un cargo: queda en su registro y, si es una deuda, baja lo pendiente. */
export function afterCharge(row: RecurringExpense, charge: Charge, today: ISODate): RecurringExpense {
  const split = splitCharge(row, charge.amountCents);
  const entry: RecurringEntry = {
    date: charge.date,
    status: "posted",
    amountCents: charge.amountCents,
    ...(split && split.principalCents > 0 ? { principalCents: split.principalCents } : {}),
    ...(charge.auto ? { auto: true } : {}),
  };
  return { ...row, log: withEntry(row.log, charge.date, entry, today), pendingCents: split ? split.pendingAfterCents : row.pendingCents };
}

/**
 * Deshace lo decidido y devuelve a la deuda el capital que bajó. Lo que ya tocaba vuelve a quedar pendiente
 * y no se apunta solo otra vez; lo adelantado, como si nada.
 */
export function afterUndo(row: RecurringExpense, entry: RecurringEntry, today: ISODate): Pick<RecurringExpense, "log" | "pendingCents"> {
  return {
    log: withEntry(row.log, entry.date, entry.date <= today ? { date: entry.date, status: "reopened" } : null, today),
    pendingCents: row.pendingCents === null ? null : row.pendingCents + (entry.principalCents ?? 0),
  };
}

/** En pausa no se apunta ni se pide nada. Al reanudar cuenta desde hoy: lo de la pausa no se reclama. */
export const pausePatch = (row: RecurringExpense, paused: boolean, today: ISODate): Partial<RecurringExpense> =>
  paused ? { pausedOn: today } : { pausedOn: null, since: today, ...(row.mode === "auto" ? { autoFrom: today } : {}) };
