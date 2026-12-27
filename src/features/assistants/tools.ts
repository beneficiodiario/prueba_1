import "server-only";
import { createHash } from "node:crypto";
import * as z from "zod";
import { defaultAccount } from "@/features/accounts/calc";
import { getAccountsOverview, listAccounts } from "@/features/accounts/service";
import type { AgendaEvent } from "@/features/agenda/types";
import { getWealth } from "@/features/dashboard/wealth";
import type { GoalView } from "@/features/goals/calc";
import { getGoalsOverview } from "@/features/goals/service";
import { investmentsSource } from "@/features/investments/agenda";
import { getPortfolioSummary } from "@/features/investments/service";
import { listProperties } from "@/features/property/service";
import { recurringSource } from "@/features/recurring/agenda";
import { chargeAmount, isFinished, isIncome, nextCharge, remainingPayments } from "@/features/recurring/calc";
import { everyLabel } from "@/features/recurring/labels";
import { frequencyOf } from "@/features/recurring/schedule";
import { listRecurring, recurringTotals } from "@/features/recurring/service";
import { readRecurringState, todayOf } from "@/features/recurring/state";
import { isMonthKey, monthRange } from "@/features/transactions/period";
import {
  computeCashflowSummary,
  computeCategoryBreakdown,
  computeMonthlySeries,
  createFxConverter,
  getUserCategories,
  loadMovementsData,
} from "@/features/transactions/queries";
import { createTransactionForUser } from "@/features/transactions/service";
import { getWalletsSummary } from "@/features/wallets/service";
import { PAYMENT_METHODS, categoryName, findCategory, type Category, type CategoryKind } from "@/lib/categories";
import { tables } from "@/lib/db";
import type { Transaction } from "@/lib/db/schema";
import { addDays, isISODate, monthKey, type ISODate } from "@/lib/dates";
import { foldText } from "@/lib/fold";
import { translator, type Lang } from "@/lib/i18n";
import { kv } from "@/lib/kv";
import { SUPPORTED_CURRENCIES, fromCents, toCents } from "@/lib/money";
import { ApiError } from "@/server/api";
import { currentLang, tr } from "@/server/i18n";
import { filterTransactions, loadTransactions, sortTransactions } from "@/server/transactions";
import type { AssistantScope } from "./scopes";

/**
 * Herramientas que ve un asistente. Solo dan forma a lo que ya calculan los servicios de cada
 * sección: aquí no se suma nada que no se sume en la aplicación.
 *
 * Reglas:
 *  - La persona sale siempre del token (`ToolContext.userId`). Ningún parámetro puede señalar a otra.
 *  - Las descripciones son fijas. Lo que escribe la persona solo sale como dato, en el resultado.
 *  - De otras personas (cuentas compartidas, gastos divididos) no sale ningún nombre ni correo.
 *  - Lo que depende de un plan no se ofrece (la previsión de dividendos, por ejemplo).
 */

export interface ToolContext {
  userId: string;
  /** Moneda principal de la persona. */
  currency: string;
}

const MAX_ROWS = 100;
const MAX_NOTE = 200;
/** Días que se miran hacia delante si no se dice otra cosa. */
const DEFAULT_DAYS_AHEAD = 30;
const MAX_DAYS_AHEAD = 365;
/** Tiempo en el que un movimiento idéntico se toma por un reintento. */
const REPEAT_SECONDS = 120;

// ───────────────────────── Piezas comunes ─────────────────────────

const money = z.object({ amount: z.number(), currency: z.string().describe("ISO 4217 code") });
const toMoney = (cents: number, currency: string) => ({ amount: fromCents(cents, currency), currency });

const day = z.string().describe("YYYY-MM-DD");
const dateInput = z.string().refine(isISODate, "Use a real date in YYYY-MM-DD format");
const kindOutput = z.enum(["expense", "income"]);
const approximate = z.boolean().describe("True if an exchange rate was missing, so converted totals are not exact");

/** Tanto por ciento con un decimal. */
const percent = (ratio: number) => Math.round(ratio * 1000) / 10;

const todayFor = async (userId: string): Promise<ISODate> => todayOf(await readRecurringState(userId));

const shorten = (text: string | null, max: number) => (text !== null && text.length > max ? `${text.slice(0, max - 1)}…` : text);

