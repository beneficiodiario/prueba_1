import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SharedAccountScreen } from "@/features/accounts/components/shared-account-screen";
import { toLedgerRows } from "@/features/accounts/ledger-rows";
import { FULL_SHARE, OWNER, takenBps } from "@/features/accounts/shares";
import { getSharedAccount } from "@/features/accounts/sharing";
import { todayISO } from "@/lib/dates";
import { getI18n } from "@/server/i18n";
import { requireUser } from "@/server/session";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("Cuenta compartida", "Shared account") };
}

export default async function SharedAccountPage({ params }: PageProps<"/app/cuentas/compartida/[id]">) {
  const user = await requireUser();
  const { t, lang } = await getI18n();
  const { id } = await params;
  const detail = await getSharedAccount(user.id, id);
  if (!detail) notFound();

  const { account, ledger, categories, members, balance } = detail;
  const owner = account.ownerName || t("Titular", "Owner");
  const names = new Map(members.map((m) => [m.id, m.id === account.id ? t("Tú", "You") : m.name]));
  const rows = toLedgerRows(ledger, {
    categories,
    lang,
    today: todayISO(),
    describeTransfer: ({ deltaCents }) => ({
      title: deltaCents < 0 ? t("Traspaso a otra cuenta", "Transfer to another account") : t("Traspaso desde otra cuenta", "Transfer from another account"),
      subtitle: null,
    }),
    authorOf: (tx) => (tx.createdBy ? (names.get(tx.createdBy) ?? null) : owner),
  });
  const shown = new Set(rows.map((row) => row.id));
  const others = [owner, ...members.filter((m) => m.id !== account.id).map((m) => m.name)].join(", ");

  return (
    <SharedAccountScreen
      account={account}
      sharedWith={t(`Compartida con ${others}`, `Shared with ${others}`)}
      rows={rows}
      total={ledger.length}
      transactions={ledger.flatMap((item) => (item.type === "transaction" && shown.has(item.id) ? [item.transaction] : []))}
      categories={categories}
      balance={balance}
      people={[
        { id: OWNER, name: owner, bps: FULL_SHARE - takenBps(members) },
        ...members.map((m) => ({ id: m.id, name: names.get(m.id) ?? m.name, bps: m.shareBps ?? 0 })),
      ]}
    />
  );
}
