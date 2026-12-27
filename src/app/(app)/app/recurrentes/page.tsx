import type { Metadata } from "next";
import { toAccountOption } from "@/features/accounts/calc";
import { listAccounts } from "@/features/accounts/service";
import { RecurringView } from "@/features/recurring/components/recurring-view";
import { listRecurring, recurringTotals, suggestRecurring } from "@/features/recurring/service";
import { requestToday } from "@/features/recurring/state";
import { createFxConverter, getUserCategories } from "@/features/transactions/queries";
import { getI18n } from "@/server/i18n";
import { requireUser } from "@/server/session";
import { getUserSettings } from "@/server/settings";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("Recurrentes", "Recurring") };
}

export default async function RecurringPage() {
  const user = await requireUser();
  // Antes de los servicios: ordenan por nombre según el idioma activo.
  await getI18n();
  const [rows, categories, accounts, settings, today] = await Promise.all([
    listRecurring(user.id),
    getUserCategories(user.id),
    listAccounts(user.id),
    getUserSettings(user.id),
    requestToday(user.id),
  ]);
  return (
    <RecurringView
      rows={rows}
      totals={await recurringTotals(rows, today, createFxConverter(settings.baseCurrency))}
      // Sin esperarlas: son una ayuda, y la pantalla no puede depender de ellas.
      suggestions={suggestRecurring(user.id, rows, today)}
      categories={categories}
      accounts={accounts.map(toAccountOption)}
      currency={settings.baseCurrency}
      today={today}
    />
  );
}