function nameOf(categoryId: string, categories: readonly Category[], kind: CategoryKind, lang: Lang): string {
  return categoryName(findCategory(categoryId, categories, kind), lang);
}

const ofKind = (categories: readonly Category[], kind?: CategoryKind) => categories.filter((c) => !kind || c.kind === kind);
const namesOf = (categories: readonly Category[]) => categories.map((c) => categoryName(c, currentLang())).join(", ");

/** Busca por nombre, en los dos idiomas y sin mirar tildes ni mayúsculas, o por id. */
function matchCategory(wanted: string, categories: readonly Category[], kind?: CategoryKind): Category {
  const options = ofKind(categories, kind);
  const needle = foldText(wanted.trim());
  const found = options.find((c) => [c.id, categoryName(c, "es"), categoryName(c, "en")].some((name) => foldText(name) === needle));
  if (found) return found;
  const names = namesOf(options);
  throw new ApiError(400, tr(`No hay ninguna categoría con ese nombre. Las que hay: ${names}.`, `There's no category with that name. Available ones: ${names}.`));
}

function matchByName<T extends { id: string; name: string }>(wanted: string, options: readonly T[]): T {
  const needle = foldText(wanted.trim());
  const found = options.filter((o) => foldText(o.name) === needle);
  if (found.length === 1) return found[0];
  if (found.length > 1) throw new ApiError(400, tr("Hay varias cuentas con ese nombre.", "There are several accounts with that name."));
  const names = options.map((o) => o.name).join(", ");
  throw new ApiError(
    400,
    names
      ? tr(`No hay ninguna cuenta con ese nombre. Las que hay: ${names}.`, `There's no account with that name. Available ones: ${names}.`)
      : tr("No hay ninguna cuenta creada.", "There are no accounts."),
  );
}

const upcomingOutput = z.array(
  z.object({
    date: day,
    title: z.string(),
    kind: z.enum(["expense", "income", "info"]),
    amount: money.nullable(),
    status: z.enum(["planned", "pending"]).describe("pending: the date has passed and it is waiting for the person to confirm it"),
  }),
);

function toUpcoming(events: readonly AgendaEvent[]) {
  return events
    .flatMap(({ date, title, kind, amountCents, currency, status }) =>
      status === "planned" || status === "pending" ? [{ date, title, kind, amount: amountCents === null ? null : toMoney(amountCents, currency), status }] : [],
    )
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, MAX_ROWS);
}

const daysAhead = z.number().int().min(1).max(MAX_DAYS_AHEAD).default(DEFAULT_DAYS_AHEAD).describe("How many days ahead to look for upcoming dates");

// ───────────────────────── Definición de una herramienta ─────────────────────────

interface ToolInfo {
  name: string;
  /** Permiso que hace falta para usarla. */
  scope: AssistantScope;
  title: Record<Lang, string>;
  description: string;
}

export interface AssistantTool extends ToolInfo {
  input: z.ZodObject;
  output: z.ZodObject;
  run: (context: ToolContext, input: unknown) => Promise<Record<string, unknown>>;
}

interface ToolSpec<Input extends z.ZodObject, Output extends z.ZodObject> extends ToolInfo {
  input: Input;
  output: Output;
  run: (context: ToolContext, input: z.output<Input>) => Promise<z.output<Output>>;
}

const defineTool = <Input extends z.ZodObject, Output extends z.ZodObject>(spec: ToolSpec<Input, Output>): AssistantTool => ({
  ...spec,
  run: (context, input) => spec.run(context, spec.input.parse(input)),
});

/**
 * Inversiones y wallets. Si no se pueden leer, sus resúmenes no fallan: vienen a cero. En pantalla se
 * nota; un asistente daría por bueno un patrimonio al que le faltan, así que aquí sí es un error.
 */
async function loadHoldings(userId: string, currency: string) {
  const [portfolio, wallets] = await Promise.all([getPortfolioSummary(userId, currency), getWalletsSummary(userId, currency)]);
  if ((portfolio.stale && portfolio.positions.length === 0) || (wallets.stale && wallets.wallets.length === 0)) {
    throw new Error("No se han podido leer las inversiones o las wallets");
  }
  return { portfolio, wallets };
}

// ───────────────────────── Patrimonio y saldos ─────────────────────────

