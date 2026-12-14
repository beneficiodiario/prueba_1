import type { Metadata } from "next";
import { PageHeader } from "@/components/ui";
import { toAccountOption } from "@/features/accounts/calc";
import { listAccounts } from "@/features/accounts/service";
import { ReceiptHistory } from "@/features/receipts/components/receipt-history";
import { ReceiptScanner } from "@/features/receipts/components/receipt-scanner";
import { isAiOcrConfigured } from "@/features/receipts/server/ai";
import { listRecentReceipts } from "@/features/receipts/server/service";
import type { CategoryOption } from "@/features/receipts/types";
import { getUserCategories } from "@/features/transactions/queries";
import { getUserSettings } from "@/server/settings";
import { requireUser } from "@/server/session";

export const metadata: Metadata = { title: "Escanear ticket" };

export default async function ScanPage() {
  const user = await requireUser();
  const [settings, allCategories, accounts, receipts] = await Promise.all([
    getUserSettings(user.id),
    getUserCategories(user.id),
    listAccounts(user.id),
    listRecentReceipts(user.id, 20),
  ]);
  const categories: CategoryOption[] = allCategories
    .filter((c) => c.kind === "expense")
    .map(({ id, name, icon, color }) => ({ id, name, icon, color }));

  return (
    <div className="mx-auto w-full max-w-xl">
      <PageHeader title="Escanear ticket" subtitle="Haz una foto y el gasto se rellena solo." />
      <ReceiptScanner
        categories={categories}
        accounts={accounts.map(toAccountOption)}
        aiAvailable={isAiOcrConfigured()}
        aiConsent={settings.aiOcrConsent}
      />
      <ReceiptHistory items={receipts} />
    </div>
  );
}
