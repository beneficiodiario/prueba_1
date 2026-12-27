"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "@/components/host/navigation";
import { useAction } from "@/components/host/host";
import { useI18n } from "@/components/i18n/provider";
import { AmountInput, Button, Field, Input, Sheet, toast } from "@/components/ui";
import { todayISO } from "@/lib/dates";
import { formatMoney, rescaleCents } from "@/lib/money";
import { createTransferAction } from "../actions";
import type { AccountOption } from "../calc";
import { AccountSelect } from "./account-select";

export interface TransferSheetProps {
  open: boolean;
  onClose: () => void;
  accounts: readonly AccountOption[];
  /** Cuenta de la que sale el dinero, ya elegida. */
  fromId?: string;
}

/** Hoja para pasar dinero de una cuenta a otra. Móntala con una `key` nueva en cada apertura. */
export function TransferSheet({ open, onClose, accounts, fromId }: TransferSheetProps) {
  const createTransfer = useAction(createTransferAction);
  const { t, locale } = useI18n();
  const router = useRouter();
  const formId = useId();
  const [from, setFrom] = useState<AccountOption | null>(accounts.find((a) => a.id === fromId) ?? accounts[0] ?? null);
  const [to, setTo] = useState<AccountOption | null>(accounts.find((a) => a.id !== from?.id) ?? null);
  const [amountCents, setAmountCents] = useState<number | null>(null);
  const [receivedCents, setReceivedCents] = useState<number | null>(null);
  const [date, setDate] = useState(todayISO());
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, startTransition] = useTransition();
  const exchange = from !== null && to !== null && from.currency !== to.currency;

  function chooseFrom(next: AccountOption | null) {
    setFrom(next);
    setAmountCents((cents) => rescaleCents(cents, from?.currency, next?.currency));
  }

  function chooseTo(next: AccountOption | null) {
    setTo(next);
    setReceivedCents((cents) => rescaleCents(cents, to?.currency, next?.currency));
  }

  function submit() {
    const local: Record<string, string> = {};
    if (!from) local.fromAccountId = t("Elige de qué cuenta sale.", "Choose the account it comes from.");
    if (!to) local.toAccountId = t("Elige a qué cuenta va.", "Choose the account it goes to.");
    if (!amountCents) local.amountCents = t("Introduce un importe mayor que cero.", "Enter an amount greater than zero.");
    if (exchange && !receivedCents) local.receivedCents = t(`Indica cuánto llega en ${to.currency}.`, `Enter how much arrives in ${to.currency}.`);
    if (!date) local.date = t("Elige una fecha.", "Choose a date.");
    setErrors(local);
    if (Object.keys(local).length > 0) return;
    startTransition(async () => {
      const result = await createTransfer({
        fromAccountId: from?.id,
        toAccountId: to?.id,
        amountCents,
        receivedCents: exchange ? receivedCents : null,
        date,
        note: note.trim() || null,
      });
      if (!result.ok) {
        setErrors(result.fieldErrors ?? {});
        toast.error(result.error);
        return;
      }
      toast.success(t("Traspaso apuntado", "Transfer added"), {
        description: `${formatMoney(result.data.amountCents, result.data.currency, { locale })} · ${from?.name} → ${to?.name}`,
      });
      onClose();
      router.refresh();
    });
  }

  return (
    <Sheet
      open={open}
      onClose={saving ? () => {} : onClose}
      title={t("Traspaso entre cuentas", "Transfer between accounts")}
      description={t("No cuenta como gasto ni como ingreso. Solo lo apunta aquí: no mueve dinero en tu banco.", "It doesn't count as an expense or income. It's only recorded here: no money moves at your bank.")}
      footer={
        <Button type="submit" form={formId} size="lg" fullWidth loading={saving}>
          {t("Apuntar traspaso", "Add transfer")}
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
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <Field label={t("Desde", "From")} error={errors.fromAccountId}>
            <AccountSelect accounts={accounts} value={from?.id ?? null} onChange={chooseFrom} emptyLabel={t("Elige una cuenta", "Choose an account")} />
          </Field>
          <Field label={t("Hacia", "To")} error={errors.toAccountId}>
            <AccountSelect accounts={accounts} value={to?.id ?? null} onChange={chooseTo} emptyLabel={t("Elige una cuenta", "Choose an account")} />
          </Field>
        </div>
        <Field label={exchange ? t(`Sale en ${from.currency}`, `Amount sent in ${from.currency}`) : t("Importe", "Amount")} error={errors.amountCents}>
          <AmountInput currency={from?.currency} valueCents={amountCents} onChangeCents={setAmountCents} data-autofocus="" />
        </Field>
        {exchange && (
          <Field label={t(`Llega en ${to.currency}`, `Amount received in ${to.currency}`)} hint={t("Lo que entra de verdad, con el cambio y las comisiones ya aplicados.", "What actually arrives, after the exchange rate and fees.")} error={errors.receivedCents}>
            <AmountInput currency={to.currency} valueCents={receivedCents} onChangeCents={setReceivedCents} />
          </Field>
        )}
        <Field label={t("Fecha", "Date")} error={errors.date}>
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label={t("Nota (opcional)", "Note (optional)")} error={errors.note}>
          <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} autoComplete="off" />
        </Field>
      </form>
    </Sheet>
  );
}
