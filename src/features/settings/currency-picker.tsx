"use client";

import { ChevronDown } from "lucide-react";
import { CurrencyOptions } from "@/components/currency-options";
import { useI18n } from "@/components/i18n/provider";
import { cn } from "@/lib/cn";
import { SUPPORTED_CURRENCIES } from "@/lib/money";
import { useBaseCurrency } from "./use-base-currency";

/**
 * Moneda principal en una píldora ("€ EUR"), a la vista en el inicio. Encima va el `<select>` del
 * sistema, transparente: en el móvil abre su lista de siempre.
 */
export function CurrencyPicker({ baseCurrency, className }: { baseCurrency: string; className?: string }) {
  const { t } = useI18n();
  const { currency, pending, change } = useBaseCurrency(baseCurrency);
  // El de la lista y no el de `Intl`, que cambia según la versión del navegador.
  const symbol = SUPPORTED_CURRENCIES.find((c) => c.code === currency)?.symbol ?? currency;
  return (
    <div
      className={cn(
        "relative inline-flex h-11 shrink-0 items-center gap-1.5 rounded-pill border border-line bg-surface pl-3.5 pr-2.5 text-[15px] font-semibold text-fg shadow-e1 transition-colors hover:bg-surface-sunken has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand-500",
        pending && "opacity-70",
        className,
      )}
    >
      {symbol !== currency && <span aria-hidden className="text-fg-muted">{symbol}</span>}
      <span aria-hidden>{currency}</span>
      <ChevronDown aria-hidden className="size-4 text-fg-subtle" />
      <select
        aria-label={t("Moneda principal", "Main currency")}
        value={currency}
        aria-busy={pending || undefined}
        onChange={(e) => change(e.target.value)}
        className="absolute inset-0 size-full cursor-pointer appearance-none rounded-pill bg-surface text-base text-fg opacity-0"
      >
        <CurrencyOptions current={currency} />
      </select>
    </div>
  );
}
