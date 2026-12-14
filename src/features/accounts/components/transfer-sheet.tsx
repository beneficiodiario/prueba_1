"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AmountInput, Button, Field, Input, Sheet, toast } from "@/components/ui";
import { todayISO } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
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

  function submit() {
    const local: Record<string, string> = {};
    if (!from) local.fromAccountId = "Elige de qué cuenta sale.";
    if (!to) local.toAccountId = "Elige a qué cuenta va.";
    if (!amountCents) local.amountCents = "Introduce un importe mayor que cero.";
    if (exchange && !receivedCents) local.receivedCents = `Indica cuánto llega en ${to.currency}.`;
    if (!date) local.date = "Elige una fecha.";
    setErrors(local);
    if (Object.keys(local).length > 0) return;
    startTransition(async () => {
      const result = await createTransferAction({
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
      toast.success("Traspaso apuntado", {
        description: `${formatMoney(result.data.amountCents, result.data.currency)} · ${from?.name} → ${to?.name}`,
      });
      onClose();
      router.refresh();
    });
  }

  return (
    <Sheet
      open={open}
      onClose={saving ? () => {} : onClose}
      title="Traspaso entre cuentas"
      description="No cuenta como gasto ni como ingreso. Solo lo apunta aquí: no mueve dinero en tu banco."
      footer={
        <Button type="submit" form={formId} size="lg" fullWidth loading={saving}>
          Apuntar traspaso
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
          <Field label="Desde" error={errors.fromAccountId}>
            <AccountSelect accounts={accounts} value={from?.id ?? null} onChange={setFrom} emptyLabel="Elige una cuenta" />
          </Field>
          <Field label="Hacia" error={errors.toAccountId}>
            <AccountSelect accounts={accounts} value={to?.id ?? null} onChange={setTo} emptyLabel="Elige una cuenta" />
          </Field>
        </div>
        <Field label={exchange ? `Sale en ${from.currency}` : "Importe"} error={errors.amountCents}>
          <AmountInput currency={from?.currency} valueCents={amountCents} onChangeCents={setAmountCents} data-autofocus="" />
        </Field>
        {exchange && (
          <Field label={`Llega en ${to.currency}`} hint="Lo que entra de verdad, con el cambio y las comisiones ya aplicados." error={errors.receivedCents}>
            <AmountInput currency={to.currency} valueCents={receivedCents} onChangeCents={setReceivedCents} />
          </Field>
        )}
        <Field label="Fecha" error={errors.date}>
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="Nota (opcional)" error={errors.note}>
          <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} autoComplete="off" />
        </Field>
      </form>
    </Sheet>
  );
}
