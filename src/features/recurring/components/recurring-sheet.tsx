"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "@/components/host/navigation";
import { CalendarCheck, Pause, Play, Trash2, Undo2, Zap } from "lucide-react";
import { useAction } from "@/components/host/host";
import { useI18n } from "@/components/i18n/provider";
import { AmountInput, Button, ConfirmDialog, Field, Input, Label, Select, SegmentedControl, Sheet, Textarea, toast } from "@/components/ui";
import { defaultAccount, type AccountOption } from "@/features/accounts/calc";
import { AccountSelect } from "@/features/accounts/components/account-select";
import { capitalize } from "@/features/transactions/period";
import { cn } from "@/lib/cn";
import type { RecurringExpense, RecurringFrequency, RecurringKind, TransactionKind } from "@/lib/db/schema";
import { categoryName, type Category } from "@/lib/categories";
import { formatDate, isISODate, type ISODate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { deleteRecurringAction, pauseRecurringAction, saveRecurringAction } from "../actions";
import { RECURRING_KINDS, chargeAmount, isIncome, recurringKind, sinceAfterReschedule, upcomingCharges } from "../calc";
import { everyLabel } from "../labels";
import { MAX_EVERY, MONTHLY, frequencyOf, isMonthly, sameFrequency } from "../schedule";
import { useChargeActions } from "./charge-sheet";

/** Valores con los que se abre uno nuevo que viene de una propuesta. */
export type RecurringDraft = Pick<RecurringExpense, "name" | "kind" | "chargeDay" | "startDate" | "categoryId"> &
  Partial<Pick<RecurringExpense, "accountId" | "frequency">> & { amountCents: number; currency: string };

const PRESETS: RecurringFrequency[] = [
  { unit: "week", every: 1 },
  { unit: "week", every: 2 },
  MONTHLY,
  { unit: "month", every: 2 },
  { unit: "month", every: 3 },
  { unit: "month", every: 6 },
  { unit: "month", every: 12 },
];
const presetKey = ({ unit, every }: RecurringFrequency) => `${unit}-${every}`;
const CUSTOM = "custom";
const PREVIEW = 3;
const HISTORY = 6;

export interface RecurringSheetProps {
  open: boolean;
  row: RecurringExpense | null;
  /** El mismo recurrente, como está ahora: deshacer algo del historial lo cambia sin cerrar la hoja. */
  current: RecurringExpense | null;
  draft: RecurringDraft | null;
  categories: Category[];
  accounts: AccountOption[];
  baseCurrency: string;
  today: ISODate;
  onClose: () => void;
}

export function RecurringSheet({ open, row, current, draft, categories, accounts: allAccounts, baseCurrency, today, onClose }: RecurringSheetProps) {
  const saveRecurring = useAction(saveRecurringAction);
  const pauseRecurring = useAction(pauseRecurringAction);
  const deleteRecurring = useAction(deleteRecurringAction);
  const { t, lang, locale } = useI18n();
  const router = useRouter();
  const formId = useId();
  const from = row ?? draft;
  // Cada recurrente conserva su moneda aunque luego se cambie la principal.
  const currency = from?.currency ?? baseCurrency;
  const accounts = allAccounts.filter((a) => a.currency === currency);

  const [kind, setKind] = useState<RecurringKind>(from?.kind ?? "mortgage");
  const [name, setName] = useState(from?.name ?? "");
  const [amountCents, setAmountCents] = useState<number | null>(row ? chargeAmount(row) : (draft?.amountCents ?? null));
  const [frequency, setFrequency] = useState<RecurringFrequency>(frequencyOf(from ?? {}));
  const [custom, setCustom] = useState(() => !PRESETS.some((p) => sameFrequency(p, frequencyOf(from ?? {}))));
  const [chargeDay, setChargeDay] = useState(String(from?.chargeDay ?? 1));
  const [startDate, setStartDate] = useState(from?.startDate ?? today);
  const [endDate, setEndDate] = useState(row?.endDate ?? "");
  const [mode, setMode] = useState<"auto" | "ask">(row?.mode ?? "ask");
  const [pendingCents, setPendingCents] = useState<number | null>(row?.pendingCents ?? null);
  const [rate, setRate] = useState(row?.annualRate != null ? String(+(row.annualRate * 100).toFixed(3)).replace(".", t(",", ".")) : "");
  const [categoryId, setCategoryId] = useState(from?.categoryId ?? recurringKind(kind).categoryId);
  const [account, setAccount] = useState<AccountOption | null>(() => (from?.accountId ? accounts.find((a) => a.id === from.accountId) : row ? null : defaultAccount(accounts)) ?? null);
  const [note, setNote] = useState(row?.note ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, startTransition] = useTransition();
  const [confirm, setConfirm] = useState(false);

  const { flow, hasBalance } = recurringKind(kind);
  const income = flow === "income";
  const monthly = isMonthly(frequency);
  // Si no es de cada mes, la primera fecha ya dice el día.
  const day = monthly ? Number(chargeDay) : Number(startDate.slice(8));

  function changeKind(next: RecurringKind) {
    setKind(next);
    const target = recurringKind(next);
    const kept = categories.find((c) => c.id === categoryId);
    if (!row || kept?.kind !== target.flow) setCategoryId(target.categoryId);
  }

  function changeFlow(next: TransactionKind) {
    if (next !== flow) changeKind(next === "income" ? "salary" : "mortgage");
  }

  function submit() {
    const rateNumber = rate.trim() ? Number(rate.replace(",", ".")) / 100 : null;
    if (rateNumber !== null && !Number.isFinite(rateNumber)) {
      setErrors({ annualRate: t("Escribe el interés como número, p. ej. 2,5", "Enter the interest rate as a number, e.g. 2.5") });
      return;
    }
    startTransition(async () => {
      const result = await saveRecurring(
        row?.id ?? null,
        {
          name,
          kind,
          amountCents,
          frequency,
          mode,
          currency,
          chargeDay: day,
          startDate,
          endDate: endDate || null,
          // Sin tocarlo no se manda: una cuota podría haberse apuntado con la hoja abierta.
          pendingCents: pendingCents === (row?.pendingCents ?? null) ? undefined : pendingCents,
          annualRate: hasBalance ? rateNumber : null,
          categoryId,
          accountId: account?.id ?? null,
          note: note.trim() || null,
        },
        Intl.DateTimeFormat().resolvedOptions().timeZone,
      );
      if (!result.ok) {
        setErrors(result.fieldErrors ?? {});
        toast.error(result.error);
        return;
      }
      const postedToday = result.data.log?.some((e) => e.date === today && e.auto) && !current?.log?.some((e) => e.date === today);
      toast.success(row ? t("Recurrente actualizado", "Recurring item updated") : t("Recurrente añadido", "Recurring item added"), {
        description: postedToday ? t("Tocaba hoy: ya está apuntado en Movimientos.", "It was due today, so it’s already in Transactions.") : undefined,
      });
      onClose();
      router.refresh();
    });
  }

  function pause(paused: boolean) {
    if (!row) return;
    startTransition(async () => {
      const result = await pauseRecurring(row.id, paused);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(paused ? t("En pausa", "Paused") : t("Reanudado", "Resumed"), {
        description: paused ? t("No se apuntará ni se te pedirá nada hasta que lo reanudes.", "Nothing will be recorded or asked until you resume it.") : t("Cuenta desde hoy: lo de la pausa no se reclama.", "It counts from today: the paused ones aren’t asked for."),
      });
      onClose();
      router.refresh();
    });
  }

  async function remove() {
    if (!row) return;
    const result = await deleteRecurring(row.id);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    setConfirm(false);
    onClose();
    toast.success(t("Recurrente eliminado", "Recurring item deleted"));
    router.refresh();
  }

  return (
    <>
      <Sheet
        open={open}
        onClose={saving ? () => {} : onClose}
        title={row ? t("Editar recurrente", "Edit recurring item") : t("Nuevo recurrente", "New recurring item")}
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
          <SegmentedControl
            fullWidth
            ariaLabel={t("¿Es un gasto o un ingreso?", "Is it an expense or income?")}
            value={flow}
            onChange={changeFlow}
            options={[
              { value: "expense", label: t("Gasto", "Expense") },
              { value: "income", label: t("Ingreso", "Income") },
            ]}
          />
          <Field label={t("Tipo", "Type")}>
            <Select value={kind} onChange={(e) => changeKind(e.target.value as RecurringKind)}>
              {RECURRING_KINDS.filter((k) => k.flow === flow).map((k) => (
                <option key={k.id} value={k.id}>
                  {k.label[lang]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t("Nombre", "Name")} error={errors.name}>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={income ? t("Nómina, alquiler del piso…", "Salary, flat rental…") : t("Hipoteca del piso, seguro del coche…", "Home mortgage, car insurance…")}
              maxLength={80}
            />
          </Field>
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <Field
              label={!monthly ? t("Importe de cada vez", "Amount each time") : income ? t("Importe mensual", "Monthly amount") : t("Cuota mensual", "Monthly payment")}
              error={errors.amountCents}
            >
              <AmountInput currency={currency} valueCents={amountCents} onChangeCents={setAmountCents} />
            </Field>
            <Field label={t("Se repite", "Repeats")} error={custom ? undefined : errors["frequency.every"]}>
              <Select
                value={custom ? CUSTOM : presetKey(frequency)}
                onChange={(e) => {
                  const preset = PRESETS.find((p) => presetKey(p) === e.target.value);
                  setCustom(!preset);
                  if (preset) setFrequency(preset);
                }}
              >
                {PRESETS.map((p) => (
                  <option key={presetKey(p)} value={presetKey(p)}>
                    {capitalize(everyLabel(p, t))}
                  </option>
                ))}
                <option value={CUSTOM}>{t("Otra frecuencia…", "Another interval…")}</option>
              </Select>
            </Field>
            {custom && <CustomFrequency value={frequency} onChange={setFrequency} error={errors["frequency.every"] ?? errors.frequency} />}
            {monthly && (
              <Field label={income ? t("Día de cobro", "Payday") : t("Día de cargo", "Payment day")} hint={t("Si el mes es más corto, el último día.", "In shorter months, the last day.")} error={errors.chargeDay}>
                <Input type="number" inputMode="numeric" min={1} max={31} value={chargeDay} onChange={(e) => setChargeDay(e.target.value)} />
              </Field>
            )}
            <Field label={monthly ? t("Desde", "From") : t("Primera vez", "First time")} error={errors.startDate}>
              <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
            </Field>
            <Field label={t("Hasta (opcional)", "Until (optional)")} hint={t("Sin fecha, sigue hasta que lo pares.", "Leave it empty to keep going until you stop it.")} error={errors.endDate}>
              <Input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
            </Field>
          </div>
          <Preview row={row} today={today} schedule={{ chargeDay: day, startDate, endDate: endDate || null, frequency }} />
          <ModePicker value={mode} onChange={setMode} income={income} />
          {hasBalance && (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              <Field label={t("Saldo pendiente", "Outstanding balance")} hint={t("Baja solo con cada cuota que se apunta.", "Goes down with every payment you record.")} error={errors.pendingCents}>
                <AmountInput currency={currency} valueCents={pendingCents} onChangeCents={setPendingCents} />
              </Field>
              <Field label={t("Interés anual (%)", "Annual interest (%)")} hint={t("TIN. Separa intereses y capital.", "Nominal rate. Splits interest and principal.")} error={errors.annualRate}>
                <Input inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} placeholder={t("2,5", "2.5")} />
              </Field>
            </div>
          )}
          <Field label={t("Categoría", "Category")} hint={t("Con la que se apunta en Movimientos.", "Used when it’s added to Transactions.")} error={errors.categoryId}>
            <Select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              {categories
                .filter((c) => c.kind === flow)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {categoryName(c, lang)}
                  </option>
                ))}
            </Select>
          </Field>
          {accounts.length > 0 && (
            <Field label={income ? t("Cuenta en la que entra", "Paid into") : t("Cuenta de cargo", "Paid from")} error={errors.accountId}>
              <AccountSelect accounts={accounts} value={account?.id ?? null} onChange={setAccount} />
            </Field>
          )}
          <Field label={t("Nota (opcional)", "Note (optional)")}>
            <Textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} rows={2} />
          </Field>
          {current && <History row={current} locale={locale} />}
          {row && (
            <div className="flex flex-wrap justify-center gap-2">
              <Button variant="ghost" size="sm" leftIcon={row.pausedOn ? <Play /> : <Pause />} disabled={saving} onClick={() => pause(!row.pausedOn)}>
                {row.pausedOn ? t("Reanudar", "Resume") : t("Pausar", "Pause")}
              </Button>
              <Button variant="ghost-danger" size="sm" leftIcon={<Trash2 />} disabled={saving} onClick={() => setConfirm(true)}>
                {t("Eliminar", "Delete")}
              </Button>
            </div>
          )}
        </form>
      </Sheet>
      <ConfirmDialog
        open={confirm}
        onClose={() => setConfirm(false)}
        onConfirm={remove}
        title={t("¿Eliminar este recurrente?", "Delete this recurring item?")}
        description={t("Lo que ya se apuntó se queda en Movimientos.", "Anything already recorded stays in Transactions.")}
        confirmLabel={t("Eliminar", "Delete")}
        tone="danger"
      />
    </>
  );
}

