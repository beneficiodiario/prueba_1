import type { Metadata } from "next";
import { toAccountOption } from "@/features/accounts/calc";
import { listAccounts } from "@/features/accounts/service";
import { RecurringView } from "@/features/recurring/components/recurring-view";
import { listRecurring, recurringTotals } from "@/features/recurring/service";
import { createFxConverter, getUserCategories } from "@/features/transactions/queries";
import { todayISO } from "@/lib/dates";
import { getI18n } from "@/server/i18n";
import { requireUser } from "@/server/session";
import { getUserSettings } from "@/server/settings";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("Gastos recurrentes", "Recurring payments") };
}

export default async function RecurringPage() {
  const user = await requireUser();
  // Antes de los servicios: ordenan por nombre según el idioma activo.
  await getI18n();
  const [rows, categories, accounts, settings] = await Promise.all([
    listRecurring(user.id),
    getUserCategories(user.id),
    listAccounts(user.id),
    getUserSettings(user.id),
  ]);
  const today = todayISO();
  return (
    <RecurringView
      rows={rows}
      totals={await recurringTotals(rows, today, createFxConverter(settings.baseCurrency))}
      categories={categories}
      accounts={accounts.map(toAccountOption)}
      currency={settings.baseCurrency}
      today={today}
    />
  );
}
