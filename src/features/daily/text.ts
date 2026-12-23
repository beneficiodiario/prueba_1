import type { Lang } from "@/lib/i18n";
import { LOCALES } from "@/lib/i18n";
import { formatMoney, minorUnitDigits } from "@/lib/money";
import { goalUnit } from "./rules";

/** Texto de una meta con sus importes («{10}») en la moneda de la persona. */
export function goalText(text: Record<Lang, string>, lang: Lang, currency: string): string {
  const unit = goalUnitCents(currency);
  return text[lang].replace(/\{(\d+)\}/g, (_, n: string) => formatMoney(Number(n) * unit, currency, { locale: LOCALES[lang], trimZeros: true }));
}

/** Lo que vale «1» en las metas, en unidades menores de la moneda. */
export const goalUnitCents = (currency: string): number => goalUnit(currency) * 10 ** minorUnitDigits(currency);

export const capitalize = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
