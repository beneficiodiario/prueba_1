"use client";

import { useId, useState, useTransition } from "react";
import Link from "@/components/host/link";
import { useRouter } from "@/components/host/navigation";
import { SkipForward, Undo2 } from "lucide-react";
import { useAction } from "@/components/host/host";
import { useI18n } from "@/components/i18n/provider";
import { AmountInput, Button, Field, Input, Sheet, buttonClasses, toast } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { TransactionKind } from "@/lib/db/schema";
import { formatDate, monthKey, type ISODate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import type { ActionResult } from "@/lib/result";
import { routes } from "@/lib/site";
import { confirmChargeAction, skipChargeAction, undoChargeAction } from "../actions";

/** Una vez concreta de un recurrente. */
export interface ChargeRef {
  recurringId: string;
  name: string;
  flow: TransactionKind;
  /** Fecha prevista: la identifica. */
  date: ISODate;
  amountCents: number | null;
  currency: string;
  /** Sin decidir, apuntada o saltada. */
  status: "open" | "posted" | "skipped";
  /** Día del movimiento, si ya está apuntada. */
  paidOn?: ISODate;
}

/** Saltar y deshacer desde cualquier pantalla, con su aviso. */
export function useChargeActions() {
  const undoCharge = useAction(undoChargeAction);
  const skipCharge = useAction(skipChargeAction);
  const confirmCharge = useAction(confirmChargeAction);
  const { t, locale } = useI18n();
  const router = useRouter();
  const [busy, startTransition] = useTransition();

  function run(action: () => Promise<ActionResult<void>>, onDone: () => void, onError?: (result: Extract<ActionResult<void>, { ok: false }>) => void) {
    startTransition(async () => {
      const result = await action();
      if (result.ok) onDone();
      else {
        onError?.(result);
        toast.error(result.error);
      }
      // También si falla: suele ser que ya se había decidido en otro dispositivo.
      router.refresh();
    });
  }

  const describe = (charge: ChargeRef) => `${charge.name} · ${formatDate(charge.date, "medium", locale)}`;

  function undo(charge: ChargeRef, onDone?: () => void) {
    run(
      () => undoCharge(charge.recurringId, charge.date),
      () => {
        onDone?.();
        toast.success(t("Deshecho", "Undone"), { description: describe(charge) });
      },
    );
  }

  const undoable = (charge: ChargeRef) => ({ description: describe(charge), action: { label: t("Deshacer", "Undo"), onClick: () => undo(charge) } });

  function skip(charge: ChargeRef, onDone?: () => void) {
    run(
      () => skipCharge(charge.recurringId, charge.date),
      () => {
        onDone?.();
        toast.success(t("Saltado esta vez", "Skipped this time"), undoable(charge));
      },
    );
  }

  function confirm(charge: ChargeRef, values: { amountCents: number | null; paidOn: string }, onDone: () => void, onFieldErrors: (errors: Record<string, string>) => void) {
    run(
      () => confirmCharge(charge.recurringId, { date: charge.date, amountCents: values.amountCents, paidOn: values.paidOn }),
      () => {
        onDone();
        toast.success(charge.flow === "income" ? t("Ingreso apuntado en Movimientos", "Income added to Transactions") : t("Cargo apuntado en Movimientos", "Payment added to Transactions"), undoable(charge));
      },
      (result) => onFieldErrors(result.fieldErrors ?? {}),
    );
  }

  return { busy, confirm, skip, undo };
}

/** Hoja de una vez: se confirma con su importe y su fecha, se salta o, si ya está decidida, se deshace. */
export function ChargeSheet({ charge, open, today, onClose }: { charge: ChargeRef | null; open: boolean; today: ISODate; onClose: () => void }) {
  // La clave reinicia el formulario al cambiar de vez, pero no al cerrar: la hoja se va con su contenido.
  return charge && <ChargeForm key={`${charge.recurringId}:${charge.date}:${charge.status}`} charge={charge} open={open} today={today} onClose={onClose} />;
}

function ChargeForm({ charge, open, today, onClose }: { charge: ChargeRef; open: boolean; today: ISODate; onClose: () => void }) {
  const { t, locale } = useI18n();
  const formId = useId();
  const { busy, confirm, skip, undo } = useChargeActions();
  const [amountCents, setAmountCents] = useState(charge.amountCents);
  const [paidOn, setPaidOn] = useState(charge.paidOn ?? charge.date);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const income = charge.flow === "income";
  const planned = formatDate(charge.date, "long", locale);

  if (charge.status !== "open") {
    const posted = charge.status === "posted";
    const day = charge.paidOn ?? charge.date;
    return (
      <Sheet
        open={open}
        onClose={busy ? () => {} : onClose}
        title={charge.name}
        description={posted ? t(`Apuntado el ${formatDate(day, "long", locale)}`, `Recorded on ${formatDate(day, "long", locale)}`) : t(`Saltado: tocaba el ${planned}`, `Skipped: it was due on ${planned}`)}
        footer={
          <Button size="lg" variant="secondary" fullWidth leftIcon={<Undo2 />} loading={busy} onClick={() => undo(charge, onClose)}>
            {t("Deshacer", "Undo")}
          </Button>
        }
      >
        <div className="flex flex-col gap-4">
          {posted && charge.amountCents !== null && <p className="money text-3xl font-bold text-fg">{formatMoney(charge.amountCents, charge.currency, { locale })}</p>}
          <p className="text-sm text-fg-muted">
            {posted
              ? t("Al deshacerlo se borra el movimiento y, si es una deuda, vuelve el capital que había bajado.", "Undoing it deletes the transaction and, for a debt, adds the principal back.")
              : t("Al deshacerlo vuelve a quedar pendiente.", "Undoing it makes it due again.")}
          </p>
          {posted && (
            <Link href={`${routes.transactions}?mes=${monthKey(day)}`} className={cn(buttonClasses({ variant: "ghost", size: "sm" }), "self-start")}>
              {t("Ver en Movimientos", "View in Transactions")}
            </Link>
          )}
        </div>
      </Sheet>
    );
  }

  return (
    <Sheet
      open={open}
      onClose={busy ? () => {} : onClose}
      title={income ? t(`¿Ha llegado ${charge.name}?`, `Has ${charge.name} arrived?`) : t(`¿Se ha pagado ${charge.name}?`, `Has ${charge.name} been paid?`)}
      description={charge.date <= today ? t(`Tocaba el ${planned}`, `It was due on ${planned}`) : t(`Toca el ${planned}`, `It’s due on ${planned}`)}
      footer={
        <div className="flex flex-col gap-2 sm:flex-row-reverse">
          <Button type="submit" form={formId} size="lg" fullWidth loading={busy}>
            {t("Apuntar", "Record")}
          </Button>
          <Button size="lg" variant="ghost" fullWidth leftIcon={<SkipForward />} disabled={busy} onClick={() => skip(charge, onClose)}>
            {t("Saltar esta vez", "Skip this time")}
          </Button>
        </div>
      }
    >
      <form
        id={formId}
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          confirm(charge, { amountCents, paidOn }, onClose, setErrors);
        }}
        className="grid grid-cols-1 gap-5 sm:grid-cols-2"
      >
        <Field label={t("Importe de esta vez", "Amount this time")} error={errors.amountCents}>
          <AmountInput currency={charge.currency} valueCents={amountCents} onChangeCents={setAmountCents} />
        </Field>
        <Field label={income ? t("Día del cobro", "Date received") : t("Día del pago", "Date paid")} error={errors.paidOn}>
          <Input type="date" value={paidOn} onChange={(e) => setPaidOn(e.target.value)} />
        </Field>
        <p className="text-sm text-fg-muted sm:col-span-2">{t("Solo cambia esta vez: las siguientes siguen como estaban.", "This only changes this one: the next ones stay as they were.")}</p>
      </form>
    </Sheet>
  );
}