const getOverview = defineTool({
  name: "get_overview",
  scope: "summary:read",
  title: { es: "Patrimonio y saldos", en: "Net worth and balances" },
  description:
    "Current net worth of the person, what it is made of, and the balance of each of their accounts. Totals are in their main currency; each account balance is in its own currency.",
  input: z.object({}),
  output: z.object({
    date: day,
    netWorth: money,
    approximate,
    parts: z.object({
      accounts: money.describe("Accounts and cards, only the share that belongs to the person"),
      investments: money,
      cryptoWallets: money,
      property: money,
      mortgages: money.describe("Owed, as a positive amount. Already subtracted from netWorth"),
      loans: money.describe("Owed, as a positive amount. Already subtracted from netWorth"),
    }),
    accounts: z.array(
      z.object({
        name: z.string(),
        type: z.enum(["bank", "savings", "cash", "card", "other"]),
        balance: money.describe("Whole balance of the account. Negative if money is owed"),
        ownShare: money.describe("The part of the balance that belongs to the person. Differs from balance in accounts shared with percentages"),
        main: z.boolean().describe("True for the account used by default"),
      }),
    ),
    stalePrices: z.boolean().describe("True if some market price or wallet balance may be out of date"),
  }),
  run: async ({ userId, currency }) => {
    const today = await todayFor(userId);
    const [overview, { portfolio, wallets }, properties, recurring] = await Promise.all([
      getAccountsOverview(userId, currency),
      loadHoldings(userId, currency),
      listProperties(userId),
      listRecurring(userId),
    ]);
    const wealth = await getWealth({ properties, recurring, accounts: overview.accounts, currency, today });
    return {
      date: today,
      netWorth: toMoney(portfolio.valueCents + wallets.totalCents + overview.totalCents + wealth.netCents, currency),
      approximate: overview.approximate || wealth.approximate,
      parts: {
        accounts: toMoney(overview.totalCents, currency),
        investments: toMoney(portfolio.valueCents, currency),
        cryptoWallets: toMoney(wallets.totalCents, currency),
        property: toMoney(wealth.propertiesCents, currency),
        mortgages: toMoney(wealth.mortgagesCents, currency),
        loans: toMoney(wealth.loansCents, currency),
      },
      accounts: overview.accounts.map((account) => ({
        name: account.name,
        type: account.kind,
        balance: toMoney(account.balanceCents, account.currency),
        ownShare: toMoney(account.partCents, account.currency),
        main: account.isDefault,
      })),
      stalePrices: portfolio.stale || wallets.stale,
    };
  },
});

// ───────────────────────── Movimientos ─────────────────────────

/**
 * Cuando alguien devuelve su parte de un gasto dividido, la aplicación apunta un ingreso con su nombre.
 * Aquí se quita antes de nada, también antes de buscar: un nombre no debe salir ni acertándolo.
 */
async function withoutNames(userId: string, transactions: readonly Transaction[]): Promise<Transaction[]> {
  const splits = await tables.splits.all(userId);
  const payments = new Set(splits.flatMap((split) => split.participants.map((person) => person.paymentTxId)));
  return transactions.map((tx) => (payments.has(tx.id) ? { ...tx, merchant: tr("Otra persona", "Someone else") } : tx));
}

const transactionOutput = z.object({
  date: day,
  time: z.string().nullable().describe("HH:MM"),
  kind: kindOutput,
  amount: money.describe("Always positive: kind says whether it came in or went out"),
  category: z.string(),
  description: z.string().nullable().describe("Merchant or payer"),
  note: z.string().nullable(),
  account: z.string().nullable(),
  addedBySomeoneElse: z.boolean().describe("True if another member of a shared account added it"),
});

