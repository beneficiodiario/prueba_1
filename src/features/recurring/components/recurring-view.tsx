"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Plus, Repeat, Trash2 } from "lucide-react";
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
import { findCategory, type Category } from "@/lib/categories";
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
  summarize,
} from "../calc";

export interface RecurringViewProps {
  rows: RecurringExpense[];
  categories: Category[];
  /** Solo las que están en `currency`: los totales de esta pantalla suman sin convertir. */
  accounts: AccountOption[];
  currency: string;
  today: ISODate;
}

export function RecurringView({ rows, categories, accounts, currency, today }: RecurringViewProps) {
  const [editing, setEditing] = useState<{ open: boolean; row: RecurringExpense | null; key: number }>({ open: false, row: null, key: 0 });
  const open = (row: RecurringExpense | null) => setEditing((e) => ({ open: true, row, key: e.key + 1 }));
  const totals = summarize(rows, today);
  const active = rows.filter((r) => !isFinished(r, today));
  const finished = rows.filter((r) => isFinished(r, today));

  return (
    <>
      <PageHeader
        title="Gastos recurrentes"
        subtitle="Hipotecas, préstamos, seguros y suscripciones: lo que se carga cada mes"
        actions={
          rows.length > 0 ? (
            <Button size="sm" leftIcon={<Plus strokeWidth={2.6} />} onClick={() => open(null)}>
              Nuevo
            </Button>
          ) : undefined
        }
      />

      {rows.length === 0 ? (
        <EmptyState
          icon={<Repeat />}
          title="Sin gastos recurrentes"
          description="Apunta tu hipoteca, el seguro del coche o Netflix una vez y verás cuánto se va cada mes, cuánto te queda por pagar y cuándo es el próximo cargo."
          action={
            <Button leftIcon={<Plus strokeWidth={2.6} />} onClick={() => open(null)}>
              Añadir el primero
            </Button>
          }
          className="rounded-card border border-dashed border-line-strong"
        />
      ) : (
        <div className="flex flex-col gap-5">
          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Al mes" value={formatMoney(totals.monthlyCents, currency)} />
            <Stat label="Al año" value={formatMoney(totals.yearlyCents, currency)} />
            <Stat
              label="Pendiente este mes"
              value={formatMoney(totals.pendingThisMonthCents, currency)}
              hint={totals.pendingThisMonthCount ? `${totals.pendingThisMonthCount} por apuntar` : "Todo al día"}
            />
            <Stat label="Deuda pendiente" value={totals.debtCents > 0 ? formatMoney(totals.debtCents, currency) : "—"} />
          </dl>

          <ul className="flex flex-col gap-3" aria-label="Gastos recurrentes activos">
            {active.map((row) => (
              <li key={row.id}>
                <RecurringRow row={row} category={findCategory(row.categoryId, categories, "expense")} today={today} onEdit={() => open(row)} />
              </li>
            ))}
          </ul>

          {finished.length > 0 && (
            <section className="flex flex-col gap-3">
              <h2 className="px-1 text-sm font-semibold text-fg-muted">Terminados</h2>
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
        currency={currency}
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
      <dd className="money mt-1 text-xl font-bold text-fg [overflow-wrap:anywhere]">{value}</dd>
      {hint && <dd className="mt-0.5 text-xs text-fg-subtle">{hint}</dd>}
    </div>
  );
}

function RecurringRow({ row, category, today, onEdit }: { row: RecurringExpense; category: Category; today: ISODate; onEdit: () => void }) {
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
      toast.success("Cargo apuntado en Movimientos", { description: `${row.name} · ${formatDate(result.data.date, "medium")}` });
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
            <span className="truncate text-base font-semibold text-fg">{row.name}</span>
            <Badge size="sm">{kind.label}</Badge>
          </span>
          <span className="mt-0.5 block text-sm text-fg-muted">
            {next ? (
              <>
                Próximo cargo: <span className={dueSoon ? "font-semibold text-warning-fg" : undefined}>{formatDate(next, "medium")}</span>
              </>
            ) : (
              "Sin cargos pendientes"
            )}
            {left !== null && Number.isFinite(left) && left > 0 ? ` · quedan ${left} ${left === 1 ? "cuota" : "cuotas"}` : ""}
          </span>
        </span>
        <span className="flex shrink-0 flex-col items-end">
          <span className="money text-lg font-bold text-fg">{formatMoney(row.monthlyCents, row.currency)}</span>
          <span className="text-xs text-fg-subtle">al mes</span>
        </span>
      </button>

      {(progress !== null || total !== null || next) && (
        <div className="flex flex-col gap-3 border-t border-line px-4 pb-4 pt-3 sm:px-5">
          {progress !== null && <ProgressBar value={progress} size="sm" ariaLabel={`Pagado de ${row.name}`} />}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-fg-muted">
              {row.pendingCents !== null ? "Saldo pendiente: " : total !== null ? "Queda por pagar: " : ""}
              {total !== null && <span className="money font-semibold text-fg">{formatMoney(total, row.currency)}</span>}
              {nextSplit && (
                <span className="block text-xs text-fg-subtle">
                  Próxima cuota: {formatMoney(nextSplit.principalCents, row.currency)} de capital y{" "}
                  {formatMoney(nextSplit.interestCents, row.currency)} de intereses
                </span>
              )}
            </p>
            {next && (
              <Button size="sm" variant="soft" leftIcon={<Check />} loading={pending} onClick={pay}>
                Apuntar cargo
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
  accounts,
  currency,
  today,
  onClose,
}: {
  open: boolean;
  row: RecurringExpense | null;
  categories: Category[];
  accounts: AccountOption[];
  currency: string;
  today: ISODate;
  onClose: () => void;
}) {
  const router = useRouter();
  const formId = useId();
  const [kind, setKind] = useState<RecurringKind>(row?.kind ?? "mortgage");
  const [name, setName] = useState(row?.name ?? "");
  const [monthlyCents, setMonthlyCents] = useState<number | null>(row?.monthlyCents ?? null);
  const [chargeDay, setChargeDay] = useState(String(row?.chargeDay ?? 1));
  const [startDate, setStartDate] = useState(row?.startDate ?? today);
  const [endDate, setEndDate] = useState(row?.endDate ?? "");
  const [pendingCents, setPendingCents] = useState<number | null>(row?.pendingCents ?? null);
  const [rate, setRate] = useState(row?.annualRate != null ? String(+(row.annualRate * 100).toFixed(3)).replace(".", ",") : "");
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
      setErrors({ annualRate: "Escribe el interés como número, p. ej. 2,5" });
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
      toast.success(row ? "Gasto recurrente actualizado" : "Gasto recurrente añadido");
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
    toast.success("Gasto recurrente eliminado");
    router.refresh();
  }

  return (
    <>
      <Sheet
        open={open}
        onClose={saving ? () => {} : onClose}
        title={row ? "Editar gasto recurrente" : "Nuevo gasto recurrente"}
        footer={
          <Button type="submit" form={formId} size="lg" fullWidth loading={saving}>
            Guardar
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
          <Field label="Tipo">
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
                  {k.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Nombre" error={errors.name}>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Hipoteca del piso, seguro del coche…" maxLength={80} />
          </Field>
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <Field label="Cuota mensual" error={errors.monthlyCents}>
              <AmountInput currency={currency} valueCents={monthlyCents} onChangeCents={setMonthlyCents} />
            </Field>
            <Field label="Día de cargo" hint="Si el mes es más corto, el último día." error={errors.chargeDay}>
              <Input type="number" inputMode="numeric" min={1} max={31} value={chargeDay} onChange={(e) => setChargeDay(e.target.value)} />
            </Field>
            <Field label="Desde" error={errors.startDate}>
              <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
            </Field>
            <Field label="Hasta (opcional)" hint="Fecha del último cargo o de expiración." error={errors.endDate}>
              <Input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
            </Field>
          </div>
          {hasBalance && (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              <Field label="Saldo pendiente" hint="Capital que te queda por devolver." error={errors.pendingCents}>
                <AmountInput currency={currency} valueCents={pendingCents} onChangeCents={setPendingCents} />
              </Field>
              <Field label="Interés anual (%)" hint="TIN. Separa intereses y capital." error={errors.annualRate}>
                <Input inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} placeholder="2,5" />
              </Field>
            </div>
          )}
          <Field label="Categoría del gasto" hint="Con la que se apunta en Movimientos al marcar el cargo.">
            <Select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
          {accounts.length > 0 && (
            <Field label="Cuenta de cargo" error={errors.accountId}>
              <AccountSelect accounts={accounts} value={account?.id ?? null} onChange={setAccount} />
            </Field>
          )}
          <Field label="Nota (opcional)">
            <Textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} rows={2} />
          </Field>
          {row && (
            <Button
              variant="ghost"
              size="sm"
              leftIcon={<Trash2 />}
              onClick={() => setConfirm(true)}
              className="self-center text-danger-fg hover:bg-danger/10 hover:text-danger-fg"
            >
              Eliminar
            </Button>
          )}
        </form>
      </Sheet>
      <ConfirmDialog
        open={confirm}
        onClose={() => setConfirm(false)}
        onConfirm={remove}
        title="¿Eliminar este gasto recurrente?"
        description="Los cargos que ya apuntaste se quedan en Movimientos."
        confirmLabel="Eliminar"
        tone="danger"
      />
    </>
  );
}