function CustomFrequency({ value, onChange, error }: { value: RecurringFrequency; onChange: (value: RecurringFrequency) => void; error?: string }) {
  const { t } = useI18n();
  const [every, setEvery] = useState(String(value.every));
  return (
    <div className="flex items-start gap-3 sm:col-span-2">
      <Field label={t("Cada", "Every")} error={error} className="w-28 shrink-0">
        <Input
          type="number"
          inputMode="numeric"
          min={1}
          max={MAX_EVERY[value.unit]}
          value={every}
          onChange={(e) => {
            setEvery(e.target.value);
            onChange({ ...value, every: Number(e.target.value) });
          }}
        />
      </Field>
      <Field label={t("Unidad", "Unit")} className="min-w-0 flex-1">
        <Select value={value.unit} onChange={(e) => onChange({ ...value, unit: e.target.value as RecurringFrequency["unit"] })}>
          <option value="week">{t("semanas", "weeks")}</option>
          <option value="month">{t("meses", "months")}</option>
        </Select>
      </Field>
    </div>
  );
}

/** Las próximas fechas con lo que hay escrito: así se ve en qué días cae antes de guardar. */
function Preview({ row, today, schedule }: { row: RecurringExpense | null; today: ISODate; schedule: Pick<RecurringExpense, "chargeDay" | "startDate" | "endDate" | "frequency"> }) {
  const { t, locale } = useI18n();
  const { chargeDay, startDate, endDate, frequency } = schedule;
  const { unit, every } = frequencyOf(schedule);
  const valid =
    isISODate(startDate) && (endDate === null || isISODate(endDate)) && Number.isInteger(chargeDay) && chargeDay >= 1 && chargeDay <= 31 && Number.isInteger(every) && every >= 1 && every <= MAX_EVERY[unit];
  if (!valid) return null;
  const base = row ?? { monthlyCents: 1, annualRate: null, lastPaidMonth: null, chargeDay, startDate, endDate };
  // Sin la deuda: aquí solo importan los días.
  const next = { ...base, chargeDay, startDate, endDate, frequency, pendingCents: null, pausedOn: null };
  const since = row ? sinceAfterReschedule(row, { ...row, ...schedule }, today) : today;
  // De sobra para tres veces del más espaciado.
  const dates = upcomingCharges({ ...next, since }, today, `${Number(today.slice(0, 4)) + 25}-12-31`).slice(0, PREVIEW);
  return (
    <p className="-mt-1 flex items-start gap-2 text-sm text-fg-muted">
      <CalendarCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-brand-fg" />
      <span>{dates.length > 0 ? `${t("Próximas:", "Next:")} ${dates.map((c) => formatDate(c.date, "medium", locale)).join(" · ")}` : t("Con esas fechas no queda ninguna por venir.", "With those dates there are none left to come.")}</span>
    </p>
  );
}

