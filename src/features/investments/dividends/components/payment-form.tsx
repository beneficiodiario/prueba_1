"use client";

import { useState, type FormEvent } from "react";
import { CurrencyOptions } from "@/components/currency-options";
import { useAction } from "@/components/host/host";
import { useI18n } from "@/components/i18n/provider";
import { AmountInput, Field, Input, SegmentedControl, Select, toast } from "@/components/ui";
import type { AccountOption } from "@/features/accounts/calc";
import { AccountSelect } from "@/features/accounts/components/account-select";
import type { AssetKind } from "@/lib/db/schema/investments";
import { todayISO } from "@/lib/dates";
import { formatMoney, rescaleCents } from "@/lib/money";
import { addPaymentAction, updatePaymentAction } from "../../actions";
import { useSubmit, type SheetFormProps } from "../../components/form-bits";
import { netCentsOf, type PaymentView } from "../calc";
import type { PaymentInput } from "../service";

/** Inversión de la que puede llegar un cobro. */
export interface PayingAsset {
  id: string;
  name: string;
  kind: AssetKind;
  currency: string;
}

export interface PaymentFormProps extends SheetFormProps {
  assets: readonly PayingAsset[];
  accounts: readonly AccountOption[];
  editing: PaymentView | null;
  onDone: () => void;
}

const isLoanKind = (kind: AssetKind | undefined) => kind === "crowdfunding" || kind === "fixed";

