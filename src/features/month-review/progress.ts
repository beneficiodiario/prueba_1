import { getAccountsHistory, type AccountsOverview } from "@/features/accounts/service";
import { buildGoalViews, type GoalView } from "@/features/goals/calc";
import { ownShare, recurringBalance } from "@/features/property/calc";
import { isFinished } from "@/features/recurring/calc";
import type { DateRange, FxConverter } from "@/features/transactions/queries";
import type { MoneyAccount, MoneyTransfer, Property, RecurringExpense, SavingsGoal, Transaction } from "@/lib/db/schema";
import { addDays, dateInTimeZone, type ISODate } from "@/lib/dates";

/**
 * Cuánto han avanzado en el mes los objetivos y el patrimonio, solo con lo que está guardado con su fecha:
 * saldos de cuentas, aportaciones y cuotas de deudas. Del valor de inmuebles, inversiones y carteras no hay
 * un dato de cada día, así que no se cuenta.
 */

export interface GoalStep {
  goal: GoalView;
  /** Lo que ha crecido en el mes. */
  deltaCents: number;
}

export interface Balance {
  beforeCents: number;
  afterCents: number;
}

export interface WealthStep {
  /** Lo que es suyo de las cuentas. */
  accounts: Balance | null;
  /** Lo que se debe, en positivo. null si no hay pagos apuntados que lo muevan. */
  debts: Balance | null;
  /** Lo que ha cambiado todo junto. */
  deltaCents: number;
}

/** Objetivos que se enseñan: los que más se han movido. */
const MAX_GOALS = 4;

const dayOf = (timestamp: number): ISODate => dateInTimeZone(new Date(timestamp));

/** Desde cuándo se sabe algo de una cuenta: su alta o, si es anterior, su primer apunte. */
export function knownSince(account: Pick<MoneyAccount, "id" | "createdAt">, transactions: readonly Transaction[], transfers: readonly MoneyTransfer[]): ISODate {
  let first = dayOf(account.createdAt);
  for (const tx of transactions) if (tx.accountId === account.id && tx.date < first) first = tx.date;
  for (const t of transfers) if ((t.fromAccountId === account.id || t.toAccountId === account.id) && t.date < first) first = t.date;
  return first;
}

/** Cierre del mes anterior y del que se repasa (o hoy, si no ha terminado). */
export function reviewDates({ from, to }: DateRange, today: ISODate): { start: ISODate; end: ISODate } {
  return { start: addDays(from, -1), end: to < today ? to : today };
}

export function goalSteps(goals: readonly SavingsGoal[], { accounts, transfers }: Pick<AccountsOverview, "accounts" | "transfers">, transactions: readonly Transaction[], month: DateRange, today: ISODate): GoalStep[] {
  const { start, end } = reviewDates(month, today);
  const known = new Set(accounts.filter((a) => knownSince(a, transactions, transfers) <= start).map((a) => a.id));
  const live = goals.filter((goal) => !goal.archived && dayOf(goal.createdAt) <= end);
  const at = (date: ISODate) =>
    buildGoalViews(
      live.map((goal) => ({ ...goal, contributions: goal.contributions.filter((c) => c.date <= date) })),
      { accounts, transactions, transfers },
      date,
    );
  const before = new Map(at(start).map((view) => [view.id, view.progress?.savedCents]));
  return at(end)
    .flatMap((goal) => {
      const savedBefore = before.get(goal.id);
      if (!goal.progress || savedBefore === undefined) return [];
      // El saldo de una cuenta solo mide el avance si el objetivo y la cuenta ya estaban al empezar el mes.
      if (goal.source.kind === "account" && (dayOf(goal.createdAt) > start || !known.has(goal.source.account.id))) return [];
      return [{ goal, deltaCents: goal.progress.savedCents - savedBefore }];
    })
    .sort((a, b) => Math.abs(b.deltaCents) - Math.abs(a.deltaCents) || a.goal.createdAt - b.goal.createdAt)
    .slice(0, MAX_GOALS);
}

export interface WealthInput {
  overview: AccountsOverview;
  transactions: readonly Transaction[];
  recurring: readonly RecurringExpense[];
  /** Para saber qué parte de una hipoteca es suya. */
  properties: readonly Pick<Property, "debt" | "ownershipPercent">[];
  baseCurrency: string;
}

async function accountsStep({ overview, transactions, baseCurrency }: WealthInput, start: ISODate, end: ISODate): Promise<Balance | null> {
  const { transfers } = overview;
  const since = new Map(overview.accounts.map((a) => [a.id, knownSince(a, transactions, transfers)]));
  // Una cuenta abierta a mitad de mes cuenta desde su saldo inicial: sin ella, el dinero que se le pasa parecería gastado.
  const accounts = overview.accounts.filter((a) => (since.get(a.id) ?? end) <= end);
  const joined = overview.joined.filter((j) => j.firstDate !== null && j.firstDate <= end);
  const hasStart = accounts.some((a) => (since.get(a.id) ?? end) <= start) || joined.some((j) => (j.firstDate ?? end) <= start);
  if (!hasStart) return null;
  const [before, after] = await getAccountsHistory({ accounts, transfers, joined }, transactions, baseCurrency, [start, end]);
  return { beforeCents: before.valueCents, afterCents: after.valueCents };
}

async function debtsStep({ recurring, properties }: WealthInput, start: ISODate, end: ISODate, today: ISODate, fx: FxConverter): Promise<Balance | null> {
  const debts = recurring.filter((row) => row.pendingCents !== null && dayOf(row.createdAt) <= start && (row.pendingCents <= 0 || !isFinished(row, today)));
  const at = async (date: ISODate) => {
    let cents = 0;
    for (const row of debts) {
      const property = properties.find((p) => p.debt?.type === "recurring" && p.debt.recurringId === row.id);
      const own = ownShare(recurringBalance(row, date), property?.debt?.shared ? property.ownershipPercent : 100);
      cents += await fx.convert(own, row.currency);
    }
    return cents;
  };
  const [beforeCents, afterCents] = [await at(start), await at(end)];
  // Sin pagos apuntados en el mes no se sabe si ha bajado: decir que sigue igual sería inventarlo.
  return beforeCents !== afterCents ? { beforeCents, afterCents } : null;
}

export async function wealthStep(input: WealthInput, month: DateRange, today: ISODate, fx: FxConverter): Promise<WealthStep | null> {
  const { start, end } = reviewDates(month, today);
  const [accounts, debts] = [await accountsStep(input, start, end), await debtsStep(input, start, end, today, fx)];
  if (!accounts && !debts) return null;
  const change = (b: Balance | null) => (b ? b.afterCents - b.beforeCents : 0);
  return { accounts, debts, deltaCents: change(accounts) - change(debts) };
}
