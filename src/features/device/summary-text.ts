import { parseISODate } from "@/lib/dates";
import { i18nFor, type Lang } from "@/lib/i18n";
import { formatMoney } from "@/lib/money";
import type { DeviceSummary, SummaryTexts } from "./types";

/** Los textos del widget. Llevan el mes y la fecha escritos: siguen siendo ciertos aunque no se abra la app en semanas. */
export function summaryTexts(summary: DeviceSummary, lang: Lang, timeZone?: string): SummaryTexts {
  const { t, locale } = i18nFor(lang);
  const month = new Intl.DateTimeFormat(locale, { month: "long" }).format(parseISODate(summary.month));
  const money = (cents: number, approximate: boolean) => `${approximate ? "≈ " : ""}${formatMoney(cents, summary.currency, { locale })}`;
  const balanceLabel = {
    netWorth: t("Patrimonio neto", "Net worth"),
    money: t("Todo tu dinero", "All your money"),
    investments: t("Inversiones y carteras", "Investments and wallets"),
    month: t(`Balance de ${month}`, `${month} balance`),
  }[summary.balance.kind];
  return {
    spentLabel: t(`Gastos de ${month}`, `${month} expenses`),
    spent: money(summary.spentCents, summary.spentApproximate),
    balanceLabel,
    balance: money(summary.balance.cents, summary.balance.approximate),
    date: new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone }).format(new Date(summary.at)),
  };
}