/** Apuntar un dividendo o unos intereses: bruto, lo retenido fuera y en España y, si se quiere, la cuenta a la que llegó. */
export function PaymentForm({ formId, assets, accounts, editing, onSubmittingChange, onDone }: PaymentFormProps) {
  const addPayment = useAction(addPaymentAction);
  const updatePayment = useAction(updatePaymentAction);
  const { t, locale } = useI18n();
  // Un id por formulario abierto: reintentar el envío no apunta el cobro dos veces.
  const [id] = useState(() => editing?.id ?? crypto.randomUUID());
  const only = assets.length === 1 ? assets[0] : undefined;
  const [assetId, setAssetId] = useState(editing?.assetId ?? only?.id ?? "");
  const [type, setType] = useState<PaymentView["type"]>(editing?.type ?? (isLoanKind(only?.kind) ? "interest" : "dividend"));
  const [currency, setCurrency] = useState(editing?.currency ?? only?.currency ?? assets[0]?.currency ?? "EUR");
  const [grossCents, setGrossCents] = useState<number | null>(editing?.grossCents ?? null);
  const [originTaxCents, setOriginTaxCents] = useState<number | null>(editing?.originTaxCents || null);
  const [spainTaxCents, setSpainTaxCents] = useState<number | null>(editing?.spainTaxCents || null);
  const [date, setDate] = useState(editing?.date ?? todayISO());
  const [account, setAccount] = useState<AccountOption | null>(accounts.find((a) => a.id === editing?.accountId) ?? null);
  const converts = account !== null && account.currency !== currency;
  const [receivedCents, setReceivedCents] = useState<number | null>(editing && converts ? editing.receivedCents : null);
  const { errors, submit } = useSubmit(onSubmittingChange);

  const netCents = netCentsOf({ grossCents: grossCents ?? 0, originTaxCents: originTaxCents ?? 0, spainTaxCents: spainTaxCents ?? 0 });

  const changeCurrency = (next: string) => {
    setGrossCents((cents) => rescaleCents(cents, currency, next));
    setOriginTaxCents((cents) => rescaleCents(cents, currency, next));
    setSpainTaxCents((cents) => rescaleCents(cents, currency, next));
    setReceivedCents(null);
    setCurrency(next);
  };
  const changeAsset = (next: string) => {
    setAssetId(next);
    const asset = assets.find((a) => a.id === next);
    if (!asset || editing) return;
    setType(isLoanKind(asset.kind) ? "interest" : "dividend");
    changeCurrency(asset.currency);
  };

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const payment: PaymentInput = {
      assetId,
      type,
      date,
      grossCents: grossCents ?? 0,
      originTaxCents: originTaxCents ?? 0,
      spainTaxCents: spainTaxCents ?? 0,
      currency,
      accountId: account?.id ?? null,
      receivedCents: converts ? receivedCents : null,
      note: editing?.note,
    };
    const saved = await submit(
      {
        assetId: assetId ? undefined : t("Elige de qué inversión es.", "Choose which investment it’s from."),
        grossCents: grossCents ? undefined : t("Indica el importe bruto.", "Enter the gross amount."),
        spainTaxCents: netCents < 0 ? t("Las retenciones no pueden pasar del importe bruto.", "Tax withheld can’t be more than the gross amount.") : undefined,
        date: !date || date > todayISO() ? t("Elige una fecha de hoy o anterior.", "Choose today’s date or earlier.") : undefined,
      },
      () => (editing ? updatePayment(id, payment) : addPayment(id, payment)),
    );
    if (!saved) return;
    toast.success(editing ? t("Cobro actualizado", "Payment updated") : t("Cobro guardado", "Payment saved"), {
      description: !editing && account ? t(`Lo hemos apuntado como ingreso en ${account.name}.`, `We’ve added it as income in ${account.name}.`) : undefined,
    });
    onDone();
  }

  return (
    <form id={formId} onSubmit={(e) => void onSubmit(e)} noValidate className="flex flex-col gap-4">
      {!only && (
        <Field label={t("Inversión", "Investment")} error={errors.assetId}>
          <Select value={assetId} onChange={(e) => changeAsset(e.target.value)}>
            <option value="">{t("Elige una", "Choose one")}</option>
            {assets.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </Select>
        </Field>
      )}
      <SegmentedControl
        options={[
          { value: "dividend", label: t("Dividendo", "Dividend") },
          { value: "interest", label: t("Intereses", "Interest") },
        ]}
        value={type}
        onChange={setType}
        size="sm"
        fullWidth
        ariaLabel={t("Tipo de cobro", "Type of payment")}
      />
      <Field label={t("Importe bruto", "Gross amount")} error={errors.grossCents} hint={t("Antes de retenciones, como sale en tu extracto.", "Before tax withheld, as shown on your statement.")}>
        <AmountInput currency={currency} valueCents={grossCents} onChangeCents={setGrossCents} data-autofocus="" />
      </Field>
      <div className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2">
        <Field label={t("Retención en origen", "Tax withheld abroad")} error={errors.originTaxCents}>
          <AmountInput currency={currency} valueCents={originTaxCents} onChangeCents={setOriginTaxCents} />
        </Field>
        <Field label={t("Retención en España", "Tax withheld in Spain")} error={errors.spainTaxCents}>
          <AmountInput currency={currency} valueCents={spainTaxCents} onChangeCents={setSpainTaxCents} />
        </Field>
        <Field label={t("Moneda", "Currency")} error={errors.currency}>
          <Select value={currency} onChange={(e) => changeCurrency(e.target.value)}>
            <CurrencyOptions current={currency} />
          </Select>
        </Field>
        <Field label={t("Fecha de cobro", "Payment date")} error={errors.date}>
          <Input type="date" value={date} max={todayISO()} onChange={(e) => setDate(e.target.value)} required />
        </Field>
      </div>
      <p className="flex items-baseline justify-between gap-3 rounded-field bg-surface-sunken px-4 py-3 text-[15px] text-fg" aria-live="polite">
        <span className="font-medium">{t("Neto", "Net")}</span>
        <span className="money text-lg font-bold">{formatMoney(netCents, currency, { locale })}</span>
      </p>
      {accounts.length > 0 && (
        <Field
          label={t("Cuenta a la que llegó (opcional)", "Account it went to (optional)")}
          error={errors.accountId}
          hint={account ? t("Se apunta allí como ingreso, una sola vez.", "It’s added there as income, just once.") : undefined}
        >
          <AccountSelect
            accounts={accounts}
            value={account?.id ?? null}
            onChange={(next) => {
              setAccount(next);
              setReceivedCents(null);
            }}
            emptyLabel={t("No apuntarlo en ninguna", "Don’t add it to any")}
          />
        </Field>
      )}
      {converts && (
        <Field
          label={t(`Cuánto llegó, en ${account.currency} (opcional)`, `How much arrived, in ${account.currency} (optional)`)}
          error={errors.receivedCents}
          hint={t("Si lo dejas vacío, convertimos el neto al cambio de ese día.", "Leave it blank and we’ll convert the net amount at that day’s rate.")}
        >
          <AmountInput currency={account.currency} valueCents={receivedCents} onChangeCents={setReceivedCents} />
        </Field>
      )}
    </form>
  );
}
