"use client";

import { useState, type FormEvent } from "react";
import { useAction } from "@/components/host/host";
import { useI18n } from "@/components/i18n/provider";
import { AmountInput, Field, Input, Select, toast } from "@/components/ui";
import type { AssetDetails, LoanStatus } from "@/lib/db/schema/investments";
import { toCents } from "@/lib/money";
import { updateManualPriceAction, updateTermsAction } from "../actions";
import { loanStatusLabel } from "../product-text";
import type { LoanDetails } from "../products";
import { DecimalInput, useSubmit, type SheetFormProps } from "./form-bits";
import { LoanFields, useLoanTerms } from "./loan-fields";
import { parseDecimal } from "./operation-form";

interface ValueFormProps extends SheetFormProps {
  assetId: string;
  currency: string;
  details: AssetDetails | null;
  onDone: () => void;
}

/** Poner al día lo que vale algo sin precio de mercado: en total o, si se sigue por unidades, por unidad. */
export function ValueForm({ formId, assetId, currency, details, onSubmittingChange, onDone }: ValueFormProps) {
  const updateManualPrice = useAction(updateManualPriceAction);
  const { t, lang } = useI18n();
  const perUnit = details?.kind === "option" || (details?.kind === "pension" && details.byUnits);
  const [valueCents, setValueCents] = useState<number | null>(null);
  const [priceText, setPriceText] = useState("");
  const { errors, submit } = useSubmit(onSubmittingChange);
  // Aquí el cero vale: una opción que ya no vale nada.
  const price = /^0+([.,]0*)?$/.test(priceText.trim()) ? 0 : parseDecimal(priceText, lang);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const missing = t("Indica el valor actual.", "Enter the current value.");
    const saved = await submit(perUnit ? { unitPrice: price === null ? missing : undefined } : { currentValueCents: valueCents === null ? missing : undefined }, () =>
      updateManualPrice(assetId, perUnit ? { unitPrice: price ?? 0 } : { currentValueCents: valueCents ?? 0 }),
    );
    if (!saved) return;
    toast.success(t("Valor actualizado", "Value updated"));
    onDone();
  }

  return (
    <form id={formId} onSubmit={(e) => void onSubmit(e)} noValidate className="flex flex-col gap-4">
      {perUnit ? (
        <Field
          label={`${details?.kind === "option" ? t("Prima actual por unidad", "Current premium per unit") : t("Valor liquidativo actual", "Current net asset value")} (${currency})`}
          error={errors.unitPrice}
        >
          <DecimalInput value={priceText} onText={setPriceText} placeholder={t("3,50", "3.50")} data-autofocus="" />
        </Field>
      ) : (
        <Field label={t("Valor actual total", "Total current value")} error={errors.currentValueCents}>
          <AmountInput currency={currency} valueCents={valueCents} onChangeCents={setValueCents} data-autofocus="" />
        </Field>
      )}
    </form>
  );
}

const STATUSES: readonly LoanStatus[] = ["active", "late", "default"];

/** Nombre, condiciones y estado de un crowdfunding o de una renta fija. */
export function TermsForm({
  formId,
  asset,
  units,
  price,
  onSubmittingChange,
  onDone,
}: SheetFormProps & { asset: { id: string; name: string; quoteCurrency: string; details: LoanDetails }; units: number; price: number; onDone: () => void }) {
  const updateTerms = useAction(updateTermsAction);
  const { t } = useI18n();
  const { details, quoteCurrency } = asset;
  const crowdfunding = details.kind === "crowdfunding" ? details : null;
  const nominalCents = toCents(units, quoteCurrency);
  const terms = useLoanTerms(details);
  const [name, setName] = useState(asset.name);
  const [platform, setPlatform] = useState(crowdfunding?.platform ?? "");
  const [status, setStatus] = useState<LoanStatus>(crowdfunding?.status ?? "active");
  const [valueCents, setValueCents] = useState<number | null>(toCents(units * price, quoteCurrency));
  const { errors, submit } = useSubmit(onSubmittingChange);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const saved = await submit({ name: name.trim() ? undefined : t("Ponle un nombre.", "Give it a name.") }, () =>
      updateTerms(asset.id, { name, platform, status: crowdfunding ? status : undefined, ...terms.values, currentValueCents: valueCents }),
    );
    if (!saved) return;
    toast.success(t("Cambios guardados", "Changes saved"));
    onDone();
  }

  return (
    <form id={formId} onSubmit={(e) => void onSubmit(e)} noValidate className="flex flex-col gap-4">
      {crowdfunding && (
        <Field label={t("Cómo va", "How it’s going")} error={errors.status}>
          <Select
            value={status}
            onChange={(e) => {
              const next = e.target.value as LoanStatus;
              // En impago no se cuenta con recuperar nada hasta que se diga; al salir de él, vuelve a valer lo prestado.
              if (next === "default") setValueCents(0);
              else if (status === "default") setValueCents(nominalCents);
              setStatus(next);
            }}
          >
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {loanStatusLabel(s, t)}
              </option>
            ))}
          </Select>
        </Field>
      )}
      <Field
        label={status === "default" ? t("Cuánto esperas recuperar", "How much you expect to recover") : t("Cuánto vale hoy", "What it’s worth today")}
        error={errors.currentValueCents}
        hint={status === "default" ? t("Lo que falte hasta lo que pusiste sale como pérdida.", "Whatever is missing from what you put in shows as a loss.") : undefined}
      >
        <AmountInput currency={quoteCurrency} valueCents={valueCents} onChangeCents={setValueCents} />
      </Field>
      <Field label={t("Nombre", "Name")} error={errors.name}>
        <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
      </Field>
      {crowdfunding && (
        <Field label={t("Plataforma (opcional)", "Platform (optional)")} error={errors.platform}>
          <Input value={platform} onChange={(e) => setPlatform(e.target.value)} maxLength={60} />
        </Field>
      )}
      <LoanFields terms={terms} errors={errors} withInterest={details.type !== "bill"} />
    </form>
  );
}
