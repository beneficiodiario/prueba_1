import type { Metadata } from "next";
import { AccountsView } from "@/features/accounts/components/accounts-view";
import { getAccountsOverview } from "@/features/accounts/service";
import { getI18n } from "@/server/i18n";
import { requireUser } from "@/server/session";
import { getUserSettings } from "@/server/settings";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("Cuentas", "Accounts") };
}

export default async function AccountsPage() {
  const user = await requireUser();
  const { baseCurrency } = await getUserSettings(user.id);
  const { accounts, totalCents, approximate } = await getAccountsOverview(user.id, baseCurrency);
  return <AccountsView accounts={accounts} totalCents={totalCents} approximate={approximate} baseCurrency={baseCurrency} />;
}
