"use client";

import { useState, type ComponentPropsWithRef } from "react";
import { CurrencyOptions } from "@/components/currency-options";
import { useI18n } from "@/components/i18n/provider";
import { Field, Input, Select, toast } from "@/components/ui";
import { cn } from "@/lib/cn";
import { todayISO } from "@/lib/dates";
import type { ActionResult } from "@/lib/result";

/** Piezas comunes a los formularios de los tipos con campos propios y de los cobros. */

export type FieldErrors = Record<string, string | undefined>;

/** Lo que recibe cualquier formulario que se envía desde el botón fijo del panel. */
export interface SheetFormProps {
  formId: string;
  onSubmittingChange: (submitting: boolean) => void;
}

/** Envío con errores por campo, aviso si falla y el botón del panel cargando. */
export function useSubmit(onSubmittingChange: (submitting: boolean) => void) {
  const [errors, setErrors] = useState<FieldErrors>({});
  async function submit<T>(missing: FieldErrors, run: () => Promise<ActionResult<T>>): Promise<{ data: T } | null> {
    const found = Object.fromEntries(Object.entries(missing).filter(([, message]) => message));
    setErrors(found);
    if (Object.keys(found).length > 0) return null;
    onSubmittingChange(true);
    const res = await run();
    onSubmittingChange(false);
    if (res.ok) return { data: res.data };
    setErrors(res.fieldErrors ?? {});
    toast.error(res.error);
    return null;
  }
  return { errors, submit };
}

/** Número con decimales escrito a mano (gramos, prima, interés…). Se lee con `parseDecimal`. */
export function DecimalInput({ onText, className, ...props }: Omit<ComponentPropsWithRef<"input">, "onChange" | "size" | "prefix"> & { onText: (text: string) => void }) {
  return <Input inputMode="decimal" autoComplete="off" {...props} onChange={(e) => onText(e.target.value.replace(/[^\d.,]/g, ""))} className={cn("money", className)} />;
}

/** Un número ya guardado, tal como se escribiría en el idioma de la persona. */
export const decimalText = (n: number, decimalComma: boolean): string => {
  const text = String(Number(n.toFixed(6)));
  return decimalComma ? text.replace(".", ",") : text;
};

/** Moneda y fecha, una al lado de la otra. Sin `onCurrency`, solo la fecha. */
export function CurrencyAndDate({
  currency,
  onCurrency,
  date,
  onDate,
  dateLabel,
  error,
}: {
  currency: string;
  onCurrency?: (currency: string) => void;
  date: string;
  onDate: (date: string) => void;
  dateLabel?: string;
  error?: string;
}) {
  const { t } = useI18n();
  const dateField = (
    <Field label={dateLabel ?? t("Fecha", "Date")} error={error}>
      <Input type="date" value={date} max={todayISO()} onChange={(e) => onDate(e.target.value)} required />
    </Field>
  );
  if (!onCurrency) return dateField;
  return (
    <div className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2">
      <Field label={t("Moneda", "Currency")}>
        <Select value={currency} onChange={(e) => onCurrency(e.target.value)}>
          <CurrencyOptions current={currency} />
        </Select>
      </Field>
      {dateField}
    </div>
  );
}

/** Aviso corto dentro de un formulario. */
export function FormNote({ children }: { children: React.ReactNode }) {
  return <p className="rounded-field bg-surface-sunken px-4 py-3 text-sm leading-relaxed text-fg-muted">{children}</p>;
}
