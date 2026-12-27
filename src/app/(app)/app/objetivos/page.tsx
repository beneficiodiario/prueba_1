import type { Metadata } from "next";
import { GoalsView } from "@/features/goals/components/goals-view";
import { getGoalsOverview, listGoalAccounts } from "@/features/goals/service";
import { todayISO } from "@/lib/dates";
import { getI18n } from "@/server/i18n";
import { requireUser } from "@/server/session";
import { getUserSettings } from "@/server/settings";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("Objetivos", "Goals") };
}

export default async function GoalsPage() {
  const user = await requireUser();
  const { baseCurrency } = await getUserSettings(user.id);
  const [overview, accounts] = await Promise.all([getGoalsOverview(user.id, baseCurrency), listGoalAccounts(user.id)]);
  return <GoalsView {...overview} accounts={accounts} baseCurrency={baseCurrency} today={todayISO()} />;
}
