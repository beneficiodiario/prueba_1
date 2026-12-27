import { computeBalances } from "@/features/accounts/calc";
import type { AccountWithBalance } from "@/features/accounts/service";
import { OWNER, sharesOf, splitCents } from "@/features/accounts/shares";
import { byDate } from "@/features/agenda/month";
import type { AgendaEvent } from "@/features/agenda/types";
import type { WealthFigures } from "@/features/dashboard/wealth-breakdown";
import { investmentEvents } from "@/features/investments/events";
import { buildPropertyView, isDebt, ownShare, type PropertyView } from "@/features/property/calc";
import { recurringEvents } from "@/features/recurring/events";
import { monthRange, shiftMonth } from "@/features/transactions/period";
import type { CategoryBreakdownItem, DateRange, MonthlyPoint } from "@/features/transactions/queries";
import { monthKey, type ISODate } from "@/lib/dates";
import type { Transaction, TransactionKind } from "@/lib/db/schema";
import type { Lang } from "@/lib/i18n";
import type { SampleBook } from "./sample-book";

/**
 * Las cuentas de las pantallas, a partir de las filas de ejemplo. En la aplicación las hace el servidor
 * (`transactions/queries`, `accounts/service`, `dashboard/wealth`) con cambios de moneda de por medio;
 * aquí todo va en una sola y se hace al pintar. Un test comprueba que dan lo mismo.
 */

export const sum = <T>(list: readonly T[], value: (item: T) => number): number => list.reduce((total, item) => total + value(item), 0);

const inRange = ({ from, to }: DateRange) => (tx: Pick<Transaction, "date">) => tx.date >= from && tx.date <= to;

export function cashflow(transactions: readonly Transaction[], range: DateRange) {
  const rows = transactions.filter(inRange(range));
  const of = (kind: TransactionKind) => sum(rows.filter((tx) => tx.kind === kind), (tx) => tx.amountCents);
  const incomeCents = of("income");
  const expenseCents = of("expense");
  return { incomeCents, expenseCents, netCents: incomeCents - expenseCents, count: rows.length, approximate: false };
}

/** Por categoría, de la que más suma a la que menos. */
export function categoryTotals(transactions: readonly Transaction[], range: DateRange, kind: TransactionKind): CategoryBreakdownItem[] {
  const groups = new Map<string, { totalCents: number; count: number }>();
  for (const tx of transactions.filter(inRange(range))) {
    if (tx.kind !== kind) continue;
    const group = groups.get(tx.categoryId) ?? { totalCents: 0, count: 0 };
    groups.set(tx.categoryId, { totalCents: group.totalCents + tx.amountCents, count: group.count + 1 });
  }
  const grand = sum([...groups.values()], (g) => g.totalCents);
  return [...groups]
    .map(([categoryId, group]) => ({ categoryId, ...group, share: grand > 0 ? group.totalCents / grand : 0 }))
    .sort((a, b) => b.totalCents - a.totalCents || a.categoryId.localeCompare(b.categoryId));
}

/** Los últimos meses, del más antiguo al que corre. */
export function monthlyTotals(transactions: readonly Transaction[], months: number, today: ISODate): MonthlyPoint[] {
  return Array.from({ length: months }, (_, i) => shiftMonth(monthKey(today), i + 1 - months)).map((month) => {
    const { incomeCents, expenseCents } = cashflow(transactions, monthRange(month));
    return { month, incomeCents, expenseCents };
  });
}

/** Cuentas con su saldo de hoy; de la compartida, en el total solo cuenta su parte. */
export function accountTotals({ accounts, members, transactions, transfers }: SampleBook, today: ISODate): { accounts: AccountWithBalance[]; totalCents: number } {
  const balances = computeBalances(accounts, transactions, transfers, today);
  const rows = accounts.map((account): AccountWithBalance => {
    const balance = balances.get(account.id) ?? { balanceCents: account.openingCents, upcomingCents: 0 };
    const shares = sharesOf(members.filter((m) => m.accountId === account.id));
    return { ...account, ...balance, shares, partCents: shares ? (splitCents(balance.balanceCents, shares).get(OWNER) ?? 0) : balance.balanceCents };
  });
  return { accounts: rows, totalCents: sum(rows, (a) => a.partCents) };
}

export const propertyViews = ({ properties, recurring }: SampleBook, today: ISODate): PropertyView[] =>
  properties.map((property) => buildPropertyView(property, { recurring, index: null, today }));

/** Lo que tiene y lo que debe fuera de cuentas, inversiones y carteras. */
export function wealthTotals(book: SampleBook, accounts: readonly AccountWithBalance[], today: ISODate): WealthFigures & { netCents: number } {
  const views = propertyViews(book, today);
  const debts = book.recurring.filter((row) => isDebt(row, today));
  const owed = (mortgages: boolean) =>
    sum(
      debts.filter((row) => (row.kind === "mortgage") === mortgages),
      (row) => {
        const property = book.properties.find((p) => p.debt?.type === "recurring" && p.debt.recurringId === row.id);
        return ownShare(row.pendingCents ?? 0, property?.debt?.shared ? property.ownershipPercent : 100);
      },
    );
  const propertiesCents = sum(views, (v) => v.ownValueCents);
  const mortgagesCents = owed(true);
  const loansCents = owed(false);
  return {
    propertiesCents,
    propertiesCount: views.length,
    mortgagesCents,
    loansCents,
    overdrawnCents: sum(accounts, (a) => Math.max(0, -a.partCents)),
    mortgageWithoutProperty: false,
    netCents: propertiesCents - mortgagesCents - loansCents,
  };
}

/** Lo que tiene fecha entre dos días (y lo que espera confirmación, aunque sea de antes), por orden. */
export function agendaEvents(book: SampleBook, range: { today: ISODate; from: ISODate; to: ISODate }, lang: Lang): AgendaEvent[] {
  return [...recurringEvents(book.recurring, { ...range, transactions: book.transactions }), ...investmentEvents({ assets: book.assets, ops: book.ops, payments: book.payments }, range, lang)].sort(byDate);
}
