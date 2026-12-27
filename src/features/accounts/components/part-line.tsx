"use client";

import { useI18n } from "@/components/i18n/provider";
import { formatMoney } from "@/lib/money";
import { formatShare } from "../shares";

/** «Tu parte (40 %): 480 €»; en las listas, sin el porcentaje. Siempre junto al saldo entero, nunca en su lugar. */
export function PartLine({ bps, cents, currency }: { bps?: number; cents: number; currency: string }) {
  const { t, locale } = useI18n();
  return (
    <>
      {t("Tu parte", "Your share")}
      {bps !== undefined && ` (${formatShare(bps, locale)})`}: <span className="money">{formatMoney(cents, currency, { locale })}</span>
    </>
  );
}
