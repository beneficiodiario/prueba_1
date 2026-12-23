"use client";

import { useId } from "react";
import { useI18n } from "@/components/i18n/provider";
import { FieldError, Input, Label } from "@/components/ui";

interface PurchaseTimeFieldProps {
  /** "HH:MM", o "" si no se sabe. */
  value: string;
  onChange: (value: string) => void;
  /** Se enseña mientras no haya hora. */
  emptyHint: string;
  error?: string;
}

/** Hora de la compra, siempre opcional. Ocupa una línea, debajo de la fecha. */
export function PurchaseTimeField({ value, onChange, emptyHint, error }: PurchaseTimeFieldProps) {
  const { t } = useI18n();
  const id = useId();
  const hint = value ? undefined : emptyHint;
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ") || undefined;

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <Label htmlFor={id}>{t("Hora de la compra", "Time of purchase")}</Label>
          {hint && (
            <p id={`${id}-hint`} className="mt-0.5 text-sm leading-snug text-fg-subtle">
              {hint}
            </p>
          )}
        </div>
        <Input
          id={id}
          type="time"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-describedby={describedBy}
          aria-invalid={error ? true : undefined}
          className="h-10! w-auto! shrink-0 rounded-pill! px-3.5! text-sm"
        />
      </div>
      {error && <FieldError id={`${id}-error`}>{error}</FieldError>}
    </div>
  );
}
