"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "@/components/host/navigation";
import { useAction } from "@/components/host/host";
import { useI18n } from "@/components/i18n/provider";
import { AmountInput, Button, Field, Input, Sheet, toast } from "@/components/ui";
import { todayISO } from "@/lib/dates";
import type { Property } from "@/lib/db/schema";
import { saveValuationAction } from "../actions";

/** Hoja para apuntar lo que vale un inmueble en una fecha. Móntala con una `key` nueva en cada apertura. */
export function ValueSheet({ open, onClose, property }: { open: boolean; onClose: () => void; property: Property }) {
  const saveValuation = useAction(saveValuationAction);
  const { t } = useI18n();
  const router = useRouter();
  const formId = useId();
  const today = todayISO();
  const [cents, setCents] = useState<number | null>(null);
  const [date, setDate] = useState(today);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, startTransition] = useTransition();

  function submit() {
    startTransition(async () => {
      const result = await saveValuation(property.id, { date, cents });
      if (!result.ok) {
        setErrors(result.fieldErrors ?? {});
        toast.error(result.error);
        return;
      }
      toast.success(t("Valor guardado", "Value saved"));
      onClose();
      router.refresh();
    });
  }

  return (
    <Sheet
      open={open}
      onClose={saving ? () => {} : onClose}
      title={t("Poner un valor", "Set a value")}
      description={t("De una tasación, de una oferta o el que tú creas. Del inmueble entero.", "From an appraisal, an offer or your own judgement. For the whole property.")}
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
        <Field label={t("Valor", "Value")} error={errors.cents}>
          <AmountInput currency={property.currency} valueCents={cents} onChangeCents={setCents} data-autofocus="" />
        </Field>
        <Field label={t("Fecha", "Date")} hint={t("Si ese día ya tenía un valor, se sustituye.", "If that day already has a value, it's replaced.")} error={errors.date}>
          <Input type="date" value={date} min={property.purchaseDate} max={today} onChange={(e) => setDate(e.target.value)} />
        </Field>
      </form>
    </Sheet>
  );
}