const searchTransactions = defineTool({
  name: "list_transactions",
  scope: "transactions:read",
  title: { es: "Movimientos", en: "Transactions" },
  description:
    "Expenses and income of the person, newest first, with optional filters. Returns one page and the totals of everything that matches the filters, so there is no need to read every page to add amounts up. Money moved between the person's own accounts is not a transaction and is not listed.",
  input: z.object({
    from: dateInput.optional().describe("First day, inclusive, YYYY-MM-DD"),
    to: dateInput.optional().describe("Last day, inclusive, YYYY-MM-DD"),
    kind: kindOutput.optional(),
    category: z.string().max(80).optional().describe("Category name, exactly as returned by the tools"),
    search: z.string().max(100).optional().describe("Text to look for in the description and the note"),
    limit: z.number().int().min(1).max(MAX_ROWS).default(50),
    offset: z.number().int().min(0).max(10_000).default(0).describe("How many to skip, to read the next page"),
  }),
  output: z.object({
    transactions: z.array(transactionOutput),
    matching: z.number().int().describe("How many transactions match the filters, in all pages"),
    nextOffset: z.number().int().nullable().describe("Offset of the next page, or null if this is the last one"),
    totals: z.object({ income: money, expenses: money, approximate }).describe("Everything that matches the filters, in the main currency"),
  }),
  run: async ({ userId, currency }, { from, to, kind, category, search, limit, offset }) => {
    const lang = currentLang();
    const [data, accounts] = await Promise.all([loadMovementsData(userId), listAccounts(userId)]);
    const categories = await getUserCategories(userId, data);
    const categoryId = category === undefined ? undefined : matchCategory(category, categories, kind).id;
    const matching = sortTransactions(filterTransactions(await withoutNames(userId, data.transactions), { from, to, kind, categoryId, search }));
    const page = matching.slice(offset, offset + limit);
    const next = offset + page.length;
    const totals = await computeCashflowSummary(matching, { from: "", to: "9999-12-31" }, createFxConverter(currency));
    const accountNames = new Map(accounts.map((account) => [account.id, account.name]));
    return {
      transactions: page.map((tx) => ({
        date: tx.date,
        time: tx.time ?? null,
        kind: tx.kind,
        amount: toMoney(tx.amountCents, tx.currency),
        category: nameOf(tx.categoryId, categories, tx.kind, lang),
        description: tx.merchant,
        note: shorten(tx.note, MAX_NOTE),
        account: (tx.accountId && accountNames.get(tx.accountId)) || null,
        addedBySomeoneElse: Boolean(tx.createdBy),
      })),
      matching: matching.length,
      nextOffset: page.length > 0 && next < matching.length ? next : null,
      totals: { income: toMoney(totals.incomeCents, currency), expenses: toMoney(totals.expenseCents, currency), approximate: totals.approximate },
    };
  },
});

const categoryTotals = z.array(
  z.object({ category: z.string(), total: money, percent: z.number().describe("Percentage of the total, 0 to 100"), transactions: z.number().int() }),
);

const getSpending = defineTool({
  name: "get_spending",
  scope: "transactions:read",
  title: { es: "Gastos por categoría y mes", en: "Spending by category and month" },
  description:
    "Income and expenses of one month split by category, plus the monthly totals of the months before it. Use it for questions about how much was spent, on what, or how it compares with other months. All amounts are in the main currency.",
  input: z.object({
    month: z.string().refine(isMonthKey, "Use YYYY-MM").optional().describe("Month to look at, YYYY-MM. Defaults to the current one"),
    history: z.number().int().min(1).max(24).default(6).describe("How many months to include in the monthly totals, counting the one asked for"),
  }),
  output: z.object({
    month: z.string().describe("YYYY-MM"),
    inProgress: z.boolean().describe("True if the month has not finished yet, so its totals are partial"),
    income: money,
    expenses: money,
    net: money,
    approximate,
    expensesByCategory: categoryTotals,
    incomeByCategory: categoryTotals,
    months: z.array(z.object({ month: z.string(), income: money, expenses: money })).describe("Oldest first"),
  }),
  run: async ({ userId, currency }, { month: asked, history }) => {
    const lang = currentLang();
    const [data, today] = await Promise.all([loadMovementsData(userId), todayFor(userId)]);
    const month = asked ?? monthKey(today);
    const range = monthRange(month);
    const fx = createFxConverter(currency);
    const { transactions } = data;
    const [categories, summary, expenses, income, months] = await Promise.all([
      getUserCategories(userId, data),
      computeCashflowSummary(transactions, range, fx),
      computeCategoryBreakdown(transactions, range, "expense", fx),
      computeCategoryBreakdown(transactions, range, "income", fx),
      computeMonthlySeries(transactions, history, fx, range.to),
    ]);
    const byCategory = (items: typeof expenses, kind: CategoryKind) =>
      items.map(({ categoryId, totalCents, share, count }) => ({
        category: nameOf(categoryId, categories, kind, lang),
        total: toMoney(totalCents, currency),
        percent: percent(share),
        transactions: count,
      }));
    return {
      month,
      inProgress: month >= monthKey(today),
      income: toMoney(summary.incomeCents, currency),
      expenses: toMoney(summary.expenseCents, currency),
      net: toMoney(summary.netCents, currency),
      approximate: fx.approximate,
      expensesByCategory: byCategory(expenses, "expense"),
      incomeByCategory: byCategory(income, "income"),
      months: months.map((m) => ({ month: m.month, income: toMoney(m.incomeCents, currency), expenses: toMoney(m.expenseCents, currency) })),
    };
  },
});

