import type { MoneyAccount, MoneyAccountKind, MoneyTransfer, Transaction } from "@/lib/db/schema";

/** Cálculos puros de las cuentas (sin servidor: se usan en páginas y tests). */

export const ACCOUNT_KINDS: { id: MoneyAccountKind; label: string; placeholder: string }[] = [
  { id: "bank", label: "Banco", placeholder: "Cuenta nómina" },
  { id: "savings", label: "Ahorro", placeholder: "Colchón" },
  { id: "cash", label: "Efectivo", placeholder: "Monedero" },
  { id: "card", label: "Tarjeta", placeholder: "Visa de crédito" },
  { id: "other", label: "Otra", placeholder: "Bote común" },
];

export function accountKind(id: MoneyAccountKind) {
  return ACCOUNT_KINDS.find((k) => k.id === id) ?? ACCOUNT_KINDS[ACCOUNT_KINDS.length - 1];
}

/** Lo que necesita un selector de cuenta. */
export type AccountOption = Pick<MoneyAccount, "id" | "name" | "currency" | "isDefault">;

export function toAccountOption({ id, name, currency, isDefault }: AccountOption): AccountOption {
  return { id, name, currency, isDefault };
}

/** Cuenta que viene elegida al apuntar algo nuevo (la principal), si hay alguna. */
export function defaultAccount(accounts: readonly AccountOption[]): AccountOption | null {
  return accounts.find((a) => a.isDefault) ?? null;
}

export interface AccountBalance {
  /** Saldo a día de hoy. */
  balanceCents: number;
  /** Suma de lo apuntado con fecha futura (aún no está en el saldo). */
  upcomingCents: number;
}

type BalanceTx = Pick<Transaction, "accountId" | "kind" | "amountCents" | "date">;
type BalanceTransfer = Pick<MoneyTransfer, "fromAccountId" | "toAccountId" | "amountCents" | "receivedCents" | "date">;

const signedAmount = (tx: Pick<Transaction, "kind" | "amountCents">): number => (tx.kind === "income" ? tx.amountCents : -tx.amountCents);

/** Saldo de cada cuenta: inicial + ingresos − gastos ± traspasos. */
export function computeBalances(
  accounts: readonly Pick<MoneyAccount, "id" | "openingCents">[],
  transactions: readonly BalanceTx[],
  transfers: readonly BalanceTransfer[],
  today: string,
): Map<string, AccountBalance> {
  const out = new Map<string, AccountBalance>(accounts.map((a) => [a.id, { balanceCents: a.openingCents, upcomingCents: 0 }]));
  const add = (accountId: string | null | undefined, date: string, cents: number) => {
    const entry = accountId ? out.get(accountId) : undefined;
    if (!entry) return;
    if (date > today) entry.upcomingCents += cents;
    else entry.balanceCents += cents;
  };
  for (const tx of transactions) add(tx.accountId, tx.date, signedAmount(tx));
  for (const t of transfers) {
    add(t.fromAccountId, t.date, -t.amountCents);
    add(t.toAccountId, t.date, t.receivedCents);
  }
  return out;
}

export type LedgerItem<Tx, Transfer> = {
  id: string;
  date: string;
  /** Lo que suma o resta a la cuenta. */
  deltaCents: number;
  /** Saldo de la cuenta justo después. */
  balanceCents: number;
} & ({ type: "transaction"; transaction: Tx } | { type: "transfer"; transfer: Transfer });

type Row = { id: string; createdAt: number };

/** Extracto de una cuenta, del apunte más reciente al más antiguo, con el saldo que deja cada uno. */
export function buildLedger<Tx extends BalanceTx & Row, Transfer extends BalanceTransfer & Row>(
  account: Pick<MoneyAccount, "id" | "openingCents">,
  transactions: readonly Tx[],
  transfers: readonly Transfer[],
): LedgerItem<Tx, Transfer>[] {
  const entries = [
    ...transactions
      .filter((tx) => tx.accountId === account.id)
      .map((tx) => ({ row: tx, date: tx.date, deltaCents: signedAmount(tx), detail: { type: "transaction" as const, transaction: tx } })),
    ...transfers
      .filter((t) => t.fromAccountId === account.id || t.toAccountId === account.id)
      .map((t) => ({
        row: t,
        date: t.date,
        deltaCents: t.fromAccountId === account.id ? -t.amountCents : t.receivedCents,
        detail: { type: "transfer" as const, transfer: t },
      })),
  ].sort((a, b) => a.date.localeCompare(b.date) || a.row.createdAt - b.row.createdAt || a.row.id.localeCompare(b.row.id));

  let balanceCents = account.openingCents;
  return entries
    .map(({ row, date, deltaCents, detail }) => {
      balanceCents += deltaCents;
      return { id: row.id, date, deltaCents, balanceCents, ...detail };
    })
    .reverse();
}
