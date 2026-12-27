import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { GoalScreen } from "@/features/goals/components/goal-screen";
import { getGoalDetail, listGoalAccounts } from "@/features/goals/service";
import { todayISO } from "@/lib/dates";
import { getI18n } from "@/server/i18n";
import { requireUser } from "@/server/session";
import { getUserSettings } from "@/server/settings";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("Objetivo", "Goal") };
}

export default async function GoalPage({ params }: PageProps<"/app/objetivos/[id]">) {
  const user = await requireUser();
  const { id } = await params;
  const [{ baseCurrency }, detail, accounts] = await Promise.all([getUserSettings(user.id), getGoalDetail(user.id, id), listGoalAccounts(user.id)]);
  if (!detail) notFound();
  return <GoalScreen {...detail} accounts={accounts} baseCurrency={baseCurrency} today={todayISO()} />;
}
