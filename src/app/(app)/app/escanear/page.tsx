import type { Metadata } from "next";
import { PageHeader } from "@/components/ui";
import { toAccountOption } from "@/features/accounts/calc";
import { listAccounts } from "@/features/accounts/service";
import { ReceiptHistory } from "@/features/receipts/components/receipt-history";
import { ReceiptScanner } from "@/features/receipts/components/receipt-scanner";
import { isAiOcrConfigured } from "@/features/receipts/server/ai";
import { listRecentReceipts } from "@/features/receipts/server/service";
import type { CategoryOption } from "@/features/receipts/types";
import { listRules } from "@/features/rules/server/rules";
import { getUserCategories } from "@/features/transactions/queries";
import { categoryName } from "@/lib/categories";
import { getI18n } from "@/server/i18n";
import { getUserSettings } from "@/server/settings";
import { requireUser } from "@/server/session";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("Escanear ticket", "Scan receipt") };
}

export default async function ScanPage() {
  const { t, lang } = await getI18n();
  const user = await requireUser();
  const [settings, allCategories, accounts, receipts, rules] = await Promise.all([
    getUserSettings(user.id),
    getUserCategories(user.id),
    listAccounts(user.id),
    listRecentReceipts(user.id, 20),
    listRules(user.id),
  ]);
  const categories: CategoryOption[] = allCategories
    .filter((c) => c.kind === "expense")
    .map((c) => ({ id: c.id, name: categoryName(c, lang), icon: c.icon, color: c.color }));

  return (
    <div className="mx-auto w-full max-w-xl">
      <PageHeader
        title={t("Escanear ticket", "Scan receipt")}
        subtitle={t("Haz una foto y el gasto se rellena solo.", "Take a photo and the expense fills itself in.")}
      />
      <ReceiptScanner
        categories={categories}
        accounts={accounts.map(toAccountOption)}
        rules={rules}
        baseCurrency={settings.baseCurrency}
        aiAvailable={isAiOcrConfigured()}
        aiConsent={settings.aiOcrConsent}
      />
      <ReceiptHistory items={receipts} />
    </div>
  );
}