function ModePicker({ value, onChange, income }: { value: "auto" | "ask"; onChange: (value: "auto" | "ask") => void; income: boolean }) {
  const { t } = useI18n();
  const groupId = useId();
  const options = [
    {
      value: "ask" as const,
      icon: <CalendarCheck />,
      title: t("Pedir confirmación", "Ask me first"),
      text: income ? t("Lo confirmas cuando llegue, con su importe y su fecha.", "You confirm it when it arrives, with its amount and date.") : t("Lo confirmas cuando se cobre, con su importe y su fecha.", "You confirm it when it’s charged, with its amount and date."),
    },
    { value: "auto" as const, icon: <Zap />, title: t("Apuntar solo", "Record automatically"), text: t("Se añade a Movimientos el día que toca. Siempre se puede deshacer.", "It’s added to Transactions on the day. You can always undo it.") },
  ];
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-sm font-medium text-fg">{t("Cuando toque", "When it’s due")}</legend>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {options.map((o) => (
          <Label
            key={o.value}
            className={cn(
              "flex cursor-pointer items-start gap-3 rounded-field border p-3.5 transition-[background-color,border-color] duration-200 ease-out-quart",
              "has-focus-visible:ring-4 has-focus-visible:ring-brand-500/15 [&_svg]:mt-0.5 [&_svg]:size-5 [&_svg]:shrink-0",
              value === o.value ? "border-brand-500/60 bg-brand-500/8 [&_svg]:text-brand-fg" : "border-line hover:border-line-strong [&_svg]:text-fg-subtle",
            )}
          >
            <input type="radio" name={groupId} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} className="sr-only" />
            {o.icon}
            <span className="min-w-0">
              <span className="block text-[15px] font-semibold text-fg">{o.title}</span>
              <span className="mt-0.5 block text-sm font-normal text-fg-muted">{o.text}</span>
            </span>
          </Label>
        ))}
      </div>
    </fieldset>
  );
}

