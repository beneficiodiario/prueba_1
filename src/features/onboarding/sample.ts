import type { DonutSegment } from "@/components/charts";
import type { AccountWithBalance } from "@/features/accounts/service";
import type { AgendaEvent } from "@/features/agenda/types";
import type { WealthFigures } from "@/features/dashboard/wealth-breakdown";
import { buildGoalViews, type GoalView } from "@/features/goals/calc";
import { netCentsOf } from "@/features/investments/dividends/calc";
import type { PositionView } from "@/features/investments/types";
import { summarize } from "@/features/recurring/calc";
import { balance } from "@/features/splits/calc";
import { toTransactionDTO, type TransactionDTO } from "@/features/transactions/types";
import { categoryName, findCategory } from "@/lib/categories";
import { addDays, endOfMonth, parseISODate, startOfMonth, type ISODate } from "@/lib/dates";
import type { SplitExpense } from "@/lib/db/schema";
import { i18nFor, type Lang } from "@/lib/i18n";
import { SAMPLE_MONTHS, buildSampleBook, type SampleBook } from "./sample-book";
import { samplePortfolio, sampleWallets } from "./sample-portfolio";
import { accountTotals, agendaEvents, cashflow, categoryTotals, monthlyTotals, propertyViews, sum, wealthTotals } from "./sample-totals";

/** Lo que enseña el inicio con datos inventados: el de la vista de ejemplo (`/app/ejemplo`) y el de la demo. */

export { SAMPLE_CURRENCY } from "./sample-book";

export interface SampleWalletSummary {
  id: string;
  chain: string;
  label: string;
  symbol: string;
  amount: number;
  valueCents: number;
}

export interface SampleProperty {
  id: string;
  name: string;
  /** Del inmueble entero. */
  valueCents: number;
  pendingCents: number;
  ownershipPercent: number;
  /** Su parte del valor menos su parte de la deuda. */
  equityCents: number;
}

export interface SampleData {
  /** Los del mes en curso, del más reciente al más antiguo. */
  transactions: TransactionDTO[];
  incomeCents: number;
  expenseCents: number;
  categories: (DonutSegment & { icon: string })[];
  months: { label: string; incomeCents: number; expenseCents: number }[];
  accounts: AccountWithBalance[];
  /** De las cuentas compartidas, solo su parte. */
  accountsCents: number;
  sharedWith: Record<string, string>;
  positions: PositionView[];
  investmentsCents: number;
  pnlCents: number;
  pnlRatio: number;
  /** Dividendos e intereses cobrados, netos. */
  dividendsCents: number;
  wallets: SampleWalletSummary[];
  walletsCents: number;
  goals: GoalView[];
  properties: SampleProperty[];
  wealth: WealthFigures;
  /** Todo lo que tiene menos todo lo que debe. */
  netWorthCents: number;
  /** Lo que se paga cada mes en recurrentes, y lo próximo que toca. */
  recurringCents: number;
  upcoming: AgendaEvent[];
  /** Gastos divididos por cobrar. */
  splits: (Pick<SplitExpense, "id" | "title" | "date"> & { owedCents: number })[];
  owedCents: number;
}

/** Días que se miran por delante para lo próximo. */
const AHEAD_DAYS = 30;
const MAX_UPCOMING = 5;

export const buildSample = (today: ISODate, lang: Lang): SampleData => summarizeSample(buildSampleBook(today, lang), today, lang);

export function summarizeSample(book: SampleBook, today: ISODate, lang: Lang): SampleData {
  const { locale } = i18nFor(lang);
  const month = { from: startOfMonth(today), to: endOfMonth(today) };
  const { incomeCents, expenseCents } = cashflow(book.transactions, month);
  const { accounts, totalCents: accountsCents } = accountTotals(book, today);
  const portfolio = samplePortfolio(book, today, lang);
  const wallets = sampleWallets(book, 0);
  const wealth = wealthTotals(book, accounts, today);
  const open = book.splits.map((split) => ({ ...split, ...balance(split) })).filter((split) => !split.settled);

  return {
    transactions: book.transactions.filter((tx) => tx.date >= month.from && tx.date <= month.to).map(toTransactionDTO),
    incomeCents,
    expenseCents,
    categories: categoryTotals(book.transactions, month, "expense").map(({ categoryId, totalCents }) => {
      const category = findCategory(categoryId);
      return { id: category.id, label: categoryName(category, lang), value: totalCents, color: category.color, icon: category.icon };
    }),
    months: monthlyTotals(book.transactions, SAMPLE_MONTHS, today).map(({ month: key, ...totals }) => ({
      ...totals,
      label: new Intl.DateTimeFormat(locale, { month: "short" }).format(parseISODate(`${key}-01`)).replace(".", ""),
    })),
    accounts,
    accountsCents,
    sharedWith: Object.fromEntries(book.members.map((m) => [m.accountId, m.name])),
    positions: portfolio.positions,
    investmentsCents: portfolio.totals.valueCents,
    pnlCents: portfolio.totals.pnlCents,
    pnlRatio: portfolio.totals.pnlRatio ?? 0,
    dividendsCents: sum(book.payments, netCentsOf),
    wallets: book.wallets.map(({ id, chain, label, symbol, amount }, i) => ({ id, chain, label, symbol, amount, valueCents: wallets.wallets[i].valueCents ?? 0 })),
    walletsCents: wallets.totalCents,
    goals: buildGoalViews(book.goals.filter((goal) => !goal.archived), book, today),
    properties: propertyViews(book, today).map(({ property, valueCents, debt, equityCents }) => ({
      id: property.id,
      name: property.name,
      valueCents,
      pendingCents: debt?.pendingCents ?? 0,
      ownershipPercent: property.ownershipPercent,
      equityCents,
    })),
    wealth,
    netWorthCents: accountsCents + portfolio.totals.valueCents + wallets.totalCents + wealth.netCents,
    recurringCents: summarize(book.recurring, today).monthlyCents,
    upcoming: agendaEvents(book, { today, from: today, to: addDays(today, AHEAD_DAYS) }, lang)
      .filter((event) => event.status === "pending" || event.status === "planned")
      .slice(0, MAX_UPCOMING),
    splits: open.map(({ id, title, date, owedCents }) => ({ id, title, date, owedCents })),
    owedCents: sum(open, (split) => split.owedCents),
  };
}