// ───────────────────────── Recurrentes ─────────────────────────

const getRecurring = defineTool({
  name: "list_recurring",
  scope: "recurring:read",
  title: { es: "Recurrentes y próximos cobros", en: "Recurring payments and next charges" },
  description:
    "Recurring payments and income of the person (bills, subscriptions, wages, loans), what they add up to each month, and the charges coming up in the next days.",
  input: z.object({ days: daysAhead }),
  output: z.object({
    monthlyExpenses: money.describe("What active recurring expenses come to per month, in the main currency"),
    monthlyIncome: money,
    approximate,
    recurring: z.array(
      z.object({
        name: z.string(),
        type: z.string(),
        kind: kindOutput,
        amount: money.describe("Amount of each charge"),
        every: z.string().describe("How often it repeats"),
        nextDate: day.nullable().describe("Null if it is paused or there are no more charges"),
        paused: z.boolean(),
        endDate: day.nullable(),
        remainingPayments: z.number().int().nullable(),
        owed: money.nullable().describe("What is left to pay of a mortgage or loan"),
      }),
    ),
    upcoming: upcomingOutput,
  }),
  run: async ({ userId, currency }, { days }) => {
    const t = translator(currentLang());
    const [rows, transactions, today] = await Promise.all([listRecurring(userId), loadTransactions(userId), todayFor(userId)]);
    const [totals, events] = await Promise.all([
      recurringTotals(rows, today, createFxConverter(currency)),
      recurringSource.load({ userId, today, from: today, to: addDays(today, days), transactions }),
    ]);
    return {
      monthlyExpenses: toMoney(totals.monthlyCents, currency),
      monthlyIncome: toMoney(totals.incomeMonthlyCents, currency),
      approximate: totals.approximate,
      recurring: rows
        .filter((row) => !isFinished(row, today))
        .slice(0, MAX_ROWS)
        .map((row) => ({
          name: row.name,
          type: row.kind,
          kind: isIncome(row) ? ("income" as const) : ("expense" as const),
          amount: toMoney(chargeAmount(row), row.currency),
          every: everyLabel(frequencyOf(row), t),
          nextDate: row.pausedOn ? null : nextCharge(row, today),
          paused: Boolean(row.pausedOn),
          endDate: row.endDate,
          remainingPayments: remainingPayments(row, today),
          owed: row.pendingCents === null ? null : toMoney(row.pendingCents, row.currency),
        })),
      upcoming: toUpcoming(events),
    };
  },
});

// ───────────────────────── Objetivos ─────────────────────────

function expectedDate({ progress }: GoalView): string | null {
  return progress?.forecast.kind === "date" ? progress.forecast.date : null;
}

function neededPerMonth({ progress, currency }: GoalView) {
  return progress?.plan.kind === "monthly" ? toMoney(progress.plan.monthlyCents, currency) : null;
}

