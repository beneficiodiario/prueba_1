"use client";

import { Suspense, useState, useTransition } from "react";
import Link from "@/components/host/link";
import { useRouter } from "@/components/host/navigation";
import { CalendarDays, Check, Play, Plus, Repeat, Zap } from "lucide-react";
import { useAction } from "@/components/host/host";
import { useI18n } from "@/components/i18n/provider";
import { CategoryIcon } from "@/components/category-icon";
import { Badge, Button, Card, EmptyState, IconTile, PageHeader, ProgressBar, buttonClasses, toast } from "@/components/ui";
import type { AccountOption } from "@/features/accounts/calc";
import type { RecurringExpense } from "@/lib/db/schema";
import { findCategory, type Category } from "@/lib/categories";
import { daysBetween, formatDate, type ISODate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { routes } from "@/lib/site";
import { pauseRecurringAction } from "../actions";
import {
  chargeAmount,
  dueAmount,
  isAutomatic,
  isFinished,
  isIncome,
  nextCharge,
  overdueCharges,
  recurringKind,
  remainingPayments,
  remainingTotal,
  splitCharge,
  totalPayments,
  type summarize,
} from "../calc";
import type { Suggestion } from "../detect";
import { everyLabel } from "../labels";
import { frequencyOf, isMonthly } from "../schedule";
import { ChargeSheet, type ChargeRef } from "./charge-sheet";
import { RecurringSheet, type RecurringDraft } from "./recurring-sheet";
import { Suggestions } from "./suggestions";

export interface RecurringViewProps {
  rows: RecurringExpense[];
  /** Ya convertidos a `currency`. */
  totals: ReturnType<typeof summarize> & { approximate: boolean };
  /** Llegan después: hay que leer todos los movimientos. */
  suggestions: Promise<Suggestion[]>;
  categories: Category[];
  accounts: AccountOption[];
  currency: string;
  today: ISODate;
}

/** Con menos días que estos, lo próximo se resalta. */
const SOON_DAYS = 5;

const draftOf = ({ name, kind, amountCents, currency, frequency, chargeDay, nextDate, categoryId, accountId }: Suggestion): RecurringDraft => ({
  name, kind, amountCents, currency, frequency, chargeDay, startDate: nextDate, categoryId, accountId,
});

export function RecurringView({ rows, totals, suggestions, categories, accounts, currency, today }: RecurringViewProps) {
  const { t } = useI18n();
  const [editing, setEditing] = useState<{ open: boolean; row: RecurringExpense | null; draft: RecurringDraft | null; key: number }>({ open: false, row: null, draft: null, key: 0 });
  const [charge, setCharge] = useState<{ open: boolean; ref: ChargeRef | null }>({ open: false, ref: null });
  const open = (row: RecurringExpense | null, draft: RecurringDraft | null = null) => setEditing((e) => ({ open: true, row, draft, key: e.key + 1 }));

  const finished = rows.filter((r) => isFinished(r, today));
  const live = rows.filter((r) => !finished.includes(r));
  const running = live.filter((r) => !r.pausedOn);
  const groups = [
    { id: "expense", title: t("Gastos", "Expenses"), rows: running.filter((r) => !isIncome(r)) },
    { id: "income", title: t("Ingresos", "Income"), rows: running.filter(isIncome) },
    { id: "paused", title: t("En pausa", "Paused"), rows: live.filter((r) => r.pausedOn) },
    { id: "finished", title: t("Terminados", "Finished"), rows: finished },
  ].filter((g) => g.rows.length > 0);

  return (
    <>
      <PageHeader
        title={t("Recurrentes", "Recurring")}
        subtitle={t("Los gastos e ingresos que se repiten: hipoteca, seguros, suscripciones, nómina…", "Expenses and income that repeat: mortgage, insurance, subscriptions, salary…")}
        actions={
          rows.length > 0 ? (
            <>
              <Link href={routes.agenda} className={buttonClasses({ size: "sm", variant: "secondary" })}>
                <CalendarDays />
                {t("Agenda", "Calendar")}
              </Link>
              <Button size="sm" leftIcon={<Plus strokeWidth={2.6} />} onClick={() => open(null)}>
                {t("Nuevo", "New")}
              </Button>
            </>
          ) : undefined
        }
      />

      <div className="flex flex-col gap-5">
        {rows.length === 0 ? (
          <EmptyState
            icon={<Repeat />}
            title={t("Sin recurrentes", "Nothing recurring yet")}
            description={t("Añade una vez la hipoteca, el seguro del coche o la nómina y verás cuánto entra y sale cada mes, cuánto te queda por pagar y qué viene después.", "Add your mortgage, car insurance or salary once and see how much comes in and goes out each month, how much you have left to pay and what’s next.")}
            action={
              <Button leftIcon={<Plus strokeWidth={2.6} />} onClick={() => open(null)}>
                {t("Añadir el primero", "Add your first")}
              </Button>
            }
            className="rounded-card border border-dashed border-line-strong"
          />
        ) : (
          <Totals totals={totals} currency={currency} />
        )}

        <Suspense fallback={null}>
          <Suggestions suggestions={suggestions} onAdd={(s) => open(null, draftOf(s))} />
        </Suspense>

        {groups.map((group) => (
          <section key={group.id} aria-labelledby={`recurrentes-${group.id}`} className="flex flex-col gap-3">
            <h2 id={`recurrentes-${group.id}`} className="px-1 text-sm font-semibold text-fg-muted">
              {group.title}
            </h2>
            <ul className="flex flex-col gap-3">
              {group.rows.map((row) => (
                <li key={row.id}>
                  <RecurringRow
                    row={row}
                    category={findCategory(row.categoryId, categories, recurringKind(row.kind).flow)}
                    today={today}
                    onEdit={() => open(row)}
                    onCharge={(ref) => setCharge({ open: true, ref })}
                  />
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>

      <RecurringSheet
        key={editing.key}
        open={editing.open}
        row={editing.row}
        current={editing.row && (rows.find((r) => r.id === editing.row?.id) ?? editing.row)}
        draft={editing.draft}
        categories={categories}
        accounts={accounts}
        baseCurrency={currency}
        today={today}
        onClose={() => setEditing((e) => ({ ...e, open: false }))}
      />
      <ChargeSheet charge={charge.ref} open={charge.open} today={today} onClose={() => setCharge((c) => ({ ...c, open: false }))} />
    </>
  );
}

function Totals({ totals, currency }: Pick<RecurringViewProps, "totals" | "currency">) {
  const { t, locale } = useI18n();
  const money = (cents: number) => formatMoney(cents, currency, { locale });
  const hasIncome = totals.incomeMonthlyCents > 0;
  return (
    <>
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={hasIncome ? t("Gastos al mes", "Expenses a month") : t("Al mes", "Per month")} value={money(totals.monthlyCents)} hint={hasIncome ? t(`${money(totals.yearlyCents)} al año`, `${money(totals.yearlyCents)} a year`) : undefined} />
        {hasIncome ? <Stat label={t("Ingresos al mes", "Income a month")} value={money(totals.incomeMonthlyCents)} /> : <Stat label={t("Al año", "Per year")} value={money(totals.yearlyCents)} />}
        <Stat
          label={t("Por pagar este mes", "Due this month")}
          value={money(totals.pendingThisMonthCents)}
          hint={totals.pendingThisMonthCount ? `${totals.pendingThisMonthCount} ${t("por apuntar", "to record")}` : t("Todo al día", "All up to date")}
        />
        <Stat label={t("Deuda pendiente", "Outstanding debt")} value={totals.debtCents > 0 ? money(totals.debtCents) : "—"} />
      </dl>
      {totals.approximate && (
        <p className="px-1 text-sm text-fg-muted">
          {t("Hay recurrentes en otra moneda sin tipo de cambio disponible: el total es aproximado.", "Some items are in a currency with no exchange rate available, so the total is approximate.")}
        </p>
      )}
    </>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="min-w-0 rounded-card border border-line bg-surface p-4 shadow-e1">
      <dt className="text-sm text-fg-muted">{label}</dt>
      <dd className="money mt-1 text-[clamp(1rem,5vw,1.25rem)] font-bold text-fg [overflow-wrap:anywhere]">{value}</dd>
      {hint && <dd className="mt-0.5 text-xs text-fg-subtle">{hint}</dd>}
    </div>
  );
}

function RecurringRow({ row, category, today, onEdit, onCharge }: { row: RecurringExpense; category: Category; today: ISODate; onEdit: () => void; onCharge: (charge: ChargeRef) => void }) {
  const { t, locale, lang } = useI18n();
  const income = isIncome(row);
  const frequency = frequencyOf(row);
  const next = nextCharge(row, today);
  const overdue = overdueCharges(row, today);
  const left = remainingPayments(row, today);
  // En pausa o terminado, sin saldo que enseñar, un «0,00 €» solo confunde.
  const total = income || (row.pendingCents === null && !next) ? null : remainingTotal(row, today);
  const count = row.endDate ? totalPayments(row) : null;
  const progress = count && left !== null && Number.isFinite(left) ? 1 - Math.min(1, left / count) : null;
  const nextSplit = next && row.annualRate ? splitCharge(row, dueAmount(row)) : null;
  const date = (iso: ISODate) => formatDate(iso, "medium", locale);
  const label = recurringKind(row.kind).label[lang];

  return (
    <Card padding="none" className="overflow-hidden">
      <button type="button" onClick={onEdit} className="flex w-full items-start gap-3 p-4 text-left transition-colors hover:bg-surface-sunken/60 sm:p-5">
        <IconTile icon={<CategoryIcon name={category.icon} className="size-5" />} color={category.color} />
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="min-w-0 break-words text-base font-semibold leading-snug text-fg">{row.name}</span>
            {label.toLowerCase() !== row.name.trim().toLowerCase() && <Badge size="sm">{label}</Badge>}
            {row.mode === "auto" && (
              <Badge size="sm" tone="brand" icon={<Zap />}>
                {t("Automático", "Automatic")}
              </Badge>
            )}
          </span>
          <span className="mt-0.5 block text-sm text-fg-muted">
            {overdue.length > 0 ? (
              <span className="font-semibold text-warning-fg">
                {overdue.length === 1 ? t(`Por confirmar: ${date(overdue[0].date)}`, `To confirm: ${date(overdue[0].date)}`) : t(`${overdue.length} por confirmar, desde el ${date(overdue[0].date)}`, `${overdue.length} to confirm, since ${date(overdue[0].date)}`)}
              </span>
            ) : row.pausedOn ? (
              t(`En pausa desde el ${date(row.pausedOn)}`, `Paused since ${date(row.pausedOn)}`)
            ) : next ? (
              <>
                {income ? t("Próximo cobro", "Next income") : t("Próximo cargo", "Next payment")}: <span className={daysBetween(today, next) <= SOON_DAYS ? "font-semibold text-warning-fg" : undefined}>{date(next)}</span>
              </>
            ) : (
              t("Sin nada por venir", "Nothing left to come")
            )}
            {left !== null && Number.isFinite(left) && left > 0
              ? income
                ? t(` · ${left === 1 ? "queda 1" : `quedan ${left}`}`, ` · ${left} left`)
                : t(` · ${left === 1 ? "queda 1 cuota" : `quedan ${left} cuotas`}`, ` · ${left} ${left === 1 ? "payment" : "payments"} left`)
              : ""}
          </span>
        </span>
        <span className="flex shrink-0 flex-col items-end">
          <span className={income ? "money text-lg font-bold text-income" : "money text-lg font-bold text-expense"}>
            {income && "+"}
            {formatMoney(chargeAmount(row), row.currency, { locale })}
          </span>
          <span className="text-xs text-fg-subtle">{isMonthly(frequency) ? t("al mes", "a month") : everyLabel(frequency, t)}</span>
        </span>
      </button>

      {(total !== null || next || row.pausedOn) && (
        <div className="flex flex-col gap-3 border-t border-line px-4 pb-4 pt-3 sm:px-5">
          {progress !== null && <ProgressBar value={progress} size="sm" ariaLabel={t(`${row.name}: lo que va hecho`, `${row.name}: done so far`)} />}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-fg-muted">
              {total !== null && (
                <>
                  {row.pendingCents !== null ? t("Saldo pendiente: ", "Outstanding balance: ") : t("Queda por pagar: ", "Left to pay: ")}
                  <span className="money font-semibold text-fg">{formatMoney(total, row.currency, { locale })}</span>
                </>
              )}
              {nextSplit && (
                <span className="block text-xs text-fg-subtle">
                  {t("Próxima cuota", "Next payment")}: {formatMoney(nextSplit.principalCents, row.currency, { locale })} {t("de capital y", "principal and")}{" "}
                  {formatMoney(nextSplit.interestCents, row.currency, { locale })} {t("de intereses", "interest")}
                </span>
              )}
            </p>
            {row.pausedOn && overdue.length === 0 ? (
              <ResumeButton row={row} />
            ) : (
              next && (
                <NextButton
                  row={row}
                  automatic={isAutomatic(row, next)}
                  soon={daysBetween(today, next) <= SOON_DAYS}
                  onClick={() => onCharge({ recurringId: row.id, name: row.name, flow: income ? "income" : "expense", date: next, amountCents: dueAmount(row), currency: row.currency, status: "open" })}
                />
              )
            )}
          </div>
        </div>
      )}
    </Card>
  );
}

function NextButton({ row, automatic, soon, onClick }: { row: RecurringExpense; automatic: boolean; soon: boolean; onClick: () => void }) {
  const { t } = useI18n();
  // El que se apunta solo no pide nada: el botón es para cambiarlo o saltárselo antes.
  if (automatic) {
    return (
      <Button size="sm" variant="ghost" onClick={onClick} className="ml-auto">
        {t("Cambiar la próxima", "Change the next one")}
      </Button>
    );
  }
  return (
    <Button size="sm" variant={soon ? "soft" : "ghost"} leftIcon={<Check />} onClick={onClick} className="ml-auto">
      {isIncome(row) ? t("Apuntar cobro", "Record income") : t("Apuntar cargo", "Record payment")}
    </Button>
  );
}

function ResumeButton({ row }: { row: RecurringExpense }) {
  const pauseRecurring = useAction(pauseRecurringAction);
  const { t } = useI18n();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <Button
      size="sm"
      variant="soft"
      leftIcon={<Play />}
      loading={pending}
      className="ml-auto"
      onClick={() =>
        startTransition(async () => {
          const result = await pauseRecurring(row.id, false);
          if (!result.ok) {
            toast.error(result.error);
            return;
          }
          toast.success(t("Reanudado", "Resumed"), { description: row.name });
          router.refresh();
        })
      }
    >
      {t("Reanudar", "Resume")}
    </Button>
  );
}
