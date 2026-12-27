"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "@/components/host/navigation";
import { useAction } from "@/components/host/host";
import { useI18n } from "@/components/i18n/provider";
import { AmountInput, Button, Field, Input, Sheet, toast } from "@/components/ui";
import { formatMoney } from "@/lib/money";
import { addContributionAction } from "../actions";
import type { GoalView } from "../calc";

export type ContributionKind = "add" | "withdraw";

export interface ContributionSheetProps {
  open: boolean;
  onClose: () => void;
  goal: Pick<GoalView, "id" | "name" | "currency">;
  kind: ContributionKind;
  savedCents: number;
  today: string;
}

/** Hoja para apartar dinero o devolverlo. Móntala con una `key` nueva en cada apertura. */
export function ContributionSheet({ open, onClose, goal, kind, savedCents, today }: ContributionSheetProps) {
  const addContribution = useAction(addContributionAction);
  const { t, locale } = useI18n();
  const router = useRouter();
  const formId = useId();
  const [amountCents, setAmountCents] = useState<number | null>(null);
  const [date, setDate] = useState(today);
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, startTransition] = useTransition();
  const adding = kind === "add";

  function submit() {
    if (!amountCents) {
      setErrors({ amountCents: t("Introduce un importe.", "Enter an amount.") });
      return;
    }
    startTransition(async () => {
      const result = await addContribution(goal.id, { kind, amountCents, date, note });
      if (!result.ok) {
        setErrors(result.fieldErrors ?? {});
        toast.error(result.error);
        return;
      }
      toast.success(adding ? t("Dinero apartado", "Money set aside") : t("Dinero retirado", "Money withdrawn"), {
        description: formatMoney(amountCents, goal.currency, { locale }),
      });
      onClose();
      router.refresh();
    });
  }

  return (
    <Sheet
      open={open}
      onClose={saving ? () => {} : onClose}
      title={adding ? t("Apartar dinero", "Set money aside") : t("Retirar dinero", "Withdraw money")}
      description={
        adding
          ? t("Lo reservas para este objetivo. Sigue estando donde lo tengas: no es un gasto.", "You reserve it for this goal. It stays wherever you keep it: it isn't an expense.")
          : t("Vuelve a quedar libre. Si te lo has gastado, apúntalo también en Movimientos.", "It becomes free again. If you've spent it, add it in Transactions too.")
      }
      footer={
        <Button type="submit" form={formId} size="lg" fullWidth loading={saving}>
          {adding ? t("Apartar", "Set aside") : t("Retirar", "Withdraw")}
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
        <Field
          label={t("Importe", "Amount")}
          error={errors.amountCents}
          hint={adding ? undefined : t(`Tienes ${formatMoney(savedCents, goal.currency, { locale })} apartados.`, `You have ${formatMoney(savedCents, goal.currency, { locale })} set aside.`)}
        >
          <AmountInput currency={goal.currency} valueCents={amountCents} onChangeCents={setAmountCents} data-autofocus="" />
        </Field>
        <Field label={t("Fecha", "Date")} error={errors.date}>
          <Input type="date" max={today} value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label={t("Nota (opcional)", "Note (optional)")} error={errors.note}>
          <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={120} autoComplete="off" />
        </Field>
      </form>
    </Sheet>
  );
}
