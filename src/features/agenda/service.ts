import "server-only";
import type { FxConverter } from "@/features/transactions/queries";
import { tables } from "@/lib/db";
import type { MoneyAccount } from "@/lib/db/schema";
import { addMonths, endOfMonth, monthKey, type ISODate } from "@/lib/dates";
import { describeError } from "@/server/api";
import { loadTransactions } from "@/server/transactions";
import { forecastAccounts, type AccountForecast } from "./forecast";
import { agendaSources } from "./sources";
import type { AgendaContext, AgendaEvent, AgendaSource } from "./types";

/** Hasta dónde se puede mirar desde el mes en curso. */
export const MONTHS_BACK = 24;
export const MONTHS_AHEAD = 24;

export interface Agenda {
  /** Lo del mes, por orden. */
  events: AgendaEvent[];
  /** Todo lo que espera confirmación, sea del mes que sea. */
  pending: AgendaEvent[];
  /** Lo del mes en la moneda principal, sin contar lo saltado. */
  totals: { incomeCents: number; expenseCents: number; approximate: boolean };
  /** null en un mes que ya pasó o si no hay cuentas. */
  forecast: { accounts: AccountForecast[]; unassigned: number; until: ISODate } | null;
  hasAccounts: boolean;
  /** Alguna fuente ha fallado: puede faltar algo. */
  incomplete: boolean;
}

const byDate = (a: AgendaEvent, b: AgendaEvent) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title);

async function loadEvents(sources: readonly AgendaSource[], context: AgendaContext): Promise<{ events: AgendaEvent[]; incomplete: boolean }> {
  const results = await Promise.allSettled(sources.map((source) => source.load(context)));
  results.forEach((r, i) => {
    if (r.status === "rejected") console.error(`[agenda] la fuente ${sources[i].id} ha fallado:`, describeError(r.reason));
  });
  return { events: results.flatMap((r) => (r.status === "fulfilled" ? r.value : [])).sort(byDate), incomplete: results.some((r) => r.status === "rejected") };
}

export interface AgendaRequest {
  /** "YYYY-MM", ya comprobado. */
  month: string;
  /** El día de la persona. */
  today: ISODate;
  accounts: readonly MoneyAccount[];
  fx: FxConverter;
}

export async function loadAgenda(userId: string, { month, today, accounts, fx }: AgendaRequest, sources: readonly AgendaSource[] = agendaSources): Promise<Agenda> {
  const [transactions, transfers] = await Promise.all([loadTransactions(userId), tables.transfers.all(userId)]);
  const first = `${month}-01`;
  const until = endOfMonth(first);
  const past = month < monthKey(today);
  // Para saber cómo se llega a un mes futuro hace falta todo lo que hay por medio.
  const { events, incomplete } = await loadEvents(sources, { userId, today, from: first < today ? first : today, to: until, transactions });
  const ofMonth = events.filter((e) => monthKey(e.date) === month);

  const totals = { incomeCents: 0, expenseCents: 0 };
  for (const e of ofMonth) {
    if (e.kind === "info" || e.amountCents === null || e.status === "skipped") continue;
    totals[e.kind === "income" ? "incomeCents" : "expenseCents"] += await fx.convert(e.amountCents, e.currency);
  }
  return {
    events: ofMonth,
    pending: events.filter((e) => e.status === "pending"),
    totals: { ...totals, approximate: fx.approximate },
    forecast: past || accounts.length === 0 ? null : { ...forecastAccounts(accounts, transactions, transfers, events, today, until), until },
    hasAccounts: accounts.length > 0,
    incomplete,
  };
}

/** Mes pedido en la dirección, o el de hoy si falta, no vale o queda demasiado lejos. */
export function agendaMonth(requested: string | null, today: ISODate): { month: string; min: string; max: string } {
  const min = monthKey(addMonths(today, -MONTHS_BACK));
  const max = monthKey(addMonths(today, MONTHS_AHEAD));
  const valid = requested !== null && /^\d{4}-(0[1-9]|1[0-2])$/.test(requested) && requested >= min && requested <= max;
  return { month: valid ? requested : monthKey(today), min, max };
}
