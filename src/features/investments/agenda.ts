import "server-only";
import type { AgendaSource } from "@/features/agenda/types";
import { tables } from "@/lib/db";
import { currentLang } from "@/server/i18n";
import { investmentEvents, toAgendaEvent } from "./events";

export { investmentEvents, toAgendaEvent };

export const investmentsSource: AgendaSource = {
  id: "investments",
  load: async ({ userId, from, to }) => {
    const [assets, ops, payments] = await Promise.all([tables.assets.all(userId), tables.investmentOps.all(userId), tables.dividends.all(userId)]);
    return investmentEvents({ assets, ops, payments }, { from, to }, currentLang());
  },
};
