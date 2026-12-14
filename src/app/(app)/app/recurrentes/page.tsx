import type { Metadata } from "next";
import { toAccountOption } from "@/features/accounts/calc";
import { listAccounts } from "@/features/accounts/service";
import { RecurringView } from "@/features/recurring/components/recurring-view";
import { listRecurring } from "@/features/recurring/service";
import { getUserCategories } from "@/features/transactions/queries";
import { todayISO } from "@/lib/dates";
import { requireUser } from "@/server/session";
import { getUserSettings } from "@/server/settings";

export const metadata: Metadata = { title: "Gastos recurrentes" };

export default async function RecurringPage() {
  const user = await requireUser();
  const [rows, categories, accounts, settings] = await Promise.all([
    listRecurring(user.id),
    getUserCategories(user.id),
    listAccounts(user.id),
    getUserSettings(user.id),
  ]);
  return (
    <RecurringView
      rows={rows}
      categories={categories}
      accounts={accounts.filter((a) => a.currency === settings.baseCurrency).map(toAccountOption)}
      currency={settings.baseCurrency}
      today={todayISO()}
    />
  );
}