const listGoals = defineTool({
  name: "list_goals",
  scope: "goals:read",
  title: { es: "Objetivos de ahorro", en: "Savings goals" },
  description: "Savings goals of the person that are still in progress: how much is saved, how much is left and when each one would be reached at the current pace.",
  input: z.object({}),
  output: z.object({
    saved: money.describe("Saved across all goals, in the main currency"),
    target: money,
    approximate,
    goals: z.array(
      z.object({
        name: z.string(),
        target: money,
        saved: money.nullable().describe("Null if the account it was linked to no longer exists"),
        missing: money.nullable(),
        percent: z.number().int().nullable(),
        deadline: day.nullable(),
        neededPerMonth: money.nullable().describe("What to set aside each month to make the deadline"),
        expectedDate: day.nullable().describe("When it would be reached at the current pace. Null if it cannot be worked out"),
      }),
    ),
  }),
  run: async ({ userId, currency }) => {
    const { active, savedCents, targetCents, approximate: missingRate } = await getGoalsOverview(userId, currency);
    return {
      saved: toMoney(savedCents, currency),
      target: toMoney(targetCents, currency),
      approximate: missingRate,
      goals: active.slice(0, MAX_ROWS).map((goal) => ({
        name: goal.name,
        target: toMoney(goal.targetCents, goal.currency),
        saved: goal.progress && toMoney(goal.progress.savedCents, goal.currency),
        missing: goal.progress && toMoney(goal.progress.missingCents, goal.currency),
        percent: goal.progress?.percent ?? null,
        deadline: goal.deadline,
        neededPerMonth: neededPerMonth(goal),
        expectedDate: expectedDate(goal),
      })),
    };
  },
});

// ───────────────────────── Inversiones ─────────────────────────

const getInvestments = defineTool({
  name: "get_investments",
  scope: "investments:read",
  title: { es: "Inversiones", en: "Investments" },
  description:
    "Investment positions of the person with their value and result, the value of their crypto wallets, and maturities or interest payments with a known date in the next days. Figures are what the person has recorded and market values that may be delayed. This is information, not investment advice.",
  input: z.object({ days: daysAhead }),
  output: z.object({
    value: money.describe("Value of all open positions, wallets not included"),
    invested: money,
    profit: money.describe("Negative if there is a loss"),
    profitPercent: z.number().nullable(),
    stalePrices: z.boolean().describe("True if some price or balance may be out of date"),
    positions: z.array(
      z.object({
        name: z.string(),
        symbol: z.string(),
        type: z.string(),
        units: z.number(),
        value: money,
        invested: money,
        profit: money,
        profitPercent: z.number().nullable(),
        weightPercent: z.number().describe("Percentage of the portfolio, 0 to 100"),
      }),
    ),
    omittedPositions: z.number().int().describe("Smaller positions left out of the list. They do count in the totals"),
    cryptoWallets: z.object({
      value: money,
      wallets: z.array(z.object({ name: z.string(), network: z.string(), value: money.nullable() })),
    }),
    upcoming: upcomingOutput,
  }),
  run: async ({ userId, currency }, { days }) => {
    const today = await todayFor(userId);
    const [{ portfolio, wallets }, events] = await Promise.all([
      loadHoldings(userId, currency),
      investmentsSource.load({ userId, today, from: today, to: addDays(today, days), transactions: [] }),
    ]);
    const open = portfolio.positions.filter((p) => p.units !== 0).sort((a, b) => b.valueCents - a.valueCents);
    return {
      value: toMoney(portfolio.valueCents, currency),
      invested: toMoney(portfolio.investedCents, currency),
      profit: toMoney(portfolio.pnlCents, currency),
      profitPercent: portfolio.pnlRatio === null ? null : percent(portfolio.pnlRatio),
      stalePrices: (open.length > 0 && portfolio.stale) || wallets.stale,
      positions: open.slice(0, MAX_ROWS).map((p) => ({
        name: p.name,
        symbol: p.symbol,
        type: p.kind,
        units: p.units,
        value: toMoney(p.valueCents, currency),
        invested: toMoney(p.investedCents, currency),
        profit: toMoney(p.pnlCents, currency),
        profitPercent: p.pnlRatio === null ? null : percent(p.pnlRatio),
        weightPercent: percent(p.weight),
      })),
      omittedPositions: Math.max(0, open.length - MAX_ROWS),
      cryptoWallets: {
        value: toMoney(wallets.totalCents, currency),
        wallets: wallets.wallets.slice(0, MAX_ROWS).map((w) => ({ name: w.label, network: w.chain, value: w.valueCents === null ? null : toMoney(w.valueCents, currency) })),
      },
      upcoming: toUpcoming(events),
    };
  },
});

// ───────────────────────── Apuntar ─────────────────────────

const currencyCodes = new Set<string>(SUPPORTED_CURRENCIES.map((c) => c.code));
const paymentMethods = PAYMENT_METHODS.map((m) => m.id);

