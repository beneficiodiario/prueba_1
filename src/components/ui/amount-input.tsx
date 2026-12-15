"use client";

import { useRef, useState, type ComponentPropsWithoutRef } from "react";
import { useI18n } from "@/components/i18n/provider";
import { cn } from "@/lib/cn";
import { DEFAULT_CURRENCY, currencySymbol } from "@/lib/money";
import { amountTextToCents, centsToEditable as toEditable, sanitizeAmountText } from "./amount-format";
import { controlClasses } from "./field";

export interface AmountInputProps
  extends Omit<ComponentPropsWithoutRef<"input">, "value" | "defaultValue" | "onChange" | "size" | "type" | "name"> {
  valueCents: number | null;
  onChangeCents: (cents: number | null) => void;
  currency?: string;
  /** `hero`: cifra gigante centrada para la pantalla de "nuevo gasto". */
  size?: "md" | "hero";
  /** Si se indica, añade un `<input type="hidden">` con los céntimos para formularios. */
  name?: string;
}

function symbolGoesFirst(currency: string, locale: string): boolean {
  try {
    const parts = new Intl.NumberFormat(locale, { style: "currency", currency }).formatToParts(1);
    return parts.findIndex((p) => p.type === "currency") < parts.findIndex((p) => p.type === "integer");
  } catch {
    return false;
  }
}

/**
 * Entrada de importe amable: teclado decimal, acepta coma o punto y no reformatea
 * mientras se escribe (solo al salir del campo).
 */
export function AmountInput({
  valueCents,
  onChangeCents,
  currency = DEFAULT_CURRENCY,
  size = "md",
  name,
  className,
  placeholder = "0",
  onBlur,
  ...props
}: AmountInputProps) {
  const { lang, locale } = useI18n();
  const inputRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState(() => toEditable(valueCents, currency, lang));
  const [syncedCents, setSyncedCents] = useState(valueCents);

  // Si el valor cambia desde fuera (reset, OCR de ticket…), se refleja en el texto.
  if (valueCents !== syncedCents) {
    setSyncedCents(valueCents);
    if (amountTextToCents(text, currency) !== valueCents) setText(toEditable(valueCents, currency, lang));
  }

  const symbol = currencySymbol(currency, locale);
  const first = symbolGoesFirst(currency, locale);
  const hero = size === "hero";

  const input = (
    <input
      ref={inputRef}
      type="text"
      inputMode="decimal"
      autoComplete="off"
      enterKeyHint="done"
      placeholder={placeholder}
      value={text}
      onChange={(e) => {
        const next = sanitizeAmountText(e.target.value);
        setText(next);
        const cents = amountTextToCents(next, currency);
        setSyncedCents(cents);
        onChangeCents(cents);
      }}
      onBlur={(e) => {
        setText(toEditable(amountTextToCents(text, currency), currency, lang));
        onBlur?.(e);
      }}
      className={cn(
        "money min-w-0 bg-transparent font-bold text-fg placeholder:text-fg-subtle focus-visible:outline-hidden",
        hero
          ? "rounded-2xl text-center text-[56px] leading-none tracking-[-0.04em] focus-visible:bg-brand-500/8 sm:text-[64px]"
          : "flex-1 text-xl",
      )}
      style={hero ? { width: `${Math.max(1, (text || placeholder).length) + 0.4}ch` } : undefined}
      {...props}
    />
  );

  const symbolEl = (
    <span
      aria-hidden
      className={cn("money shrink-0 font-semibold text-fg-subtle", hero ? "text-3xl sm:text-4xl" : "text-lg")}
    >
      {symbol}
    </span>
  );

  return (
    <>
      <div
        onPointerDown={(e) => {
          if (e.target !== inputRef.current) {
            e.preventDefault();
            inputRef.current?.focus();
          }
        }}
        className={cn(
          "flex cursor-text",
          hero
            ? "items-baseline justify-center gap-1.5 py-2"
            : cn(
                controlClasses,
                "h-14 items-center gap-2 px-4 focus-within:border-brand-500 focus-within:bg-surface focus-within:ring-4 focus-within:ring-brand-500/15",
                "has-[input[aria-invalid=true]]:border-danger has-[input[aria-invalid=true]]:ring-danger/15",
              ),
          className,
        )}
      >
        {first && symbolEl}
        {input}
        {!first && symbolEl}
      </div>
      {name && <input type="hidden" name={name} value={valueCents ?? ""} />}
    </>
  );
}
