"use client";

import { useState } from "react";
import { useI18n } from "@/components/i18n/provider";
import { Field, Input, Select } from "@/components/ui";
import type { LoanTerms, Payout } from "@/lib/db/schema/investments";
import { payoutLabel } from "../product-text";
import { DecimalInput, decimalText, type FieldErrors } from "./form-bits";
import { parseDecimal } from "./operation-form";

const PAYOUTS: readonly Payout[] = ["maturity", "month", "quarter", "half", "year"];

/** Interés previsto, vencimiento y cada cuánto paga. Todo se puede dejar en blanco. */
export function useLoanTerms(initial?: LoanTerms) {
  const { lang } = useI18n();
  const [rate, setRate] = useState(initial?.annualRate ? decimalText(initial.annualRate * 100, lang === "es") : "");
  const [maturityDate, setMaturityDate] = useState(initial?.maturityDate ?? "");
  const [payout, setPayout] = useState<Payout>(initial?.payout ?? "maturity");
  const percent = parseDecimal(rate, lang);
  const values: LoanTerms = { annualRate: percent === null ? null : percent / 100, maturityDate: maturityDate || null, payout };
  return { values, rate, setRate, maturityDate, setMaturityDate, payout, setPayout };
}

export function LoanFields({ terms, errors, withInterest = true }: { terms: ReturnType<typeof useLoanTerms>; errors: FieldErrors; withInterest?: boolean }) {
  const { t } = useI18n();
  return (
    <>
      <div className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2">
        {withInterest && (
          <Field label={t("Interés anual, % (opcional)", "Yearly interest, % (optional)")} error={errors.annualRate}>
            <DecimalInput value={terms.rate} onText={terms.setRate} placeholder={t("3,5", "3.5")} />
          </Field>
        )}
        <Field label={t("Vencimiento (opcional)", "Maturity date (optional)")} error={errors.maturityDate}>
          <Input type="date" value={terms.maturityDate} max="2199-12-31" onChange={(e) => terms.setMaturityDate(e.target.value)} />
        </Field>
      </div>
      {withInterest && (
        <Field label={t("Cuándo paga los intereses", "When it pays interest")}>
          <Select value={terms.payout} onChange={(e) => terms.setPayout(e.target.value as Payout)}>
            {PAYOUTS.map((p) => (
              <option key={p} value={p}>
                {payoutLabel(p, t)}
              </option>
            ))}
          </Select>
        </Field>
      )}
    </>
  );
}
