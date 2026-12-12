import type { Metadata } from "next";
import { RecurringView } from "@/features/recurring/components/recurring-view";
import { listRecurring } from "@/features/recurring/service";
import { getUserCategories } from "@/features/transactions/queries";
import { todayISO } from "@/lib/dates";
import { requireUser } from "@/server/session";
import { getUserSettings } from "@/server/settings";

export const metadata: Metadata = { title: "Gastos recurrentes" };

export default async function RecurringPage() {
  const user = await requireUser();
  const [rows, categories, settings] = await Promise.all([
    listRecurring(user.id),
    getUserCategories(user.id),
    getUserSettings(user.id),
  ]);
  return <RecurringView rows={rows} categories={categories} currency={settings.baseCurrency} today={todayISO()} />;
}
