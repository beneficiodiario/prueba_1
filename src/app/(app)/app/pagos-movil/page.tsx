import type { Metadata } from "next";
import { toAccountOption } from "@/features/accounts/calc";
import { CapturesView } from "@/features/captures/components/captures-view";
import { loadCapturePage } from "@/features/captures/inbox";
import { accountTagOf } from "@/features/notifications/devices";
import { toTagOption } from "@/features/rules/types";
import { site } from "@/lib/site";
import { getI18n } from "@/server/i18n";
import { requireUser } from "@/server/session";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("Pagos con el móvil", "Phone payments") };
}

export default async function PhonePaymentsPage() {
  const user = await requireUser();
  const { devices, payments, categories, accounts, tags, baseCurrency } = await loadCapturePage(user.id);
  return (
    <CapturesView
      devices={devices}
      payments={payments}
      categories={categories}
      accounts={accounts.map(toAccountOption)}
      tags={tags.map(toTagOption)}
      baseCurrency={baseCurrency}
      account={accountTagOf(user.id)}
      appUrl={site.url}
    />
  );
}
