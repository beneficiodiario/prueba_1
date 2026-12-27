import type { Metadata } from "next";
import { MonthReviewView } from "@/features/month-review/components/month-review-view";
import { getMonthReview } from "@/features/month-review/service";
import { firstParam } from "@/features/transactions/period";
import { getI18n } from "@/server/i18n";
import { requireUser } from "@/server/session";
import { getUserSettings } from "@/server/settings";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("Cierre del mes", "Month review") };
}

export default async function MonthReviewPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser();
  const [i18n, { mes }, { baseCurrency }] = await Promise.all([getI18n(), searchParams, getUserSettings(user.id)]);
  return <MonthReviewView review={await getMonthReview(user.id, baseCurrency, firstParam(mes))} i18n={i18n} />;
}
