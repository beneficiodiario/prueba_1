import type { Metadata } from "next";
import { listAccounts } from "@/features/accounts/service";
import { AgendaView } from "@/features/agenda/components/agenda-view";
import { agendaMonth, loadAgenda } from "@/features/agenda/service";
import { requestToday } from "@/features/recurring/state";
import { firstParam } from "@/features/transactions/period";
import { createFxConverter } from "@/features/transactions/queries";
import { getI18n } from "@/server/i18n";
import { requireUser } from "@/server/session";
import { getUserSettings } from "@/server/settings";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("Agenda", "Calendar") };
}

export default async function AgendaPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser();
  await getI18n();
  const sp = await searchParams;
  const [settings, today, accounts] = await Promise.all([getUserSettings(user.id), requestToday(user.id), listAccounts(user.id)]);
  const { month, min, max } = agendaMonth(firstParam(sp.mes) ?? null, today);
  return (
    <AgendaView
      agenda={await loadAgenda(user.id, { month, today, accounts, fx: createFxConverter(settings.baseCurrency) })}
      month={month}
      minMonth={min}
      maxMonth={max}
      mode={firstParam(sp.vista) === "mes" ? "mes" : "lista"}
      accountNames={Object.fromEntries(accounts.map((a) => [a.id, a.name]))}
      currency={settings.baseCurrency}
      today={today}
    />
  );
}
