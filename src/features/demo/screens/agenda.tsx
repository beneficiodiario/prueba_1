import { AgendaView, type AgendaViewProps } from "@/features/agenda/components/agenda-view";
import { forecastAccounts } from "@/features/agenda/forecast";
import { agendaMonth, type Agenda } from "@/features/agenda/month";
import { SAMPLE_CURRENCY } from "@/features/onboarding/sample-book";
import { agendaEvents, sum } from "@/features/onboarding/sample-totals";
import { endOfMonth, monthKey } from "@/lib/dates";
import type { DemoState } from "../state";
import type { ScreenProps, View } from "./types";

/** Igual que `agenda/service.ts`, con todo en una moneda. */
function agendaOf(state: DemoState, { today, lang }: View, month: string): Agenda {
  const first = `${month}-01`;
  const until = endOfMonth(first);
  // Para saber cómo se llega a un mes futuro hace falta todo lo que hay por medio.
  const events = agendaEvents(state, { today, from: first < today ? first : today, to: until }, lang);
  const ofMonth = events.filter((e) => monthKey(e.date) === month);
  const total = (kind: "income" | "expense") => sum(ofMonth.filter((e) => e.kind === kind && e.status !== "skipped"), (e) => e.amountCents ?? 0);
  return {
    events: ofMonth,
    pending: events.filter((e) => e.status === "pending"),
    totals: { incomeCents: total("income"), expenseCents: total("expense"), approximate: false },
    forecast: month < monthKey(today) ? null : { ...forecastAccounts(state.accounts, state.transactions, state.transfers, events, today, until), until },
    hasAccounts: true,
    incomplete: false,
  };
}

/** Igual que `app/agenda/page.tsx`. */
export function agendaProps(state: DemoState, view: View, params: URLSearchParams): AgendaViewProps {
  const { month, min, max } = agendaMonth(params.get("mes"), view.today);
  return {
    agenda: agendaOf(state, view, month),
    month,
    minMonth: min,
    maxMonth: max,
    mode: params.get("vista") === "mes" ? "mes" : "lista",
    accountNames: Object.fromEntries(state.accounts.map((a) => [a.id, a.name])),
    currency: SAMPLE_CURRENCY,
    today: view.today,
  };
}

export default function AgendaScreen({ state, view, params }: ScreenProps) {
  return <AgendaView {...agendaProps(state, view, params)} />;
}
