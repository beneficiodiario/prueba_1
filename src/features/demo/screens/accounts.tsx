import { balanceView } from "@/features/accounts/balance-view";
import { buildLedger, toAccountOption } from "@/features/accounts/calc";
import { AccountScreen, type AccountScreenProps } from "@/features/accounts/components/account-screen";
import { AccountsView, type AccountsViewProps } from "@/features/accounts/components/accounts-view";
import { toLedgerRows } from "@/features/accounts/ledger-rows";
import { permissionOf } from "@/features/accounts/permissions";
import { SAMPLE_CURRENCY } from "@/features/onboarding/sample-book";
import { accountTotals } from "@/features/onboarding/sample-totals";
import { mergeCategories } from "@/lib/categories";
import type { DemoState } from "../state";
import type { ScreenProps, View } from "./types";

export const accountsProps = (state: DemoState, { today }: View): AccountsViewProps => ({
  ...accountTotals(state, today),
  approximate: false,
  baseCurrency: SAMPLE_CURRENCY,
  sharedIds: [...new Set(state.members.map((m) => m.accountId))],
  shared: [],
});

/** Igual que `app/cuentas/[id]/page.tsx`. null si no existe. */
export function accountProps(state: DemoState, { t, lang, today }: View, id: string): AccountScreenProps | null {
  const { accounts } = accountTotals(state, today);
  const account = accounts.find((a) => a.id === id);
  if (!account) return null;
  const members = state.members.filter((m) => m.accountId === id);
  const nameOf = (accountId: string | null) => accounts.find((a) => a.id === accountId)?.name ?? t("una cuenta eliminada", "a deleted account");
  const ledger = buildLedger(account, state.transactions, state.transfers);
  return {
    account,
    accounts: accounts.map(toAccountOption),
    baseCurrency: SAMPLE_CURRENCY,
    rows: toLedgerRows(ledger, {
      categories: mergeCategories(),
      lang,
      today,
      describeTransfer: ({ transfer: { fromAccountId, toAccountId, note } }) => ({
        title:
          fromAccountId === id
            ? t(`Traspaso a ${nameOf(toAccountId)}`, `Transfer to ${nameOf(toAccountId)}`)
            : t(`Traspaso desde ${nameOf(fromAccountId)}`, `Transfer from ${nameOf(fromAccountId)}`),
        subtitle: note,
      }),
      authorOf: (tx) => members.find((m) => m.id === tx.createdBy)?.name ?? null,
    }),
    total: ledger.length,
    sharing: { members: members.map((m) => ({ id: m.id, name: m.name, createdAt: m.createdAt, permission: permissionOf(m), shareBps: m.shareBps ?? null })), invite: null },
    canInvite: true,
    balance: balanceView(state.accountSplits.find((s) => s.id === id) ?? null, state.transactions, members, undefined, today),
  };
}

export default function AccountsScreen({ state, view, id }: ScreenProps) {
  const detail = id === null ? null : accountProps(state, view, id);
  // Con la clave, al pasar de una cuenta a otra no se queda abierta la hoja de la anterior.
  return detail ? <AccountScreen key={id} {...detail} /> : <AccountsView {...accountsProps(state, view)} />;
}