/** Lo último que se decidió, para poder deshacerlo cuando el aviso ya se fue. */
function History({ row, locale }: { row: RecurringExpense; locale: string }) {
  const { t } = useI18n();
  const { busy, undo } = useChargeActions();
  const entries = (row.log ?? []).filter((e) => e.status !== "reopened").slice(-HISTORY).reverse();
  if (entries.length === 0) return null;
  return (
    <section>
      <h3 className="mb-2 text-sm font-medium text-fg">{t("Últimas veces", "Latest")}</h3>
      <ul className="divide-y divide-line/80 rounded-field border border-line">
        {entries.map((e) => (
          <li key={e.date} className="flex items-center gap-3 py-1.5 pl-3.5 pr-1.5">
            <span className="min-w-0 flex-1 text-sm">
              <span className="font-medium text-fg">{formatDate(e.date, "medium", locale)}</span>{" "}
              <span className="text-fg-muted">
                {e.status === "skipped" ? t("· saltado", "· skipped") : `· ${formatMoney(e.amountCents ?? chargeAmount(row), row.currency, { locale })}${e.auto ? t(" · automático", " · automatic") : ""}`}
              </span>
            </span>
            <Button
              size="sm"
              variant="ghost"
              leftIcon={<Undo2 />}
              disabled={busy}
              onClick={() =>
                undo({ recurringId: row.id, name: row.name, flow: isIncome(row) ? "income" : "expense", date: e.date, amountCents: e.amountCents ?? null, currency: row.currency, status: e.status === "skipped" ? "skipped" : "posted" })
              }
              aria-label={t(`Deshacer el del ${formatDate(e.date, "medium", locale)}`, `Undo the one from ${formatDate(e.date, "medium", locale)}`)}
            >
              {t("Deshacer", "Undo")}
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
