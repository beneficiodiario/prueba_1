"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "@/components/host/navigation";
import { Trash2 } from "lucide-react";
import { useAction } from "@/components/host/host";
import { useI18n } from "@/components/i18n/provider";
import { AmountInput, Button, Field, Sheet, toast } from "@/components/ui";
import type { Property } from "@/lib/db/schema";
import { saveRentalAction } from "../actions";

/** Hoja con lo que entra y lo que se va con el alquiler. Móntala con una `key` nueva en cada apertura. */
export function RentalSheet({ open, onClose, property }: { open: boolean; onClose: () => void; property: Property }) {
  const saveRental = useAction(saveRentalAction);
  const { t } = useI18n();
  const router = useRouter();
  const formId = useId();
  const { rental, currency } = property;
  const [monthlyRentCents, setRent] = useState<number | null>(rental?.monthlyRentCents ?? null);
  const [communityMonthlyCents, setCommunity] = useState<number | null>(rental?.communityMonthlyCents || null);
  const [ibiYearlyCents, setIbi] = useState<number | null>(rental?.ibiYearlyCents || null);
  const [insuranceYearlyCents, setInsurance] = useState<number | null>(rental?.insuranceYearlyCents || null);
  const [repairsYearlyCents, setRepairs] = useState<number | null>(rental?.repairsYearlyCents || null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, startTransition] = useTransition();
  const [removing, startRemoving] = useTransition();
  const busy = saving || removing;

  function save(input: unknown, message: string, start: typeof startTransition) {
    start(async () => {
      const result = await saveRental(property.id, input);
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

  return (
    <Sheet
      open={open}
      onClose={busy ? () => {} : onClose}
      title={t("Alquiler", "Rental")}
      description={t("Importes del inmueble entero, aunque solo sea tuya una parte.", "Amounts for the whole property, even if you only own part of it.")}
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
          save(
            {
              monthlyRentCents,
              communityMonthlyCents: communityMonthlyCents ?? 0,
              ibiYearlyCents: ibiYearlyCents ?? 0,
              insuranceYearlyCents: insuranceYearlyCents ?? 0,
              repairsYearlyCents: repairsYearlyCents ?? 0,
            },
            t("Alquiler guardado", "Rental saved"),
            startTransition,
          );
        }}
        className="flex flex-col gap-5"
      >
        <Field label={t("Alquiler al mes", "Monthly rent")} error={errors.monthlyRentCents}>
          <AmountInput currency={currency} valueCents={monthlyRentCents} onChangeCents={setRent} data-autofocus="" />
        </Field>
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <Field label={t("Comunidad al mes", "Community fees per month")} error={errors.communityMonthlyCents}>
            <AmountInput currency={currency} valueCents={communityMonthlyCents} onChangeCents={setCommunity} />
          </Field>
          <Field label={t("IBI al año", "Property tax per year")} error={errors.ibiYearlyCents}>
            <AmountInput currency={currency} valueCents={ibiYearlyCents} onChangeCents={setIbi} />
          </Field>
          <Field label={t("Seguro al año", "Insurance per year")} error={errors.insuranceYearlyCents}>
            <AmountInput currency={currency} valueCents={insuranceYearlyCents} onChangeCents={setInsurance} />
          </Field>
          <Field label={t("Derramas y arreglos al año", "Repairs and one-offs per year")} error={errors.repairsYearlyCents}>
            <AmountInput currency={currency} valueCents={repairsYearlyCents} onChangeCents={setRepairs} />
          </Field>
        </div>
        {rental ? (
          <Button
            variant="ghost-danger"
            size="sm"
            leftIcon={<Trash2 />}
            loading={removing}
            disabled={saving}
            onClick={() => save(null, t("Alquiler quitado", "Rental removed"), startRemoving)}
            className="self-center"
          >
            {t("Quitar el alquiler", "Remove the rental")}
          </Button>
        ) : null}
      </form>
    </Sheet>
  );
}
