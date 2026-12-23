import "server-only";
import { createFxConverter, getBudgetsWithProgress, type MovementsData } from "@/features/transactions/queries";
import type { MoneyAccount, MoneyTransfer, Transaction } from "@/lib/db/schema";
import { APP_TIME_ZONE, addDays, dateInTimeZone, daysBetween, endOfMonth, monthKey, type ISODate } from "@/lib/dates";
import { foldText } from "@/lib/fold";
import { countsForGoals, toMinutes, type DayFacts, type GoalNeed, type Purchase } from "../rules";
import { goalUnitCents } from "../text";

/** Lo que ha apuntado la persona, cargado una sola vez. */
export interface DailyData extends MovementsData {
  accounts: readonly Pick<MoneyAccount, "id" | "kind">[];
  transfers: readonly MoneyTransfer[];
  currency: string;
  /** Huso de quien mira: en Canarias, apuntar algo a las 11:05 no es apuntarlo a las 12:05. */
  timeZone: string;
}

const AVERAGE_DAYS = 30;
const HISTORY_DAYS = 7;
const MINUTES_PER_DAY = 24 * 60;

export function minutesInZone(instant: Date, timeZone: string = APP_TIME_ZONE): number {
  return toMinutes(new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(instant));
}

/** Gastos suyos que cuentan para las metas: ni recibos ni lo que apuntan otros en una cuenta compartida. */
export const isGoalPurchase = (tx: Transaction): boolean => tx.kind === "expense" && !tx.createdBy && countsForGoals(tx);

const place = (merchant: string | null) => (merchant && foldText(merchant).trim()) || null;

export async function dayFacts(userId: string, data: DailyData, date: ISODate): Promise<DayFacts> {
  const { currency, timeZone } = data;
  const fx = createFxConverter(currency, data.fxCache);
  const purchases = data.transactions.filter(isGoalPurchase);
  const centsOn = new Map<ISODate, number[]>();
  const windowStart = addDays(date, -AVERAGE_DAYS);
  let firstDay = date;
  for (const tx of purchases) {
    if (tx.date < firstDay) firstDay = tx.date;
    if (tx.date < windowStart || tx.date >= date) continue;
    const cents = await fx.convert(tx.amountCents, tx.currency);
    centsOn.set(tx.date, [...(centsOn.get(tx.date) ?? []), cents]);
  }
  const sum = (list: readonly number[]) => list.reduce((total, cents) => total + cents, 0);
  const yesterday = centsOn.get(addDays(date, -1)) ?? [];

  const savings = new Set(data.accounts.filter((a) => a.kind === "savings").map((a) => a.id));
  let savedCents = 0;
  for (const transfer of data.transfers) {
    const intoSavings = transfer.toAccountId !== null && savings.has(transfer.toAccountId);
    // Mover dinero de una cuenta de ahorro a otra no es ahorrar.
    if (transfer.date !== date || !intoSavings || (transfer.fromAccountId && savings.has(transfer.fromAccountId))) continue;
    savedCents += await fx.convert(transfer.receivedCents, transfer.receivedCurrency);
  }

  return {
    purchases: await Promise.all(
      purchases
        .filter((tx) => tx.date === date)
        .map(async (tx): Promise<Purchase> => {
          const createdAt = new Date(tx.createdAt);
          return {
            id: tx.id,
            categoryId: tx.categoryId,
            cents: await fx.convert(tx.amountCents, tx.currency),
            minutes: tx.time ? toMinutes(tx.time) : null,
            place: place(tx.merchant),
            method: tx.paymentMethod,
            receipt: tx.receiptId !== null,
            note: Boolean(tx.note?.trim()),
            account: Boolean(tx.accountId),
            loggedAt: daysBetween(date, dateInTimeZone(createdAt, timeZone)) * MINUTES_PER_DAY + minutesInZone(createdAt, timeZone),
          };
        }),
    ),
    unitCents: goalUnitCents(currency),
    savedCents,
    yesterdayCents: sum(yesterday),
    yesterdayCount: yesterday.length,
    yesterdayMaxCents: Math.max(0, ...yesterday),
    weekAgoCents: sum(centsOn.get(addDays(date, -7)) ?? []),
    averageCents: sum([...centsOn.values()].flat()) / Math.min(AVERAGE_DAYS, Math.max(1, daysBetween(firstDay, date))),
    onPace: await isOnPace(userId, data, date),
  };
}

/** Ningún presupuesto lleva gastada más parte del límite que la parte del mes que ha pasado. */
async function isOnPace(userId: string, data: DailyData, date: ISODate): Promise<boolean> {
  if (data.budgets.length === 0) return false;
  const transactions = data.transactions.filter((tx) => tx.date <= date);
  const progress = await getBudgetsWithProgress(userId, monthKey(date), data.currency, { ...data, transactions });
  const elapsed = Number(date.slice(8)) / Number(endOfMonth(date).slice(8));
  return progress.every((b) => b.ratio <= elapsed);
}

/** Qué tipos de meta le sirven ese día. */
export function needsMet(data: DailyData, facts: DayFacts, date: ISODate): Set<GoalNeed> {
  const met = new Set<GoalNeed>();
  if (facts.yesterdayCount > 0) met.add("yesterday");
  if (data.transactions.some((tx) => isGoalPurchase(tx) && tx.date <= addDays(date, -HISTORY_DAYS))) met.add("history");
  if (data.accounts.length > 0) met.add("accounts");
  if (data.accounts.some((a) => a.kind === "savings") && data.accounts.length > 1) met.add("savings");
  if (data.budgets.length > 0) met.add("budget");
  return met;
}