/** El movimiento que se quiere apuntar ya se ha apuntado hace nada: casi siempre es un reintento. */
async function claimOnce(userId: string, input: unknown): Promise<{ release: () => Promise<void> }> {
  const key = `mcp:added:${userId}:${createHash("sha256").update(JSON.stringify(input)).digest("base64url")}`;
  if (!(await kv.set(key, 1, { ex: REPEAT_SECONDS, nx: true }))) {
    throw new ApiError(
      409,
      tr(
        "Ese mismo movimiento se acaba de apuntar. Si es otro distinto, cámbiale la nota o la hora.",
        "That same transaction has just been added. If it's a different one, change its note or time.",
      ),
    );
  }
  return { release: () => kv.del(key).then(() => undefined) };
}

const addTransaction = defineTool({
  name: "add_transaction",
  scope: "transactions:write",
  title: { es: "Apuntar un gasto o un ingreso", en: "Add an expense or income" },
  description:
    "Adds one expense or income to the person's records. Only use it when the person has asked for that transaction to be recorded, with the amount they gave. It does not move real money, and it cannot be edited or deleted with these tools: the person does that in the app.",
  input: z.object({
    kind: kindOutput,
    amount: z.number().positive().max(1_000_000_000).describe("Positive amount in units of the currency, for example 12.5"),
    currency: z
      .string()
      .toUpperCase()
      .refine((code) => currencyCodes.has(code), "Unsupported currency")
      .optional()
      .describe("ISO 4217 code. Defaults to the currency of the account, or the main currency"),
    date: dateInput.optional().describe("YYYY-MM-DD. Defaults to today"),
    time: z
      .string()
      .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:MM")
      .optional()
      .describe("HH:MM, only if known"),
    category: z.string().max(80).optional().describe("Category name. If it does not match, the error lists the available ones"),
    description: z.string().max(120).optional().describe("Merchant or payer"),
    note: z.string().max(500).optional(),
    account: z.string().max(80).optional().describe("Name of the account it goes in or out of. Leave it out unless the person said which one: their main account is used if it is in the same currency"),
    paymentMethod: z.enum(paymentMethods as [string, ...string[]]).optional(),
  }),
  output: z.object({ added: transactionOutput }),
  run: async ({ userId, currency: mainCurrency }, input) => {
    const lang = currentLang();
    const [categories, accounts, today] = await Promise.all([getUserCategories(userId), listAccounts(userId), todayFor(userId)]);
    // Sin decir cuál va a la principal, como al apuntarlo a mano. En otra moneda no puede: se queda sin cuenta.
    const main = defaultAccount(accounts);
    const named = input.account === undefined ? null : matchByName(input.account, accounts);
    const currency = input.currency ?? (named ?? main)?.currency ?? mainCurrency;
    const account = named ?? (main?.currency === currency ? main : null);
    const transaction = {
      kind: input.kind,
      amountCents: toCents(input.amount, currency),
      currency,
      date: input.date ?? today,
      time: input.time,
      categoryId: input.category === undefined ? undefined : matchCategory(input.category, categories, input.kind).id,
      merchant: input.description,
      note: input.note,
      accountId: account?.id,
      paymentMethod: input.paymentMethod,
    };
    const claim = await claimOnce(userId, transaction);
    try {
      const added = await createTransactionForUser(userId, transaction);
      return {
        added: {
          date: added.date,
          time: added.time ?? null,
          kind: added.kind,
          amount: toMoney(added.amountCents, added.currency),
          category: nameOf(added.categoryId, categories, added.kind, lang),
          description: added.merchant,
          note: shorten(added.note, MAX_NOTE),
          account: account?.name ?? null,
          addedBySomeoneElse: false,
        },
      };
    } catch (error) {
      await claim.release();
      if (input.category !== undefined || !(error instanceof ApiError && error.fieldErrors?.categoryId)) throw error;
      // Ni la ha dicho ni la pone ninguna regla: se dice cuáles hay para que pueda repetirlo.
      const names = namesOf(ofKind(categories, input.kind));
      throw new ApiError(400, tr(`Falta la categoría. Las que hay: ${names}.`, `The category is missing. Available ones: ${names}.`));
    }
  },
});

export const ASSISTANT_TOOLS: readonly AssistantTool[] = [getOverview, searchTransactions, getSpending, getRecurring, listGoals, getInvestments, addTransaction];
