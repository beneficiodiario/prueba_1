import { isIncome, isFinished } from "@/features/recurring/calc";
import { GRACE_DAYS, RHYTHMS } from "@/features/recurring/detect";
import { frequencyOf, periodsPerYear } from "@/features/recurring/schedule";
import { merchantKey, sameMerchant } from "@/features/transactions/import/match";
import type { DateRange } from "@/features/transactions/queries";
import type { RecurringExpense, RecurringFrequency, Transaction } from "@/lib/db/schema";
import { addDays, addMonths, daysBetween, type ISODate } from "@/lib/dates";
import { foldText } from "@/lib/fold";
import { searchFor } from "./changes";

/**
 * Qué ha pasado en el mes con las suscripciones y demás cuotas fijas: cuáles han subido, cuáles son nuevas,
 * cuáles han dejado de cobrarse y cuáles se han cobrado dos veces. Todo sale de lo apuntado: no se consulta
 * ningún precio.
 *
 * Una cuota y un recibo variable se distinguen por el importe. Una cuota repite el mismo, céntimo a céntimo,
 * hasta que sube; la luz o el agua cambian en cada recibo, así que pagar más un mes es consumo, no una subida.
 * Por eso solo se llama subida a lo que cambia después de haber sido fijo:
 * - si es una suscripción o un seguro (por su categoría o por su recurrente), basta con que las dos veces
 *   anteriores costaran lo mismo, o con la anterior si solo hay una;
 * - en todo lo demás, suministros incluidos, hacen falta tres veces seguidas con el mismo importe.
 * Una tarifa plana de internet cumple lo segundo; un recibo de la luz, no.
 */

const DECLARED_CATEGORIES: readonly string[] = ["suscripciones", "seguros"];
const DECLARED_KINDS: readonly string[] = ["subscription", "insurance"];
/** Veces iguales seguidas para dar por fija una cuota que nadie ha clasificado como tal. */
const STEADY_TIMES = 3;
/** Cobros de cada comercio con los que se mide cada cuánto llega, los más recientes. */
const SAMPLE = 6;
/** De 33,33 a 33,34 no es una subida: es un redondeo. */
const MIN_RISE = 0.01;
/** Dos cobros iguales a esta distancia, en algo que se paga cada mes o más, son uno repetido. */
const TWICE_DAYS = 10;
/** Sin saber aún cada cuánto se paga, solo si caen casi el mismo día. */
const TWICE_DAYS_UNKNOWN = 3;
/** Historia que tiene que haber antes de un cobro para poder decir que es nuevo: un mes y unos días. */
const KNOWN_DAYS = 35;

interface Named {
  name: string;
  currency: string;
  /** Lo que hay que buscar en Movimientos para verlo. */
  search: string | null;
}

export interface PriceRise extends Named {
  date: ISODate;
  nowCents: number;
  beforeCents: number;
  frequency: RecurringFrequency;
  /** Lo que la diferencia supone en un año. */
  yearlyCents: number;
}

export interface NewCharge extends Named {
  date: ISODate;
  amountCents: number;
}

export interface StoppedCharge extends Named {
  amountCents: number;
  lastDate: ISODate;
  /** Cuándo tocaba. */
  expectedDate: ISODate;
}

export interface DoubleCharge extends Named {
  amountCents: number;
  dates: [ISODate, ISODate];
  /** Uno lo apuntó un recurrente y el otro no: puede ser el mismo cobro apuntado dos veces. */
  bookedTwice: boolean;
}

export interface SubscriptionChanges {
  rises: PriceRise[];
  added: NewCharge[];
  stopped: StoppedCharge[];
  twice: DoubleCharge[];
}

/** Un cobro con el nombre por el que se le reconoce. */
interface Charge {
  tx: Transaction;
  key: string;
  name: string;
  row: RecurringExpense | null;
  /** Es una suscripción o un seguro, por su categoría o por su recurrente. */
  declared: boolean;
}

const RECURRING_ID = /^rec-(.+)-\d{4}-\d{2}-\d{2}$/;
const isBooked = (tx: Pick<Transaction, "id">): boolean => tx.id.startsWith("rec-");
const keyOf = (name: string): string => merchantKey(name) || foldText(name).trim();

