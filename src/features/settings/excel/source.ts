import "server-only";
import { listAccounts } from "@/features/accounts/service";
import { listSharedAccounts } from "@/features/accounts/sharing";
import { averagePrice, replayPosition, type CalcOp } from "@/features/investments/calc";
import { isShort, openingSide } from "@/features/investments/products";
import { loadLedger, type Ledger } from "@/features/investments/service";
import { buildPropertyViews } from "@/features/property/service";
import { listRules } from "@/features/rules/server/rules";
import { listTags } from "@/features/rules/server/tags";
import { tables } from "@/lib/db";
import type { Asset, InvestmentOp } from "@/lib/db/schema";
import type { ISODate } from "@/lib/dates";
import { getUserSettings } from "@/server/settings";
import { loadTransactions, sortTransactions } from "@/server/transactions";
import type { BookData, Holding, OperationRow } from "./sheet";

/** Lee lo que va al Excel, siempre con el id de la sesión y con los mismos cálculos que las pantallas. */

const newest = (a: { date: ISODate; createdAt: number }, b: { date: ISODate; createdAt: number }) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt;
const oldest = (a: { createdAt: number }, b: { createdAt: number }) => a.createdAt - b.createdAt;

const EMPTY: Omit<BookData, "baseCurrency"> = {
  transactions: [],
  categories: [],
  budgets: [],
  tags: [],
  rules: [],
  accounts: [],
  transfers: [],
  members: [],
  accountSplits: [],
  sharedAccounts: [],
  recurring: [],
  goals: [],
  properties: [],
  holdings: [],
  operations: [],
  dividends: [],
  priceAlerts: [],
  wallets: [],
  walletBalances: [],
  splits: [],
  cards: [],
};

/** Movimientos y los nombres que hacen falta para leerlos. */
export async function loadMovementsData(userId: string): Promise<BookData> {
  const [{ baseCurrency }, transactions, categories, accounts, members, tags] = await Promise.all([
    getUserSettings(userId),
    loadTransactions(userId),
    tables.categories.all(userId),
    listAccounts(userId),
    tables.accountMembers.all(userId),
    listTags(userId),
  ]);
  return { ...EMPTY, baseCurrency, transactions: sortTransactions(transactions), categories: categories.sort(oldest), accounts, members, tags };
}

export async function loadBookData(userId: string, today: ISODate): Promise<BookData> {
  const [
    movements,
    budgets,
    rules,
    transfers,
    accountSplits,
    sharedAccounts,
    recurring,
    goals,
    properties,
    assets,
    ops,
    dividends,
    priceAlerts,
    wallets,
    walletBalances,
    splits,
    cards,
  ] = await Promise.all([
    loadMovementsData(userId),
    tables.budgets.all(userId),
    listRules(userId),
    tables.transfers.all(userId),
    tables.accountSplits.all(userId),
    listSharedAccounts(userId),
    tables.recurring.all(userId),
    tables.goals.all(userId),
    tables.properties.all(userId),
    tables.assets.all(userId),
    tables.investmentOps.all(userId),
    tables.dividends.all(userId),
    tables.priceAlerts.all(userId),
    tables.wallets.all(userId),
    tables.walletBalances.all(userId),
    tables.splits.all(userId),
    tables.cards.all(userId),
  ]);
  const [views, investments] = await Promise.all([
    buildPropertyViews(properties.sort(oldest), recurring, today),
    readInvestments(userId, movements.baseCurrency, assets.sort(oldest), ops.sort(newest)),
  ]);
  return {
    ...movements,
    ...investments,
    budgets: budgets.sort(oldest),
    rules,
    transfers: transfers.sort(newest),
    accountSplits,
    sharedAccounts,
    recurring: recurring.sort(oldest),
    goals: goals.sort(oldest),
    properties: views,
    dividends: dividends.sort(newest),
    priceAlerts: priceAlerts.sort(oldest),
    wallets: wallets.sort(oldest),
    walletBalances: walletBalances.sort((a, b) => a.symbol.localeCompare(b.symbol)),
    splits: splits.sort(newest),
    cards: cards.sort(oldest),
  };
}

/** Unidades, precio medio e invertido, como en la cartera. Si el mercado no responde, sin splits ni cambios de divisa. */
async function readInvestments(userId: string, base: string, assets: Asset[], ops: InvestmentOp[]): Promise<Pick<BookData, "holdings" | "operations">> {
  if (assets.length === 0) return { holdings: [], operations: [] };
  const { ops: byAsset, unconverted } = await loadLedger(userId, base).catch(() => savedLedger(ops, base));
  const today = new Map([...byAsset.values()].flat().map((op) => [op.id, op]));
  return {
    holdings: assets.map((asset) => {
      const own = byAsset.get(asset.id) ?? [];
      return holdingOf(asset, own, own.every((op) => !unconverted.has(op.id)));
    }),
    operations: ops.map((op): OperationRow => ({ ...op, units: today.get(op.id)?.units ?? op.units, unitPrice: today.get(op.id)?.unitPrice ?? op.unitPrice })),
  };
}

function savedLedger(ops: readonly InvestmentOp[], base: string): Pick<Ledger, "ops" | "unconverted"> {
  const unconverted = new Set<string>();
  const byAsset = new Map<string, CalcOp[]>();
  for (const op of [...ops].reverse()) {
    const saved = op.currency === base ? op.amountCents : op.baseCurrency === base ? op.baseAmountCents : null;
    if (saved === null) unconverted.add(op.id);
    byAsset.set(op.assetId, [...(byAsset.get(op.assetId) ?? []), { ...op, baseAmountCents: saved ?? op.amountCents }]);
  }
  return { ops: byAsset, unconverted };
}

/** `converted`: todas sus operaciones están en la moneda base; si no, sus importes sumarían monedas distintas. */
function holdingOf(asset: Asset, ops: CalcOp[], converted: boolean): Holding {
  const short = isShort(asset.details);
  let state;
  try {
    state = replayPosition(ops, short);
  } catch {
    // Datos incoherentes (se validan al guardar): como la cartera, solo con lo que abre la posición.
    state = replayPosition(ops.filter((op) => op.side === openingSide(asset.details)), short);
  }
  return {
    asset,
    units: state.units,
    avgPrice: averagePrice(state),
    investedCents: converted ? state.costBaseCents : null,
    realizedCents: converted ? state.realizedCents : null,
    firstDate: state.firstDate,
  };
}
