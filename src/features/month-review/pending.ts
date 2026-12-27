import { isAutomatic, isIncome, overdueCharges } from "@/features/recurring/calc";
import { balance, pendingClaims, summarizeSplits } from "@/features/splits/calc";
import { merchantKey, sameMerchant } from "@/features/transactions/import/match";
import type { DateRange, FxConverter } from "@/features/transactions/queries";
import { FALLBACK_CATEGORY } from "@/lib/categories";
import type { RecurringExpense, SplitExpense, Transaction, TransactionKind } from "@/lib/db/schema";
import { daysBetween, type ISODate } from "@/lib/dates";

/** Lo que ha quedado a medias en el mes y se resuelve en otra pantalla. */

/** Movimientos que siguen donde cae lo que nadie ha clasificado. */
export interface Unsorted {
  kind: TransactionKind;
  categoryId: string;
  count: number;
}

/** Un recurrente previsto en el mes que nadie ha confirmado ni saltado. */
export interface MissingCharge {
  recurringId: string;
  name: string;
  income: boolean;
  date: ISODate;
  amountCents: number;
  currency: string;
  /** Día de un movimiento del mismo nombre que parece ser este. */
  similarDate: ISODate | null;
}

export interface OpenSplits {
  count: number;
  owedCents: number;
  /** Personas que dicen haber pagado y esperan respuesta. */
  claims: number;
}

export interface Pending {
  unsorted: Unsorted[];
  missing: MissingCharge[];
  splits: OpenSplits | null;
}

/** Un cobro puede llegar unos días antes o después de lo previsto. */
const SIMILAR_DAYS = 10;

const isBooked = (tx: Pick<Transaction, "id">): boolean => tx.id.startsWith("rec-");

function unsortedIn(transactions: readonly Transaction[], { from, to }: DateRange): Unsorted[] {
  return (["expense", "income"] as const).flatMap((kind) => {
    const categoryId = FALLBACK_CATEGORY[kind];
    const list = transactions.filter((tx) => tx.kind === kind && tx.categoryId === categoryId && tx.date >= from && tx.date <= to);
    // Un préstamo o una pensión van ahí a propósito. Se cuentan todos para que cuadre con la lista que se abre.
    return list.some((tx) => !isBooked(tx)) ? [{ kind, categoryId, count: list.length }] : [];
  });
}

function missingIn(rows: readonly RecurringExpense[], transactions: readonly Transaction[], { from, to }: DateRange, today: ISODate): MissingCharge[] {
  return rows
    .flatMap((row) => {
      const income = isIncome(row);
      const key = merchantKey(row.name);
      const alike = transactions.filter((tx) => (tx.kind === "income") === income && !isBooked(tx) && sameMerchant(merchantKey(tx.merchant), key));
      return overdueCharges(row, today)
        // Los que se apuntan solos entran en la próxima revisión: no hay nada que hacer.
        .filter(({ date }) => date >= from && date <= to && !isAutomatic(row, date))
        .map(({ date, amountCents }): MissingCharge => ({
          recurringId: row.id,
          name: row.name,
          income,
          date,
          amountCents,
          currency: row.currency,
          similarDate: alike.find((tx) => Math.abs(daysBetween(tx.date, date)) <= SIMILAR_DAYS)?.date ?? null,
        }));
    })
    .sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));
}

async function openSplits(splits: readonly SplitExpense[], to: ISODate, fx: FxConverter): Promise<OpenSplits | null> {
  const open = splits.filter((split) => split.date <= to && !balance(split).settled);
  if (open.length === 0) return null;
  const { owedCents } = await summarizeSplits(open, fx.convert);
  return { count: open.length, owedCents, claims: pendingClaims(open) };
}

export async function pendingIn(
  { transactions, recurring, splits }: { transactions: readonly Transaction[]; recurring: readonly RecurringExpense[]; splits: readonly SplitExpense[] },
  month: DateRange,
  /** El día de la persona: es el que decide qué recurrentes ya tocaban. */
  today: ISODate,
  fx: FxConverter,
): Promise<Pending> {
  return { unsorted: unsortedIn(transactions, month), missing: missingIn(recurring, transactions, month, today), splits: await openSplits(splits, month.to, fx) };
}