function toCharges(transactions: readonly Transaction[], rows: readonly RecurringExpense[], today: ISODate): Charge[] {
  const byId = new Map(rows.map((row) => [row.id, row]));
  const named = rows.filter((row) => !isIncome(row)).map((row) => ({ row, key: keyOf(row.name) }));
  const rowOfKey = new Map<string, RecurringExpense | null>();
  const charges: Charge[] = [];
  for (const tx of transactions) {
    if (tx.kind !== "expense" || tx.date > today || tx.amountCents <= 0) continue;
    const own = byId.get(RECURRING_ID.exec(tx.id)?.[1] ?? "");
    // El nombre de hoy: si el recurrente se renombró, sus cobros anteriores siguen siendo suyos.
    const name = (own?.name ?? tx.merchant ?? "").trim();
    const key = keyOf(name);
    if (!key) continue;
    if (!rowOfKey.has(key)) rowOfKey.set(key, named.find((n) => sameMerchant(n.key, key))?.row ?? null);
    const row = own ?? rowOfKey.get(key) ?? null;
    charges.push({ tx, key, name, row, declared: DECLARED_CATEGORIES.includes(tx.categoryId) || DECLARED_KINDS.includes(row?.kind ?? "") });
  }
  return charges.sort((a, b) => a.tx.date.localeCompare(b.tx.date) || a.tx.createdAt - b.tx.createdAt);
}

/** Junta lo que es del mismo comercio aunque el banco lo escriba distinto: «Netflix» y «NETFLIX.COM AMSTERDAM». */
function byMerchant(charges: readonly Charge[]): Charge[][] {
  const groups = new Map<string, Charge[]>();
  for (const charge of charges) {
    const group = groups.get(charge.key);
    if (group) group.push(charge);
    else groups.set(charge.key, [charge]);
  }
  // De los nombres cortos a los largos, y mirando solo los que empiezan por una palabra del largo: comparar todos con todos sería lento.
  const byFirstWord = new Map<string, string[]>();
  for (const key of [...groups.keys()].sort((a, b) => a.length - b.length || a.localeCompare(b))) {
    const words = key.split(" ");
    const shorter = words.flatMap((word) => byFirstWord.get(word) ?? []).find((candidate) => sameMerchant(candidate, key));
    if (shorter) {
      groups.get(shorter)?.push(...(groups.get(key) ?? []));
      groups.delete(key);
    } else byFirstWord.set(words[0], [...(byFirstWord.get(words[0]) ?? []), key]);
  }
  return [...groups.values()].map((group) => group.sort((a, b) => a.tx.date.localeCompare(b.tx.date) || a.tx.createdAt - b.tx.createdAt));
}

/** Cobros de una misma cuota y cada cuánto llegan. */
interface Series {
  charges: Charge[];
  frequency: RecurringFrequency;
}

const sameAmount = (a: Charge, b: Charge): boolean => a.tx.amountCents === b.tx.amountCents && a.tx.currency === b.tx.currency;

/** Sin los repetidos: dos cobros iguales casi seguidos cuentan como uno para medir cada cuánto llega. */
const withoutTwice = (charges: readonly Charge[]): Charge[] =>
  charges.filter((charge, i) => i === 0 || !sameAmount(charges[i - 1], charge) || daysBetween(charges[i - 1].tx.date, charge.tx.date) > TWICE_DAYS);

/** Cada cuánto llega, si los últimos cobros van a un ritmo reconocible. Se perdona un hueco suelto. */
function frequencyFrom(charges: readonly Charge[]): RecurringFrequency | null {
  const dates = charges.slice(-SAMPLE).map((c) => c.tx.date);
  const gaps = dates.slice(1).map((date, i) => daysBetween(dates[i], date));
  if (gaps.length === 0) return null;
  const usual = [...gaps].sort((a, b) => a - b)[Math.floor((gaps.length - 1) / 2)];
  const rhythm = RHYTHMS.find(({ gap: [min, max] }) => usual >= min && usual <= max);
  if (!rhythm) return null;
  const regular = gaps.filter((gap) => gap >= rhythm.gap[0] && gap <= rhythm.gap[1]).length;
  return regular >= gaps.length - 1 && regular > 0 ? rhythm.frequency : null;
}

function seriesFrom(charges: Charge[]): Series | null {
  for (const list of [charges, withoutTwice(charges)]) {
    const frequency = frequencyFrom(list);
    if (frequency) return { charges: list, frequency };
  }
  return null;
}

/**
 * Las cuotas que hay entre los cobros de un comercio. Donde se paga una cuota también se pueden comprar otras cosas:
 * las suscripciones van siempre aparte del resto y, si así no hay ningún ritmo, se separa por nombre, por categoría
 * y, al final, por importe.
 */
