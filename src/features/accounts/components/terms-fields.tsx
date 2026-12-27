"use client";

import { useId } from "react";
import { useI18n } from "@/components/i18n/provider";
import { Field, Input, SegmentedControl } from "@/components/ui";
import type { AccountPermission } from "@/lib/db/schema";
import { DEFAULT_PERMISSION, PERMISSIONS, permissionText } from "../permissions";
import { formatShare, parseShare, shareText } from "../shares";
import type { Terms } from "../sharing";

/** Lo que se está escribiendo: el porcentaje es texto hasta que se guarda. */
export interface TermsDraft {
  permission: AccountPermission;
  share: string;
}

export const NEW_TERMS: TermsDraft = { permission: DEFAULT_PERMISSION, share: "" };

export const draftOf = ({ permission, shareBps }: Terms, locale: string): TermsDraft => ({ permission, share: shareText(shareBps, locale) });

/** Condiciones listas para enviar. Un porcentaje que no se entiende llega como NaN y lo rechaza el servidor. */
export const termsOfDraft = ({ permission, share }: TermsDraft): Terms => ({
  permission,
  shareBps: share.trim() ? (parseShare(share) ?? Number.NaN) : null,
});

export interface TermsFieldsProps {
  value: TermsDraft;
  onChange: (value: TermsDraft) => void;
  /** Porcentaje libre para esta persona. */
  freeBps: number;
  shareError?: string;
}

/** Qué puede hacer una persona en la cuenta y qué parte es suya. */
export function TermsFields({ value, onChange, freeBps, shareError }: TermsFieldsProps) {
  const { t, lang, locale } = useI18n();
  const hintId = useId();
  const share = parseShare(value.share);
  const left = freeBps - (share ?? 0);
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        <p className="text-sm font-medium text-fg">{t("Qué puede hacer", "What they can do")}</p>
        <SegmentedControl
          fullWidth
          size="sm"
          ariaLabel={t("Qué puede hacer", "What they can do")}
          options={PERMISSIONS.map((p) => ({ value: p.id, label: p.label[lang] }))}
          value={value.permission}
          onChange={(permission) => onChange({ ...value, permission })}
        />
        <p id={hintId} aria-live="polite" className="text-sm text-fg-subtle">
          {permissionText(value.permission).hint[lang]}
        </p>
      </div>
      <Field
        label={t("Su parte de la cuenta (%, opcional)", "Their share of the account (%, optional)")}
        error={shareError}
        hint={
          share !== null && left >= 0
            ? t(
                `Tu total contará solo tu parte de esta cuenta: ${formatShare(left, locale)}. Si lo quitas, volverá a contar entera.`,
                `Your total will only count your share of this account: ${formatShare(left, locale)}. Clear it and the whole account counts again.`,
              )
            : t(
                `Queda libre un ${formatShare(freeBps, locale)}. Con porcentajes, cada uno cuenta su parte y veis quién debe a quién.`,
                `You have ${formatShare(freeBps, locale)} left. With percentages, each person counts their share and you all see who owes whom.`,
              )
        }
      >
        <Input
          inputMode="decimal"
          autoComplete="off"
          maxLength={7}
          placeholder={t("Sin porcentaje", "No percentage")}
          value={value.share}
          onChange={(e) => onChange({ ...value, share: e.target.value })}
        />
      </Field>
    </div>
  );
}
