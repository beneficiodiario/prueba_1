"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "@/components/host/navigation";
import { Trash2 } from "lucide-react";
import { useAction } from "@/components/host/host";
import { useI18n } from "@/components/i18n/provider";
import { AmountInput, Button, Field, Input, SegmentedControl, Select, Sheet, Switch, toast } from "@/components/ui";
import { todayISO } from "@/lib/dates";
import type { Property } from "@/lib/db/schema";
import { formatMoney, formatPercent } from "@/lib/money";
import { saveDebtAction } from "../actions";
import type { LinkableDebt } from "../service";
import { parsePercentText, percentText } from "./bits";

export interface DebtSheetProps {
  open: boolean;
  onClose: () => void;
  property: Property;
  /** Hipotecas y préstamos de Recurrentes que se pueden vincular. */
  linkable: LinkableDebt[];
}

/** Hoja para vincular una hipoteca de Recurrentes o apuntar la deuda aquí. Móntala con una `key` nueva en cada apertura. */
export function DebtSheet({ open, onClose, property, linkable }: DebtSheetProps) {
  const saveDebt = useAction(saveDebtAction);
  const { t, lang, locale } = useI18n();
  const router = useRouter();
  const formId = useId();
  const today = todayISO();
  const { debt, currency, ownershipPercent } = property;
  const loan = debt?.type === "loan" ? debt : null;
  const linkedId = debt?.type === "recurring" && linkable.some((r) => r.id === debt.recurringId) ? debt.recurringId : null;
  const [type, setType] = useState<"recurring" | "loan">(linkable.length > 0 && !loan ? "recurring" : "loan");
  const [recurringId, setRecurringId] = useState(linkedId ?? (linkable.find((r) => r.kind === "mortgage") ?? linkable[0])?.id ?? "");
  const [pendingCents, setPendingCents] = useState<number | null>(loan?.pendingCents ?? null);
  const [asOf, setAsOf] = useState(loan?.asOf ?? today);
  const [monthlyCents, setMonthlyCents] = useState<number | null>(loan?.monthlyCents ?? null);
  const [rate, setRate] = useState(percentText(loan?.annualRate != null ? loan.annualRate * 100 : null, lang));
  const [endDate, setEndDate] = useState(loan?.endDate ?? "");
  const [shared, setShared] = useState(debt?.shared ?? false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, startTransition] = useTransition();
  const [removing, startRemoving] = useTransition();
  const busy = saving || removing;
  const share = formatPercent(ownershipPercent / 100, { signed: false, digits: ownershipPercent % 1 ? 2 : 0, locale });

  function save(input: unknown, message: string, start: typeof startTransition) {
    start(async () => {
      const result = await saveDebt(property.id, input);
      if (!result.ok) {
        setErrors(result.fieldErrors ?? {});
        toast.error(result.error);
        return;
      }
      toast.success(message);
      onClose();
      router.refresh();
    });
  }

  function submit() {
    const percent = parsePercentText(rate);
    const onlyMine = ownershipPercent < 100 && shared;
    save(
      type === "recurring"
        ? { type, shared: onlyMine, recurringId }
        : { type, shared: onlyMine, pendingCents, asOf, monthlyCents, annualRate: percent === null ? null : percent / 100, endDate: endDate || null },
      t("Hipoteca guardada", "Mortgage saved"),
      startTransition,
    );
  }

  return (
    <Sheet
      open={open}
      onClose={busy ? () => {} : onClose}
      title={t("Hipoteca o préstamo", "Mortgage or loan")}
      footer={
        <Button type="submit" form={formId} size="lg" fullWidth loading={saving} disabled={removing}>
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
        {linkable.length > 0 ? (
          <SegmentedControl
            ariaLabel={t("De dónde sale la deuda", "Where the debt comes from")}
            fullWidth
            value={type}
            onChange={setType}
            options={[
              { value: "recurring", label: t("De Recurrentes", "From Recurring") },
              { value: "loan", label: t("Apuntarla aquí", "Add it here") },
            ]}
          />
        ) : null}

        {type === "recurring" ? (
          <Field
            label={t("Cuál es", "Which one")}
            hint={t("Seguirá bajando con cada cargo que marques en Recurrentes, y contará una sola vez.", "It keeps going down with every payment you record in Recurring, and it's only counted once.")}
            error={errors.recurringId}
          >
            <Select value={recurringId} onChange={(e) => setRecurringId(e.target.value)}>
              {linkable.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                  {r.pendingCents === null ? "" : ` · ${formatMoney(r.pendingCents, r.currency, { locale, trimZeros: true })}`}
                </option>
              ))}
            </Select>
          </Field>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              <Field label={t("Cuánto queda por pagar", "Left to pay")} hint={t("El capital pendiente, sin intereses futuros.", "Outstanding principal, without future interest.")} error={errors.pendingCents}>
                <AmountInput currency={currency} valueCents={pendingCents} onChangeCents={setPendingCents} />
              </Field>
              <Field label={t("En qué fecha", "As of")} hint={t("Desde ese día baja sola con la cuota.", "From then on it goes down with each payment.")} error={errors.asOf}>
                <Input type="date" value={asOf} max={today} onChange={(e) => setAsOf(e.target.value)} />
              </Field>
              <Field label={t("Cuota al mes (opcional)", "Monthly payment (optional)")} error={errors.monthlyCents}>
                <AmountInput currency={currency} valueCents={monthlyCents} onChangeCents={setMonthlyCents} />
              </Field>
              <Field label={t("Interés anual (%)", "Annual interest (%)")} hint={t("TIN. Separa intereses y capital.", "Nominal rate. Splits interest and principal.")} error={errors.annualRate}>
                <Input inputMode="decimal" autoComplete="off" value={rate} onChange={(e) => setRate(e.target.value)} placeholder={t("2,5", "2.5")} />
              </Field>
            </div>
            <Field label={t("Fecha de fin (opcional)", "End date (optional)")} hint={t("Si no la sabes, la calculamos con la cuota.", "If you don't know it, we work it out from the payment.")} error={errors.endDate}>
              <Input type="date" value={endDate} min={asOf} onChange={(e) => setEndDate(e.target.value)} />
            </Field>
          </>
        )}

        {ownershipPercent < 100 ? (
          <div className="flex items-center justify-between gap-3">
            <label htmlFor={`${formId}-shared`} className="text-sm font-medium text-fg">
              {t("La deuda es de todos los propietarios", "The debt belongs to all the owners")}
              <span className="block font-normal text-fg-subtle">
                {t(`Actívalo si el importe es el total y solo te toca tu ${share}.`, `Turn it on if the amount is the total and you only owe your ${share}.`)}
              </span>
            </label>
            <Switch id={`${formId}-shared`} checked={shared} onCheckedChange={setShared} />
          </div>
        ) : null}

        {debt ? (
          <Button
            variant="ghost-danger"
            size="sm"
            leftIcon={<Trash2 />}
            loading={removing}
            disabled={saving}
            onClick={() => save(null, t("Hipoteca quitada del inmueble", "Mortgage removed from the property"), startRemoving)}
            className="self-center"
          >
            {debt.type === "recurring" ? t("Desvincular", "Unlink") : t("Quitar la hipoteca", "Remove the mortgage")}
          </Button>
        ) : null}
      </form>
    </Sheet>
  );
}