function seriesOf(group: readonly Charge[]): Series[] {
  const found: Series[] = [];
  let rest = [...group];
  const cuts: ((c: Charge) => string)[] = [(c) => `${c.declared}`, (c) => `${c.declared}|${c.key}`, (c) => c.tx.categoryId, (c) => `${c.tx.categoryId}|${c.tx.amountCents}`];
  for (const cut of cuts) {
    const parts = new Map<string, Charge[]>();
    for (const charge of rest) {
      const id = `${charge.tx.currency}|${cut(charge)}`;
      const part = parts.get(id);
      if (part) part.push(charge);
      else parts.set(id, [charge]);
    }
    rest = [];
    for (const part of parts.values()) {
      const series = seriesFrom(part);
      if (series) found.push(series);
      else rest.push(...part);
    }
  }
  return found;
}

/** ¿Costaba siempre lo mismo? Ver la explicación del principio. */
function isSteady(charges: readonly Charge[]): boolean {
  const last = charges.at(-1);
  // En un suministro que apunta la aplicación, el importe que se repite es el previsto, no el del recibo.
  if (!last || (isBooked(last.tx) && last.row?.kind === "utility")) return false;
  const times = last.declared ? Math.min(2, charges.length) : STEADY_TIMES;
  return charges.length >= times && charges.slice(-times).every((c) => sameAmount(c, last));
}

const describe = (charges: readonly Charge[]): Named => {
  const { name, tx } = charges[charges.length - 1];
  return { name, currency: tx.currency, search: searchFor(charges.map((c) => c.tx)) };
};

export interface SubscriptionInput {
  transactions: readonly Transaction[];
  recurring: readonly RecurringExpense[];
  month: DateRange;
  today: ISODate;
}

function riseIn({ charges, frequency }: Series, month: DateRange): PriceRise | null {
  const at = charges.findIndex((c, i) => {
    if (c.tx.date < month.from || c.tx.date > month.to) return false;
    const before = charges.slice(0, i);
    return isSteady(before) && c.tx.amountCents > (before.at(-1)?.tx.amountCents ?? 0) * (1 + MIN_RISE);
  });
  if (at === -1) return null;
  const [now, before] = [charges[at], charges[at - 1]];
  // Si lo ha apuntado un recurrente, manda el ritmo que puso la persona.
  const every = isBooked(now.tx) && now.row ? frequencyOf(now.row) : frequency;
  return {
    ...describe([now]),
    date: now.tx.date,
    nowCents: now.tx.amountCents,
    beforeCents: before.tx.amountCents,
    frequency: every,
    yearlyCents: Math.round((now.tx.amountCents - before.tx.amountCents) * periodsPerYear(every)),
  };
}

function addedIn(group: readonly Charge[], month: DateRange, firstDate: ISODate): NewCharge[] {
  const before = group.filter((c) => c.tx.date < month.from);
  const now = group.filter((c) => c.tx.date >= month.from);
  const lastMonth = before.filter((c) => c.declared && c.tx.date >= addMonths(month.from, -1));
  // Lo que ya llegaba a un ritmo fijo no es nuevo por cambiarlo de categoría.
  const known = before.some((c) => c.declared) || seriesFrom(before) !== null;
  // Donde ya se pagaba algo solo es otra cuota más si las de antes siguen llegando: si falta alguna, puede ser la misma con otro precio.
  const another = lastMonth.length > 0 && lastMonth.every((c) => now.some((n) => sameAmount(n, c)));
  return now
    .filter((charge, i) => {
      if (!charge.declared || daysBetween(firstDate, charge.tx.date) < KNOWN_DAYS) return false;
      const seen = [...before, ...now.slice(0, i)].some((c) => sameAmount(c, charge));
      return !seen && (another || !known);
    })
    .map((charge) => ({ ...describe([charge]), date: charge.tx.date, amountCents: charge.tx.amountCents }));
}

const nextDate = (date: ISODate, { unit, every }: RecurringFrequency): ISODate => (unit === "month" ? addMonths(date, every) : addDays(date, every * 7));

function stoppedIn({ charges, frequency }: Series, group: readonly Charge[], { transactions, month, today }: SubscriptionInput): StoppedCharge | null {
  const last = charges[charges.length - 1];
  if (frequency.unit !== "month" || charges.length < (last.declared ? 2 : STEADY_TIMES) || !(last.declared || isSteady(charges))) return null;
  const expectedDate = nextDate(last.tx.date, frequency);
  const deadline = addDays(expectedDate, GRACE_DAYS);
  if (expectedDate < month.from || expectedDate > month.to || deadline >= today) return null;
  // Seguir comprando en la misma tienda no dice nada de su suscripción; otro cobro de suscripción, o uno igual, sí.
  if (group.some((c) => c.tx.date > last.tx.date && (!last.declared || c.declared || sameAmount(c, last)))) return null;
  // El siguiente ya está apuntado con fecha futura.
  if (transactions.some((tx) => tx.kind === "expense" && tx.date > today && sameMerchant(keyOf((tx.merchant ?? "").trim()), last.key))) return null;
  // Con un recurrente en marcha, el que falta ya sale por confirmar.
  if (last.row && !last.row.pausedOn && !isFinished(last.row, today)) return null;
  // Si después no hay nada más apuntado en esa cuenta, lo que falta es ponerse al día, no el cobro.
  const upToDate = transactions.some((tx) => tx.date > deadline && tx.date <= today && !isBooked(tx) && (!last.tx.accountId || tx.accountId === last.tx.accountId));
  return upToDate ? { ...describe([last]), amountCents: last.tx.amountCents, lastDate: last.tx.date, expectedDate } : null;
}

