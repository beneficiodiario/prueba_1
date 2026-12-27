import "server-only";
import type { AgendaContext, AgendaEvent, AgendaSource } from "@/features/agenda/types";
import { tables } from "@/lib/db";
import { translator, type Lang } from "@/lib/i18n";
import { routes } from "@/lib/site";
import { currentLang } from "@/server/i18n";
import { scheduledEvents, type ScheduledEvent, type ScheduleInput } from "./schedule";

const investmentPath = (assetId: string) => `${routes.investments}/${assetId}`;

/** Algo previsto de una inversión. Sin cuenta: hasta que se cobra no se sabe a cuál llegará. */
export const toAgendaEvent = (source: string, { assetId, date, text, amountCents, currency, type }: ScheduledEvent): AgendaEvent => ({
  id: `${source}:${assetId}:${type}:${date}`,
  date,
  title: text,
  kind: type === "expiry" ? "info" : "income",
  amountCents,
  currency,
  status: "planned",
  accountId: null,
  href: investmentPath(assetId),
});

/** Vencimientos e intereses previstos, y los dividendos e intereses ya cobrados (por lo que llegó, sin lo retenido). */
export function investmentEvents(input: ScheduleInput, { from, to }: Pick<AgendaContext, "from" | "to">, lang: Lang): AgendaEvent[] {
  const t = translator(lang);
  const names = new Map(input.assets.map((asset) => [asset.id, asset.name]));
  const planned = scheduledEvents(input, { from, to, lang }).map((event) => toAgendaEvent("investments", event));
  const paid = input.payments.flatMap((p): AgendaEvent[] => {
    const name = names.get(p.assetId);
    if (name === undefined || p.date < from || p.date > to) return [];
    const title = p.type === "dividend" ? t(`Dividendo de ${name}`, `${name} dividend`) : t(`Intereses de ${name}`, `Interest from ${name}`);
    return [
      {
        id: `investments:paid:${p.id}`,
        date: p.date,
        title,
        kind: "income",
        amountCents: p.grossCents - p.originTaxCents - p.spainTaxCents,
        currency: p.currency,
        status: "done",
        accountId: p.accountId,
        href: investmentPath(p.assetId),
      },
    ];
  });
  return [...planned, ...paid];
}

export const investmentsSource: AgendaSource = {
  id: "investments",
  load: async ({ userId, from, to }) => {
    const [assets, ops, payments] = await Promise.all([tables.assets.all(userId), tables.investmentOps.all(userId), tables.dividends.all(userId)]);
    return investmentEvents({ assets, ops, payments }, { from, to }, currentLang());
  },
};
