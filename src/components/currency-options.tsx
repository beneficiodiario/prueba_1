"use client";

import { useI18n } from "@/components/i18n/provider";
import { MAIN_CURRENCIES, SUPPORTED_CURRENCIES, currencyName } from "@/lib/money";

const CODES: readonly string[] = SUPPORTED_CURRENCIES.map((c) => c.code);
const OTHERS = CODES.filter((code) => !MAIN_CURRENCIES.includes(code));

/**
 * Opciones de moneda para un `<Select>`: las más usadas primero y las demás por nombre.
 * `current`: la que tiene ahora el dato, por si ya no está en la lista (así no se pierde al editar).
 */
export function CurrencyOptions({ current }: { current?: string }) {
  const { t, lang, locale } = useI18n();
  const option = (code: string) => (
    <option key={code} value={code}>
      {code} · {currencyName(code, lang)}
    </option>
  );
  const others = [...OTHERS].sort((a, b) => currencyName(a, lang).localeCompare(currencyName(b, lang), locale));
  return (
    <>
      {current && !CODES.includes(current) && option(current)}
      <optgroup label={t("Más usadas", "Most used")}>{MAIN_CURRENCIES.map(option)}</optgroup>
      <optgroup label={t("Todas las demás", "All others")}>{others.map(option)}</optgroup>
    </>
  );
}
