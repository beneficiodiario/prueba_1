import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { buildLedger, toAccountOption } from "@/features/accounts/calc";
import { AccountScreen, type LedgerRow } from "@/features/accounts/components/account-screen";
import { getAccountsOverview } from "@/features/accounts/service";
import { getUserCategories } from "@/features/transactions/queries";
import { categoryName, findCategory } from "@/lib/categories";
import { todayISO } from "@/lib/dates";
import { getI18n } from "@/server/i18n";
import { requireUser } from "@/server/session";
import { getUserSettings } from "@/server/settings";
import { loadTransactions } from "@/server/transactions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("Cuenta", "Account") };
}

const MAX_ROWS = 200;

export default async function AccountPage({ params }: PageProps<"/app/cuentas/[id]">) {
  const user = await requireUser();
  const { t, lang } = await getI18n();
  const { id } = await params;
  const [{ baseCurrency }, transactions, categories] = await Promise.all([
    getUserSettings(user.id),
    loadTransactions(user.id),
    getUserCategories(user.id),
  ]);
  const { accounts, transfers } = await getAccountsOverview(user.id, baseCurrency, transactions);
  const account = accounts.find((a) => a.id === id);
  if (!account) notFound();

  const today = todayISO();
  const names = new Map(accounts.map((a) => [a.id, a.name]));
  const nameOf = (accountId: string | null) => (accountId && names.get(accountId)) || t("una cuenta eliminada", "a deleted account");
  const ledger = buildLedger(account, transactions, transfers);
  const rows = ledger.slice(0, MAX_ROWS).map((item): LedgerRow => {
    const common = {
      id: item.id,
      type: item.type,
      date: item.date,
      deltaCents: item.deltaCents,
      balanceCents: item.balanceCents,
      upcoming: item.date > today,
    };
    if (item.type === "transfer") {
      const { fromAccountId, toAccountId, note } = item.transfer;
      const title =
        fromAccountId === account.id
        ? t(`Traspaso a ${nameOf(toAccountId)}`, `Transfer to ${nameOf(toAccountId)}`)
        : t(`Traspaso desde ${nameOf(fromAccountId)}`, `Transfer from ${nameOf(fromAccountId)}`);
      return { ...common, title, subtitle: note, category: null };
    }
    const tx = item.transaction;
    const category = findCategory(tx.categoryId, categories, tx.kind);
    const name = categoryName(category, lang);
    return {
      ...common,
      title: tx.merchant || name,
      subtitle: tx.merchant ? name : tx.note,
      category: { icon: category.icon, color: category.color },
    };
  });

  return (
    <AccountScreen
      account={account}
      accounts={accounts.map(toAccountOption)}
      baseCurrency={baseCurrency}
      rows={rows}
      total={ledger.length}
    />
  );
}
