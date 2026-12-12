import type { Metadata } from "next";
import { SplitsView } from "@/features/splits/components/splits-view";
import { listSplits } from "@/features/splits/service";
import { todayISO } from "@/lib/dates";
import { requireUser } from "@/server/session";
import { getUserSettings } from "@/server/settings";

export const metadata: Metadata = { title: "Dividir gastos" };

export default async function SplitsPage() {
  const user = await requireUser();
  const [splits, settings] = await Promise.all([listSplits(user.id), getUserSettings(user.id)]);
  return <SplitsView splits={splits} currency={settings.baseCurrency} today={todayISO()} />;
}
