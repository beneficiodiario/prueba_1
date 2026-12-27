import "server-only";
import type { FxConverter } from "@/features/transactions/queries";
import { tables } from "@/lib/db";
import type { MoneyAccount } from "@/lib/db/schema";
import { endOfMonth, monthKey, type ISODate } from "@/lib/dates";
import { describeError } from "@/server/api";
import { loadTransactions } from "@/server/transactions";
import { forecastAccounts } from "./forecast";
import { MONTHS_AHEAD, MONTHS_BACK, agendaMonth, byDate, type Agenda } from "./month";
import { agendaSources } from "./sources";
import type { AgendaContext, AgendaEvent, AgendaSource } from "./types";

export { MONTHS_AHEAD, MONTHS_BACK, agendaMonth, type Agenda };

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
