import type { Metadata } from "next";
import { SplitsView } from "@/features/splits/components/splits-view";
import { listSplits } from "@/features/splits/service";
import { todayISO } from "@/lib/dates";
import { getI18n } from "@/server/i18n";
import { requireUser } from "@/server/session";
import { getUserSettings } from "@/server/settings";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("Dividir gastos", "Split bills") };
}

export default async function SplitsPage() {
  const user = await requireUser();
  const [splits, settings] = await Promise.all([listSplits(user.id), getUserSettings(user.id)]);
  return <SplitsView splits={splits} currency={settings.baseCurrency} today={todayISO()} />;
}
