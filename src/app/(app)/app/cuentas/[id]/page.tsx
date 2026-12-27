import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { buildLedger, toAccountOption } from "@/features/accounts/calc";
import { AccountScreen } from "@/features/accounts/components/account-screen";
import { toLedgerRows } from "@/features/accounts/ledger-rows";
import { getAccountsOverview } from "@/features/accounts/service";
import { MAX_MEMBERS, loadSharing } from "@/features/accounts/sharing";
import { getOwnBalance } from "@/features/accounts/sharing-balance";
import { getUserCategories } from "@/features/transactions/queries";
import { todayISO } from "@/lib/dates";
import { getI18n } from "@/server/i18n";
import { requireUser } from "@/server/session";
import { getUserSettings } from "@/server/settings";
import { loadTransactions } from "@/server/transactions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("Cuenta", "Account") };
}

export default async function AccountPage({ params }: PageProps<"/app/cuentas/[id]">) {
  const user = await requireUser();
  const { t, lang } = await getI18n();
  const { id } = await params;
  const [{ baseCurrency }, transactions, categories, allSharing] = await Promise.all([
    getUserSettings(user.id),
    loadTransactions(user.id),
    getUserCategories(user.id),
    loadSharing(user.id),
  ]);
  const [{ accounts, transfers }, balance] = await Promise.all([
    getAccountsOverview(user.id, baseCurrency, transactions),
    getOwnBalance(user.id, id, transactions),
  ]);
  const account = accounts.find((a) => a.id === id);
  if (!account) notFound();

  const names = new Map(accounts.map((a) => [a.id, a.name]));
  const nameOf = (accountId: string | null) => (accountId && names.get(accountId)) || t("una cuenta eliminada", "a deleted account");
  const sharing = allSharing.get(account.id) ?? { members: [], invite: null };
  const authors = new Map(sharing.members.map((m) => [m.id, m.name]));
  const ledger = buildLedger(account, transactions, transfers);
  const rows = toLedgerRows(ledger, {
    categories,
    lang,
    today: todayISO(),
    describeTransfer: ({ transfer: { fromAccountId, toAccountId, note } }) => ({
      title:
        fromAccountId === account.id
          ? t(`Traspaso a ${nameOf(toAccountId)}`, `Transfer to ${nameOf(toAccountId)}`)
          : t(`Traspaso desde ${nameOf(fromAccountId)}`, `Transfer from ${nameOf(fromAccountId)}`),
      subtitle: note,
    }),
    // Solo lo que han apuntado los demás: lo propio va sin nombre.
    authorOf: (tx) => (tx.createdBy ? (authors.get(tx.createdBy) ?? null) : null),
  });

  return (
    <AccountScreen
      account={account}
      accounts={accounts.map(toAccountOption)}
      baseCurrency={baseCurrency}
      rows={rows}
      total={ledger.length}
      sharing={sharing}
      canInvite={sharing.members.length < MAX_MEMBERS}
      balance={balance}
    />
  );
}
