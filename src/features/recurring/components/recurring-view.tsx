"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Plus, Repeat, Trash2 } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import { CategoryIcon } from "@/components/category-icon";
import {
  AmountInput,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  Field,
  IconTile,
  Input,
  PageHeader,
  ProgressBar,
  Select,
  Sheet,
  Textarea,
  toast,
} from "@/components/ui";
import { defaultAccount, type AccountOption } from "@/features/accounts/calc";
import { AccountSelect } from "@/features/accounts/components/account-select";
import type { RecurringExpense, RecurringKind } from "@/lib/db/schema";
import { categoryName, findCategory, type Category } from "@/lib/categories";
import { daysBetween, formatDate, type ISODate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { deleteRecurringAction, payRecurringAction, saveRecurringAction } from "../actions";
import {
  RECURRING_KINDS,
  isFinished,
  monthsInclusive,
  nextCharge,
  recurringKind,
  remainingPayments,
  remainingTotal,
  splitPayment,
  type summarize,
} from "../calc";

export interface RecurringViewProps {
  rows: RecurringExpense[];
  /** Ya convertidos a `currency`. */
  totals: ReturnType<typeof summarize> & { approximate: boolean };
  categories: Category[];
  accounts: AccountOption[];
  currency: string;
  today: ISODate;
}

export function RecurringView({ rows, totals, categories, accounts, currency, today }: RecurringViewProps) {
  const { t, locale } = useI18n();
  const [editing, setEditing] = useState<{ open: boolean; row: RecurringExpense | null; key: number }>({ open: false, row: null, key: 0 });
  const open = (row: RecurringExpense | null) => setEditing((e) => ({ open: true, row, key: e.key + 1 }));
  const active = rows.filter((r) => !isFinished(r, today));
  const finished = rows.filter((r) => isFinished(r, today));

  return (
    <>
      <PageHeader
        title={t("Gastos recurrentes", "Recurring payments")}
        subtitle={t("Hipotecas, préstamos, seguros y suscripciones: lo que se carga cada mes", "Mortgages, loans, insurance and subscriptions: what goes out every month")}
        actions={
          rows.length > 0 ? (
            <Button size="sm" leftIcon={<Plus strokeWidth={2.6} />} onClick={() => open(null)}>
              {t("Nuevo", "New")}
            </Button>
          ) : undefined
        }
      />

      {rows.length === 0 ? (
        <EmptyState
          icon={<Repeat />}
          title={t("Sin gastos recurrentes", "No recurring payments")}
          description={t("Apunta tu hipoteca, el seguro del coche o Netflix una vez y verás cuánto se va cada mes, cuánto te queda por pagar y cuándo es el próximo cargo.", "Add your mortgage, car insurance or Netflix once and see how much goes out each month, how much you have left to pay and when the next payment is due.")}
          action={
            <Button leftIcon={<Plus strokeWidth={2.6} />} onClick={() => open(null)}>
              {t("Añadir el primero", "Add your first")}
            </Button>
          }
          className="rounded-card border border-dashed border-line-strong"
        />
      ) : (
        <div className="flex flex-col gap-5">
          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label={t("Al mes", "Per month")} value={formatMoney(totals.monthlyCents, currency, { locale })} />
            <Stat label={t("Al año", "Per year")} value={formatMoney(totals.yearlyCents, currency, { locale })} />
            <Stat
              label={t("Pendiente este mes", "Due this month")}
              value={formatMoney(totals.pendingThisMonthCents, currency, { locale })}
              hint={totals.pendingThisMonthCount ? `${totals.pendingThisMonthCount} ${t("por apuntar", "to record")}` : t("Todo al día", "All up to date")}
            />
            <Stat label={t("Deuda pendiente", "Outstanding debt")} value={totals.debtCents > 0 ? formatMoney(totals.debtCents, currency, { locale }) : "—"} />
          </dl>
          {totals.approximate && (
            <p className="px-1 text-sm text-fg-muted">
              {t("Hay gastos en otra moneda sin tipo de cambio disponible: el total es aproximado.", "Some payments are in a currency with no exchange rate available, so the total is approximate.")}
            </p>
          )}

          <ul className="flex flex-col gap-3" aria-label={t("Gastos recurrentes activos", "Active recurring payments")}>
            {active.map((row) => (
              <li key={row.id}>
                <RecurringRow row={row} category={findCategory(row.categoryId, categories, "expense")} today={today} onEdit={() => open(row)} />
              </li>
            ))}
          </ul>

          {finished.length > 0 && (
            <section className="flex flex-col gap-3">
              <h2 className="px-1 text-sm font-semibold text-fg-muted">{t("Terminados", "Finished")}</h2>
              <ul className="flex flex-col gap-3 opacity-75">
                {finished.map((row) => (
                  <li key={row.id}>
                    <RecurringRow row={row} category={findCategory(row.categoryId, categories, "expense")} today={today} onEdit={() => open(row)} />
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}

      <RecurringSheet
        key={editing.key}
        open={editing.open}
        row={editing.row}
        categories={categories.filter((c) => c.kind === "expense")}
        accounts={accounts}
        baseCurrency={currency}
        today={today}
        onClose={() => setEditing((e) => ({ ...e, open: false }))}
      />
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

function RecurringRow({ row, category, today, onEdit }: { row: RecurringExpense; category: Category; today: ISODate; onEdit: () => void }) {
  const { t, locale, lang } = useI18n();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const next = nextCharge(row, today);
  const left = remainingPayments(row, today);
  const total = remainingTotal(row, today);
  const kind = recurringKind(row.kind);
  const dueSoon = next !== null && daysBetween(today, next) <= 5;

  // Progreso por fechas (si tiene fin): cuotas pasadas sobre el total.
  const totalMonths = row.endDate ? monthsInclusive(row.startDate.slice(0, 7), row.endDate.slice(0, 7)) : 0;
  const progress = row.endDate && left !== null && Number.isFinite(left) && totalMonths > 0 ? 1 - left / totalMonths : null;
  const nextSplit = row.pendingCents !== null && row.annualRate ? splitPayment(row.pendingCents, row.monthlyCents, row.annualRate) : null;

  function pay() {
    startTransition(async () => {
      const result = await payRecurringAction(row.id);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(t("Cargo apuntado en Movimientos", "Payment added to Transactions"), { description: `${row.name} · ${formatDate(result.data.date, "medium", locale)}` });
      router.refresh();
    });
  }

  return (
    <Card padding="none" className="overflow-hidden">
      <button
        type="button"
        onClick={onEdit}
        className="flex w-full items-start gap-3 p-4 text-left transition-colors hover:bg-surface-sunken/60 sm:p-5"
      >
        <IconTile icon={<CategoryIcon name={category.icon} className="size-5" />} color={category.color} />
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="min-w-0 break-words text-base font-semibold leading-snug text-fg">{row.name}</span>
            <Badge size="sm">{kind.label[lang]}</Badge>
          </span>
          <span className="mt-0.5 block text-sm text-fg-muted">
            {next ? (
              <>
                {t("Próximo cargo", "Next payment")}: <span className={dueSoon ? "font-semibold text-warning-fg" : undefined}>{formatDate(next, "medium", locale)}</span>
              </>
            ) : (
              t("Sin cargos pendientes", "No payments due")
            )}
            {left !== null && Number.isFinite(left) && left > 0
              ? t(` · quedan ${left} ${left === 1 ? "cuota" : "cuotas"}`, ` · ${left} ${left === 1 ? "payment" : "payments"} left`)
              : ""}
          </span>
        </span>
        <span className="flex shrink-0 flex-col items-end">
          <span className="money text-lg font-bold text-fg">{formatMoney(row.monthlyCents, row.currency, { locale })}</span>
          <span className="text-xs text-fg-subtle">{t("al mes", "a month")}</span>
        </span>
      </button>

      {(progress !== null || total !== null || next) && (
        <div className="flex flex-col gap-3 border-t border-line px-4 pb-4 pt-3 sm:px-5">
          {progress !== null && <ProgressBar value={progress} size="sm" ariaLabel={t(`Pagado de ${row.name}`, `${row.name}: paid so far`)} />}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-fg-muted">
              {row.pendingCents !== null ? t("Saldo pendiente: ", "Outstanding balance: ") : total !== null ? t("Queda por pagar: ", "Left to pay: ") : ""}
              {total !== null && <span className="money font-semibold text-fg">{formatMoney(total, row.currency, { locale })}</span>}
              {nextSplit && (
                <span className="block text-xs text-fg-subtle">
                  {t("Próxima cuota", "Next payment")}: {formatMoney(nextSplit.principalCents, row.currency, { locale })}{" "}
                  {t("de capital y", "principal and")} {formatMoney(nextSplit.interestCents, row.currency, { locale })}{" "}
                  {t("de intereses", "interest")}
                </span>
              )}
            </p>
            {next && (
              <Button size="sm" variant="soft" leftIcon={<Check />} loading={pending} onClick={pay} className="ml-auto">
                {t("Apuntar cargo", "Record payment")}
              </Button>
            )}
          </div>
        </div>
      )}
    </Card>
  );
}

function RecurringSheet({
  open,
  row,
  categories,
  accounts: allAccounts,
  baseCurrency,
  today,
  onClose,
}: {
  open: boolean;
  row: RecurringExpense | null;
  categories: Category[];
  accounts: AccountOption[];
  baseCurrency: string;
  today: ISODate;
  onClose: () => void;
}) {
  const { t, lang } = useI18n();
  const router = useRouter();
  const formId = useId();
  // Cada gasto conserva su moneda aunque luego se cambie la principal.
  const currency = row?.currency ?? baseCurrency;
  const accounts = allAccounts.filter((a) => a.currency === currency);
  const [kind, setKind] = useState<RecurringKind>(row?.kind ?? "mortgage");
  const [name, setName] = useState(row?.name ?? "");
  const [monthlyCents, setMonthlyCents] = useState<number | null>(row?.monthlyCents ?? null);
  const [chargeDay, setChargeDay] = useState(String(row?.chargeDay ?? 1));
  const [startDate, setStartDate] = useState(row?.startDate ?? today);
  const [endDate, setEndDate] = useState(row?.endDate ?? "");
  const [pendingCents, setPendingCents] = useState<number | null>(row?.pendingCents ?? null);
  const [rate, setRate] = useState(row?.annualRate != null ? String(+(row.annualRate * 100).toFixed(3)).replace(".", t(",", ".")) : "");
  const [categoryId, setCategoryId] = useState(row?.categoryId ?? recurringKind(kind).categoryId);
  const [account, setAccount] = useState<AccountOption | null>(
    () => (row ? accounts.find((a) => a.id === row.accountId) : defaultAccount(accounts)) ?? null,
  );
  const [note, setNote] = useState(row?.note ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, startTransition] = useTransition();
  const [confirm, setConfirm] = useState(false);
  const hasBalance = recurringKind(kind).hasBalance;

  function submit() {
    const rateNumber = rate.trim() ? Number(rate.replace(",", ".")) / 100 : null;
    if (rateNumber !== null && !Number.isFinite(rateNumber)) {
      setErrors({ annualRate: t("Escribe el interés como número, p. ej. 2,5", "Enter the interest rate as a number, e.g. 2.5") });
      return;
    }
    startTransition(async () => {
      const result = await saveRecurringAction(row?.id ?? null, {
        name,
        kind,
        monthlyCents,
        currency,
        chargeDay: Number(chargeDay),
        startDate,
        endDate: endDate || null,
        pendingCents: hasBalance ? pendingCents : null,
        annualRate: hasBalance ? rateNumber : null,
        categoryId,
        accountId: account?.id ?? null,
        note: note.trim() || null,
      });
      if (!result.ok) {
        setErrors(result.fieldErrors ?? {});
        toast.error(result.error);
        return;
      }
      toast.success(row ? t("Gasto recurrente actualizado", "Recurring payment updated") : t("Gasto recurrente añadido", "Recurring payment added"));
      onClose();
      router.refresh();
    });
  }

  async function remove() {
    if (!row) return;
    const result = await deleteRecurringAction(row.id);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    setConfirm(false);
    onClose();
    toast.success(t("Gasto recurrente eliminado", "Recurring payment deleted"));
    router.refresh();
  }

  return (
    <>
      <Sheet
        open={open}
        onClose={saving ? () => {} : onClose}
        title={row ? t("Editar gasto recurrente", "Edit recurring payment") : t("Nuevo gasto recurrente", "New recurring payment")}
        footer={
          <Button type="submit" form={formId} size="lg" fullWidth loading={saving}>
            {t("Guardar", "Save")}
          </Button>
        }
      >
        <form
          id={formId}
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
          className="flex flex-col gap-5"
        >
          <Field label={t("Tipo", "Type")}>
            <Select
              value={kind}
              onChange={(e) => {
                const next = e.target.value as RecurringKind;
                setKind(next);
                if (!row) setCategoryId(recurringKind(next).categoryId);
              }}
            >
              {RECURRING_KINDS.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.label[lang]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t("Nombre", "Name")} error={errors.name}>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={t("Hipoteca del piso, seguro del coche…", "Home mortgage, car insurance…")} maxLength={80} />
          </Field>
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <Field label={t("Cuota mensual", "Monthly payment")} error={errors.monthlyCents}>
              <AmountInput currency={currency} valueCents={monthlyCents} onChangeCents={setMonthlyCents} />
            </Field>
            <Field label={t("Día de cargo", "Payment day")} hint={t("Si el mes es más corto, el último día.", "In shorter months, the last day.")} error={errors.chargeDay}>
              <Input type="number" inputMode="numeric" min={1} max={31} value={chargeDay} onChange={(e) => setChargeDay(e.target.value)} />
            </Field>
            <Field label={t("Desde", "From")} error={errors.startDate}>
              <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
            </Field>
            <Field label={t("Hasta (opcional)", "Until (optional)")} hint={t("Fecha del último cargo o de expiración.", "Date of the last payment or expiry.")} error={errors.endDate}>
              <Input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
            </Field>
          </div>
          {hasBalance && (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              <Field label={t("Saldo pendiente", "Outstanding balance")} hint={t("Capital que te queda por devolver.", "Principal you still have to repay.")} error={errors.pendingCents}>
                <AmountInput currency={currency} valueCents={pendingCents} onChangeCents={setPendingCents} />
              </Field>
              <Field label={t("Interés anual (%)", "Annual interest (%)")} hint={t("TIN. Separa intereses y capital.", "Nominal rate. Splits interest and principal.")} error={errors.annualRate}>
                <Input inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} placeholder={t("2,5", "2.5")} />
              </Field>
            </div>
          )}
          <Field label={t("Categoría del gasto", "Expense category")} hint={t("Con la que se apunta en Movimientos al marcar el cargo.", "Used in Transactions when you record the payment.")}>
            <Select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {categoryName(c, lang)}
                </option>
              ))}
            </Select>
          </Field>
          {accounts.length > 0 && (
            <Field label={t("Cuenta de cargo", "Paid from")} error={errors.accountId}>
              <AccountSelect accounts={accounts} value={account?.id ?? null} onChange={setAccount} />
            </Field>
          )}
          <Field label={t("Nota (opcional)", "Note (optional)")}>
            <Textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} rows={2} />
          </Field>
          {row && (
            <Button
              variant="ghost-danger"
              size="sm"
              leftIcon={<Trash2 />}
              onClick={() => setConfirm(true)}
              className="self-center"
            >
              {t("Eliminar", "Delete")}
            </Button>
          )}
        </form>
      </Sheet>
      <ConfirmDialog
        open={confirm}
        onClose={() => setConfirm(false)}
        onConfirm={remove}
        title={t("¿Eliminar este gasto recurrente?", "Delete this recurring payment?")}
        description={t("Los cargos que ya apuntaste se quedan en Movimientos.", "Payments you've already recorded stay in Transactions.")}
        confirmLabel={t("Eliminar", "Delete")}
        tone="danger"
      />
    </>
  );
}
