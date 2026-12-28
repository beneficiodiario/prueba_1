"use client";

import { useMemo, useState } from "react";
import Link from "@/components/host/link";
import { CalendarDays, List, Repeat, TriangleAlert } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import { Button, Card, EmptyState, ListGroup, PageHeader, SegmentedControl, buttonClasses } from "@/components/ui";
import { ChargeSheet, type ChargeRef } from "@/features/recurring/components/charge-sheet";
import { MonthStepper } from "@/features/transactions/components/month-stepper";
import { useUrlParams } from "@/features/transactions/components/use-url-params";
import { formatMonthLabel } from "@/features/transactions/period";
import { cn } from "@/lib/cn";
import { formatDate, formatRelativeDay, monthKey, type ISODate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { routes } from "@/lib/site";
import type { Agenda } from "../service";
import type { AgendaEvent } from "../types";
import { EventRow } from "./event-row";
import { MonthGrid } from "./month-grid";

export type AgendaMode = "lista" | "mes";

export interface AgendaViewProps {
  agenda: Agenda;
  month: string;
  minMonth: string;
  maxMonth: string;
  mode: AgendaMode;
  accountNames: Record<string, string>;
  currency: string;
  today: ISODate;
}

function groupByDay(events: readonly AgendaEvent[]): Map<ISODate, AgendaEvent[]> {
  const days = new Map<ISODate, AgendaEvent[]>();
  for (const event of events) days.set(event.date, [...(days.get(event.date) ?? []), event]);
  return days;
}

export function AgendaView({ agenda, month, minMonth, maxMonth, mode, accountNames, currency, today }: AgendaViewProps) {
  const { t, locale } = useI18n();
  const { update, isPending } = useUrlParams();
  const [charge, setCharge] = useState<{ open: boolean; ref: ChargeRef | null }>({ open: false, ref: null });
  const thisMonth = monthKey(today);
  const isCurrent = month === thisMonth;
  const goTo = (next: string) => update({ mes: next === thisMonth ? null : next });
  const select = (event: AgendaEvent) => {
    if (event.charge) setCharge({ open: true, ref: event.charge });
  };
  const nameOf = (event: AgendaEvent) => (event.accountId ? accountNames[event.accountId] : undefined);
  const row = (event: AgendaEvent, inPendingList = false) => <EventRow key={event.id} event={event} today={today} accountName={nameOf(event)} inPendingList={inPendingList} onSelect={select} />;
  const monthName = formatMonthLabel(month, locale);

  return (
    <>
      <PageHeader
        title={t("Agenda", "Calendar")}
        subtitle={t("Los cobros y pagos que vienen, y cómo quedarán tus cuentas", "What’s coming in and going out, and how it will leave your accounts")}
        actions={
          <Link href={routes.recurring} className={buttonClasses({ size: "sm", variant: "secondary" })}>
            <Repeat />
            {t("Recurrentes", "Recurring")}
          </Link>
        }
      />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <MonthStepper month={month} min={minMonth} max={maxMonth} onChange={goTo} className="sm:w-72" />
        <div className="flex items-center gap-2 sm:ml-auto">
          {!isCurrent && (
            <Button size="sm" variant="ghost" onClick={() => goTo(thisMonth)}>
              {t("Ir a hoy", "Go to today")}
            </Button>
          )}
          <SegmentedControl
            size="sm"
            className="ml-auto"
            ariaLabel={t("Forma de ver la agenda", "Calendar view")}
            value={mode}
            onChange={(next) => update({ vista: next === "lista" ? null : next })}
            options={[
              { value: "lista", label: t("Lista", "List"), icon: <List /> },
              { value: "mes", label: t("Mes", "Month"), icon: <CalendarDays /> },
            ]}
          />
        </div>
      </div>

      {agenda.incomplete && (
        <p role="status" className="mt-4 flex items-start gap-2 rounded-card border border-warning/40 bg-warning/10 p-3.5 text-sm text-warning-fg">
          <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          {t("No hemos podido cargar una parte: puede faltar algo. Vuelve a probar en un rato.", "Part of this couldn’t be loaded, so something may be missing. Try again in a while.")}
        </p>
      )}

      <div aria-busy={isPending} className={cn("mt-5 flex flex-col gap-6 transition-opacity duration-150 lg:grid lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start lg:gap-8", isPending && "opacity-60")}>
        <div className="flex min-w-0 flex-col gap-6">
          {isCurrent && agenda.pending.length > 0 && (
            <section aria-label={t("Por confirmar", "To confirm")}>
              <ListGroup label={t("Por confirmar", "To confirm")}>{agenda.pending.map((e) => row(e, true))}</ListGroup>
            </section>
          )}
          {mode === "mes" ? (
            <MonthPanel key={month} agenda={agenda} month={month} today={today} row={row} />
          ) : (
            <DayList
              // Lo que espera confirmación ya está arriba.
              events={isCurrent ? agenda.events.filter((e) => e.status !== "pending") : agenda.events}
              nothing={agenda.events.length === 0}
              isCurrent={isCurrent}
              monthName={monthName}
              today={today}
              row={row}
            />
          )}
        </div>

        <aside className="flex min-w-0 flex-col gap-4">
          <dl className="grid grid-cols-2 gap-3">
            <Stat label={t("Entra", "Coming in")} value={formatMoney(agenda.totals.incomeCents, currency, { locale })} tone="text-income" />
            <Stat label={t("Sale", "Going out")} value={formatMoney(agenda.totals.expenseCents, currency, { locale })} tone="text-expense" />
          </dl>
          <p className="-mt-1 px-1 text-xs text-fg-subtle">
            {t(`Lo que hay en la agenda de ${monthName}, apuntado o por venir.`, `What’s in the calendar for ${monthName}, recorded or still to come.`)}
            {agenda.totals.approximate && ` ${t("Falta algún tipo de cambio: es aproximado.", "An exchange rate is missing, so it’s approximate.")}`}
          </p>
          <Forecast agenda={agenda} today={today} />
        </aside>
      </div>

      <ChargeSheet charge={charge.ref} open={charge.open} today={today} onClose={() => setCharge((c) => ({ ...c, open: false }))} />
    </>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone: string }) {
  return (
    <div className="min-w-0 rounded-card border border-line bg-surface p-4 shadow-e1">
      <dt className="text-sm text-fg-muted">{label}</dt>
      <dd className={cn("money mt-1 text-[clamp(1rem,5vw,1.25rem)] font-bold [overflow-wrap:anywhere]", tone)}>{value}</dd>
    </div>
  );
}

type RenderRow = (event: AgendaEvent) => React.ReactNode;

function DayList({ events, nothing, isCurrent, monthName, today, row }: { events: AgendaEvent[]; nothing: boolean; isCurrent: boolean; monthName: string; today: ISODate; row: RenderRow }) {
  const { t, locale } = useI18n();
  if (nothing) {
    return (
      <EmptyState
        icon={<CalendarDays />}
        title={t(`Nada en ${monthName}`, `Nothing in ${monthName}`)}
        description={t("Aquí salen los cobros y pagos que se repiten, y los vencimientos e intereses de tus inversiones. Añade los primeros en Recurrentes.", "Payments and income that repeat show up here, along with your investments’ maturities and interest. Add the first ones in Recurring.")}
        action={
          <Link href={routes.recurring} className={buttonClasses({ variant: "soft" })}>
            {t("Ir a Recurrentes", "Go to Recurring")}
          </Link>
        }
        className="rounded-card border border-dashed border-line-strong"
      />
    );
  }
  const days = (list: AgendaEvent[]) =>
    [...groupByDay(list)].map(([date, items]) => (
      <ListGroup key={date} label={<span className="inline-block first-letter:uppercase">{formatRelativeDay(date, today, locale)}</span>}>
        {items.map((e) => row(e))}
      </ListGroup>
    ));
  if (!isCurrent) return <div className="flex flex-col gap-4">{days(events)}</div>;

  const coming = events.filter((e) => e.date >= today);
  const before = events.filter((e) => e.date < today);
  return (
    <>
      <section aria-labelledby="agenda-viene" className="flex flex-col gap-4">
        <h2 id="agenda-viene" className="px-1 font-display text-lg font-bold text-fg">
          {t("Lo que viene", "Coming up")}
        </h2>
        {coming.length > 0 ? days(coming) : <p className="px-1 text-sm text-fg-muted">{t("Nada más hasta fin de mes.", "Nothing else until the end of the month.")}</p>}
      </section>
      {before.length > 0 && (
        <section aria-labelledby="agenda-pasado" className="flex flex-col gap-4">
          <h2 id="agenda-pasado" className="px-1 font-display text-lg font-bold text-fg">
            {t("Antes, este mes", "Earlier this month")}
          </h2>
          {days(before)}
        </section>
      )}
    </>
  );
}

function MonthPanel({ agenda, month, today, row }: { agenda: Agenda; month: string; today: ISODate; row: RenderRow }) {
  const { t, locale } = useI18n();
  const byDay = useMemo(() => groupByDay(agenda.events), [agenda.events]);
  const [selected, setSelected] = useState<ISODate>(() => (monthKey(today) === month ? today : (agenda.events[0]?.date ?? `${month}-01`)));
  const events = byDay.get(selected) ?? [];
  return (
    <>
      <Card padding="none" className="p-2 sm:p-4">
        <MonthGrid month={month} today={today} selected={selected} byDay={byDay} onSelect={setSelected} />
      </Card>
      <section aria-live="polite">
        {events.length > 0 ? (
          <ListGroup label={<span className="inline-block first-letter:uppercase">{formatDate(selected, "long", locale)}</span>}>{events.map((e) => row(e))}</ListGroup>
        ) : (
          <p className="px-1 text-sm text-fg-muted">{t(`Nada el ${formatDate(selected, "long", locale)}.`, `Nothing on ${formatDate(selected, "long", locale)}.`)}</p>
        )}
      </section>
    </>
  );
}

function Forecast({ agenda, today }: { agenda: Agenda; today: ISODate }) {
  const { t, locale } = useI18n();
  const { forecast, hasAccounts } = agenda;
  if (!hasAccounts) {
    return (
      <Card className="flex flex-col items-start gap-3">
        <p className="text-sm text-fg-muted">{t("Crea una cuenta y elígela en tus recurrentes para ver cómo quedará su saldo.", "Create an account and pick it in your recurring items to see how its balance will end up.")}</p>
        <Link href={routes.accounts} className={buttonClasses({ size: "sm", variant: "soft" })}>
          {t("Ir a Cuentas", "Go to Accounts")}
        </Link>
      </Card>
    );
  }
  if (!forecast) return null;
  return (
    <section aria-labelledby="agenda-saldo">
      <h2 id="agenda-saldo" className="mb-2 px-1 text-[13px] font-medium text-fg-subtle">
        {t(`Saldo previsto el ${formatDate(forecast.until, "medium", locale)}`, `Expected balance on ${formatDate(forecast.until, "medium", locale)}`)}
      </h2>
      <ul className="divide-y divide-line/80 overflow-hidden rounded-card border border-line bg-surface shadow-e1">
        {forecast.accounts.map((a) => {
          // Una tarjeta ya va en negativo: solo avisa la que hoy tiene saldo y se quedaría sin él.
          const overdrawn = a.todayCents >= 0 && a.lowestCents < 0;
          return (
            <li key={a.id} className="px-4 py-3">
              <div className="flex items-start justify-between gap-3">
                <span className="min-w-0 text-[15px] font-medium leading-snug text-fg [overflow-wrap:anywhere]">{a.name}</span>
                <span className="money shrink-0 font-semibold text-fg">{formatMoney(a.endCents, a.currency, { locale })}</span>
              </div>
              <p className="mt-0.5 text-sm text-fg-muted">
                {t("Hoy", "Today")}: <span className="money">{formatMoney(a.todayCents, a.currency, { locale })}</span>
              </p>
              {overdrawn && (
                <p className="mt-1.5 flex items-start gap-1.5 text-sm font-medium text-danger-fg">
                  <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
                  <span>
                    {a.lowestDate === today
                      ? t(`Con lo que falta por confirmar, bajaría a ${formatMoney(a.lowestCents, a.currency, { locale })}`, `With what’s left to confirm, it would drop to ${formatMoney(a.lowestCents, a.currency, { locale })}`)
                      : t(`Bajaría a ${formatMoney(a.lowestCents, a.currency, { locale })} el ${formatDate(a.lowestDate, "medium", locale)}`, `It would drop to ${formatMoney(a.lowestCents, a.currency, { locale })} on ${formatDate(a.lowestDate, "medium", locale)}`)}
                  </span>
                </p>
              )}
            </li>
          );
        })}
      </ul>
      <p className="mt-2 px-1 text-xs text-fg-subtle">
        {t("Cuenta lo que ya has apuntado y lo previsto en la agenda; no los gastos que aún no conoces.", "It counts what you’ve recorded and what’s in the calendar, not expenses you don’t know about yet.")}
        {forecast.unassigned > 0 &&
          ` ${forecast.unassigned === 1 ? t("Hay 1 previsto sin cuenta que no entra aquí.", "1 upcoming item has no account and isn’t included.") : t(`Hay ${forecast.unassigned} previstos sin cuenta que no entran aquí.`, `${forecast.unassigned} upcoming items have no account and aren’t included.`)}`}
      </p>
    </section>
  );
}