interface Pair {
  first: Charge;
  second: Charge;
  days: number;
}

/** Cada cobro con el anterior igual, si cae cerca. */
const pairsIn = (group: readonly Charge[]): Pair[] =>
  group.flatMap((second, i) => {
    for (let j = i - 1; j >= 0; j--) {
      const days = daysBetween(group[j].tx.date, second.tx.date);
      if (days > TWICE_DAYS) break;
      if (sameAmount(group[j], second)) return [{ first: group[j], second, days }];
    }
    return [];
  });

const NEVER = -1;

/** Hasta cuántos días de distancia dos cobros iguales son uno repetido. Donde repetir es lo normal, nunca lo son. */
function twiceDays({ first, second }: Pair, series: readonly Series[]): number {
  const own = series.find((s) => s.charges.includes(first) || s.charges.includes(second));
  if (!own) return second.declared ? TWICE_DAYS_UNKNOWN : NEVER;
  return own.frequency.unit === "month" && (second.declared || own.charges.length >= STEADY_TIMES) ? TWICE_DAYS : NEVER;
}

function twiceIn(group: readonly Charge[], series: readonly Series[], { transactions, month }: SubscriptionInput): DoubleCharge[] {
  const pairs = pairsIn(group);
  return pairs.flatMap((pair) => {
    const { first, second, days } = pair;
    if (second.tx.date < month.from) return [];
    const bookedTwice = isBooked(first.tx) !== isBooked(second.tx);
    if (days > Math.max(twiceDays(pair, series), bookedTwice ? TWICE_DAYS_UNKNOWN : NEVER)) return [];
    // Quien paga dos cuotas iguales al mismo sitio las tiene repetidas todos los meses: no es un error.
    if (!bookedTwice && pairs.some((p) => p.second.tx.date < first.tx.date && sameAmount(p.second, second))) return [];
    const refunded = transactions.some(
      (tx) => tx.kind === "income" && tx.date >= first.tx.date && tx.amountCents === second.tx.amountCents && tx.currency === second.tx.currency && sameMerchant(merchantKey(tx.merchant), second.key),
    );
    if (refunded) return [];
    return [{ ...describe([first, second]), amountCents: second.tx.amountCents, dates: [first.tx.date, second.tx.date], bookedTwice }];
  });
}

const byName = (a: Named, b: Named): number => a.name.localeCompare(b.name);

export function subscriptionChanges(input: SubscriptionInput): SubscriptionChanges {
  const { transactions, recurring, month, today } = input;
  const charges = toCharges(transactions, recurring, today);
  const out: SubscriptionChanges = { rises: [], added: [], stopped: [], twice: [] };
  if (charges.length === 0) return out;
  const firstDate = transactions.reduce((first, tx) => (tx.date < first ? tx.date : first), charges[0].tx.date);

  for (const group of byMerchant(charges)) {
    // Para subidas y repetidos solo cuenta lo que había al acabar el mes: el mismo cierre no cambia al mirarlo más tarde.
    const untilMonth = group.filter((c) => c.tx.date <= month.to);
    const series = seriesOf(untilMonth);
    out.rises.push(...series.flatMap((s) => riseIn(s, month) ?? []));
    out.added.push(...addedIn(untilMonth, month, firstDate));
    out.stopped.push(...seriesOf(group).flatMap((s) => stoppedIn(s, group, input) ?? []));
    out.twice.push(...twiceIn(untilMonth, series, input));
  }
  out.rises.sort((a, b) => b.yearlyCents - a.yearlyCents || byName(a, b));
  out.added.sort((a, b) => a.date.localeCompare(b.date) || byName(a, b));
  out.stopped.sort((a, b) => a.expectedDate.localeCompare(b.expectedDate) || byName(a, b));
  out.twice.sort((a, b) => a.dates[1].localeCompare(b.dates[1]) || byName(a, b));
  return out;
}

export const hasSubscriptionChanges = ({ rises, added, stopped, twice }: SubscriptionChanges): boolean => rises.length + added.length + stopped.length + twice.length > 0;
