import "server-only";
import type { AgendaSource } from "@/features/agenda/types";
import { toAgendaEvent } from "@/features/investments/agenda";
import { scheduledEvents } from "@/features/investments/schedule";
import { getPlanAccessById } from "@/features/plans/access";
import { tables } from "@/lib/db";
import { currentLang } from "@/server/i18n";
import { getUserSettings } from "@/server/settings";
import { getDividendsView } from "./server";

/**
 * Dividendos estimados, solo para quien tenga Investor. Van aparte de las demás fechas de inversiones
 * porque piden datos al mercado: si no responde, el resto de la agenda sale igual.
 */
export const estimatedDividendsSource: AgendaSource = {
  id: "dividends",
  load: async ({ userId, from, to }) => {
    if ((await getPlanAccessById(userId)).plan !== "investor") return [];
    const [settings, assets] = await Promise.all([getUserSettings(userId), tables.assets.all(userId)]);
    const { expected } = await getDividendsView(userId, settings.baseCurrency);
    return scheduledEvents({ assets, ops: [], payments: [], dividends: expected }, { from, to, lang: currentLang() }).map((event) => toAgendaEvent("dividends", event));
  },
};
