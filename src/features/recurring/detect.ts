import { merchantKey } from "@/features/transactions/import/match";
import type { RecurringExpense, RecurringFrequency, RecurringKind, Transaction, TransactionKind } from "@/lib/db/schema";
import { addDays, daysBetween, endOfMonth, type ISODate } from "@/lib/dates";
import { foldText } from "@/lib/fold";
import { isIncome, monthlyEquivalent } from "./calc";
import { datesFrom } from "./schedule";

/** Busca en los movimientos ya apuntados lo que parece repetirse. Solo propone: no crea nada. */

export interface Suggestion {
  /** Identifica la propuesta para no repetirla si se descarta. */
  key: string;
  name: string;
  kind: RecurringKind;
  amountCents: number;
  currency: string;
  frequency: RecurringFrequency;
  chargeDay: number;
  /** Próxima vez que tocaría. */
  nextDate: ISODate;
  /** Cuántas veces se ha visto. */
  times: number;
  categoryId: string;
  accountId: string | null;
}

export interface Rhythm {
  frequency: RecurringFrequency;
  /** Días entre una vez y la siguiente. */
  gap: [min: number, max: number];
  /** Cuánto puede alejarse un importe del habitual: la luz varía cada mes; la compra de los sábados no es un recurrente. */
  drift: number;
  minTimes: number;
}

export const RHYTHMS: readonly Rhythm[] = [
  { frequency: { unit: "week", every: 1 }, gap: [6, 8], drift: 0.1, minTimes: 4 },
  { frequency: { unit: "week", every: 2 }, gap: [13, 15], drift: 0.1, minTimes: 4 },
  { frequency: { unit: "month", every: 1 }, gap: [26, 35], drift: 0.4, minTimes: 3 },
  { frequency: { unit: "month", every: 2 }, gap: [56, 66], drift: 0.4, minTimes: 3 },
  { frequency: { unit: "month", every: 3 }, gap: [85, 97], drift: 0.4, minTimes: 3 },
  { frequency: { unit: "month", every: 6 }, gap: [174, 190], drift: 0.4, minTimes: 3 },
  // Con dos veces basta si cuesta casi lo mismo: esperar a la tercera serían dos años.
  { frequency: { unit: "month", every: 12 }, gap: [355, 375], drift: 0.15, minTimes: 2 },
];

/** Movimientos que se miran de cada comercio, los más recientes. */
const SAMPLE = 6;
/** Retraso con el que todavía se cree que va a llegar. */
export const GRACE_DAYS = 10;
const MAX_SUGGESTIONS = 5;

const KIND_OF_CATEGORY: Partial<Record<string, RecurringKind>> = {
  suscripciones: "subscription",
  seguros: "insurance",
  suministros: "utility",
  nomina: "salary",
  alquileres: "rental-income",
};

const median = (values: number[]): number => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

function rhythmOf(list: Transaction[]): Rhythm | null {
  const gaps = list.slice(1).map((tx, i) => daysBetween(list[i].date, tx.date));
  const usual = median(list.map((tx) => tx.amountCents));
  const drift = Math.max(...list.map((tx) => Math.abs(tx.amountCents - usual) / usual));
  return RHYTHMS.find((r) => list.length >= r.minTimes && drift <= r.drift && gaps.every((g) => g >= r.gap[0] && g <= r.gap[1])) ?? null;
}

/** Día del mes en que suele caer. Si siempre es el último, el 31: así no se queda en el 28 después de febrero. */
function usualDay(list: Transaction[]): number {
  if (list.every((tx) => tx.date === endOfMonth(tx.date))) return 31;
  return median(list.map((tx) => Number(tx.date.slice(8))));
}

function suggest(list: Transaction[], key: string, today: ISODate): Suggestion | null {
  const recent = list.slice(-SAMPLE);
  const rhythm = rhythmOf(recent);
  if (!rhythm) return null;
  const last = recent[recent.length - 1];
  const { frequency } = rhythm;
  const chargeDay = frequency.unit === "week" ? Number(last.date.slice(8)) : usualDay(recent);
  // La siguiente a la última vista: unos días de margen, porque el cargo baila si cae en festivo.
  const after = addDays(last.date, Math.floor(rhythm.gap[0] / 2));
  const [nextDate] = datesFrom({ chargeDay, startDate: last.date, endDate: null, frequency, since: last.date }, after);
  if (nextDate < addDays(today, -GRACE_DAYS)) return null;
  const { kind, currency, categoryId, accountId } = last;
  return {
    key,
    name: last.merchant ?? "",
    kind: KIND_OF_CATEGORY[categoryId] ?? (kind === "income" ? "other-income" : "other"),
    amountCents: frequency.unit === "month" && frequency.every === 12 ? last.amountCents : median(recent.map((tx) => tx.amountCents)),
    currency,
    frequency,
    chargeDay,
    nextDate,
    times: list.length,
    categoryId,
    accountId: accountId ?? null,
  };
}

const groupBy = (list: Transaction[], keyOf: (tx: Transaction) => string): Map<string, Transaction[]> => {
  const groups = new Map<string, Transaction[]>();
  for (const tx of list) {
    const key = keyOf(tx);
    const group = groups.get(key);
    if (group) group.push(tx);
    else groups.set(key, [tx]);
  }
  return groups;
};

/** ¿Es el mismo nombre, o uno dentro del otro? «Netflix» y «NETFLIX.COM» lo son. */
function sameName(a: string, b: string): boolean {
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  return short === long || (short.length >= 4 && long.includes(short));
}

/** Apuntados por la aplicación: los de un recurrente y los cobros de una inversión, que ya salen en la agenda. */
const isBooked = ({ id }: Transaction): boolean => id.startsWith("rec-") || id.startsWith("cobro-");

export function detectRecurring(transactions: readonly Transaction[], rows: readonly RecurringExpense[], today: ISODate, dismissed: readonly string[] = []): Suggestion[] {
  const known = rows.map((r) => ({ flow: (isIncome(r) ? "income" : "expense") satisfies TransactionKind, name: foldText(r.name) }));
  const candidates = transactions
    .filter((tx) => tx.merchant && tx.date <= today && tx.amountCents > 0 && !isBooked(tx))
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt);

  const found: Suggestion[] = [];
  // Sin lo que el banco le añade: en un extracto, el número de tarjeta o la fecha cambian cada mes.
  for (const [key, list] of groupBy(candidates, (tx) => `${tx.kind}|${merchantKey(tx.merchant) || foldText(tx.merchant ?? "").trim()}|${tx.currency}`)) {
    const name = key.split("|")[1];
    if (known.some((k) => k.flow === list[0].kind && sameName(k.name, name))) continue;
    const whole = suggest(list, key, today);
    if (whole) found.push(whole);
    // Donde también se compran otras cosas, la cuota se reconoce porque el importe se repite.
    else for (const [amount, same] of groupBy(list, (tx) => String(tx.amountCents))) found.push(...[suggest(same, `${key}|${amount}`, today)].filter((s) => s !== null));
  }
  return found
    .filter((s) => !dismissed.includes(s.key))
    .sort((a, b) => monthlyEquivalent(b.amountCents, b.frequency) - monthlyEquivalent(a.amountCents, a.frequency))
    .slice(0, MAX_SUGGESTIONS);
}
