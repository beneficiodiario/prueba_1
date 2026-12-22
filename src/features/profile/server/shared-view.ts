import "server-only";
import { buildLedger, computeBalances } from "@/features/accounts/calc";
import { toLedgerRows } from "@/features/accounts/ledger-rows";
import { listAccounts } from "@/features/accounts/service";
import { getPortfolioSummary, toOperationView } from "@/features/investments/service";
import { createFxConverter, mergeUserCategories } from "@/features/transactions/queries";
import { getWallets } from "@/features/wallets/service";
import { categoryName, findCategory, type Category } from "@/lib/categories";
import { addMonths, monthKey, startOfMonth, todayISO } from "@/lib/dates";
import { tables } from "@/lib/db";
import type { MoneyTransfer, Transaction } from "@/lib/db/schema";
import type { Lang } from "@/lib/i18n";
import { toCents } from "@/lib/money";
import { currentLang, tr } from "@/server/i18n";
import { getUserSettings } from "@/server/settings";
import { loadTransactions } from "@/server/transactions";
import {
  LOOSE_ACCOUNT_ID,
  SHARED_MONTHS,
  roundForSharing,
  sharesSomething,
  toOutline,
  type SharedAccount,
  type SharedInvestments,
  type SharedNumbers,
  type SharedOutline,
  type SharedToken,
  type ShareSettings,
} from "../share";
import { TtlLru } from "./public-cache";
import { getPublicShare, type PublicShare } from "./service";

/**
 * Lo que una persona enseña en su perfil público. Solo lee: aquí no hay ninguna función que escriba
 * en los datos de nadie.
 *
 *  - `getSharedOutline` es para cualquiera y solo devuelve nombres.
 *  - `getSharedNumbers` exige el id de quien mira: sin sesión no hay forma de pedirlos, así que los
 *    números nunca viajan al navegador de quien no tiene cuenta (no es que se tapen allí).
 *  - Nunca salen notas, tickets, quién apuntó cada movimiento, la otra cuenta de un traspaso, ni las
 *    direcciones y los nombres de las wallets.
 *
 * Coste: hasta 11 órdenes de Redis y una lectura de precios por perfil, idioma e instancia cada 5 min.
 * Un perfil con muchas visitas no cuesta más que uno con pocas.
 */

export const SHARED_VIEW_TTL_MS = 5 * 60_000;
const MAX_OPERATIONS = 100;

const cache = new TtlLru<SharedNumbers>(40, SHARED_VIEW_TTL_MS);
/** Lo que se está calculando: muchas visitas a la vez hacen un solo cálculo. */
const pending = new Map<string, Promise<SharedNumbers>>();

async function loadNumbers({ ownerId, share }: PublicShare): Promise<SharedNumbers | null> {
  if (!sharesSomething(share)) return null;
  const lang = currentLang();
  // Los ajustes van en la clave: al dejar de compartir algo, lo calculado antes no se vuelve a usar.
  const key = `${ownerId}:${lang}:${JSON.stringify(share)}`;
  const cached = cache.get(key);
  if (cached) return cached;
  let running = pending.get(key);
  if (!running) {
    running = compute(ownerId, share, lang)
      .then((numbers) => {
        cache.set(key, numbers);
        return numbers;
      })
      .finally(() => pending.delete(key));
    pending.set(key, running);
  }
  return running;
}

/** Números de un perfil público para alguien con sesión. null si no es público o no comparte nada. */
export async function getSharedNumbers(viewerId: string, handle: string): Promise<SharedNumbers | null> {
  if (!viewerId) return null;
  const sharing = await getPublicShare(handle);
  return sharing && loadNumbers(sharing);
}

/** Solo los nombres de lo que comparte, para quien no tiene cuenta. */
export async function getSharedOutline(handle: string): Promise<SharedOutline | null> {
  const sharing = await getPublicShare(handle);
  const numbers = sharing && (await loadNumbers(sharing));
  return numbers && toOutline(numbers);
}

/** ¿Es el perfil de quien lo mira? */
export async function isOwnProfile(viewerId: string, handle: string): Promise<boolean> {
  return (await getPublicShare(handle))?.ownerId === viewerId;
}

/** Solo tests. */
export function clearSharedViews(): void {
  cache.clear();
}

// ───────────────────────── Cálculo ─────────────────────────

async function compute(ownerId: string, share: ShareSettings, lang: Lang): Promise<SharedNumbers> {
  const { baseCurrency } = await getUserSettings(ownerId);
  const [accounts, investments, wallets] = await Promise.all([
    share.accounts.length > 0 ? loadAccounts(ownerId, share, baseCurrency, lang) : [],
    share.investments ? loadInvestments(ownerId, share, baseCurrency) : null,
    share.wallets ? loadWallets(ownerId, baseCurrency) : null,
  ]);
  const fx = createFxConverter(baseCurrency);
  const balances = await Promise.all(accounts.map((a) => fx.convert(a.balanceCents ?? 0, a.currency)));
  return {
    currency: baseCurrency,
    totalCents: balances.reduce((sum, cents) => sum + cents, 0) + (investments?.valueCents ?? 0) + (wallets?.totalCents ?? 0),
    accounts,
    investments,
    wallets,
    asOf: Date.now(),
  };
}

async function loadAccounts(ownerId: string, share: ShareSettings, baseCurrency: string, lang: Lang): Promise<SharedAccount[]> {
  const [all, allTransactions, allTransfers, custom] = await Promise.all([
    listAccounts(ownerId),
    loadTransactions(ownerId),
    tables.transfers.all(ownerId),
    tables.categories.all(ownerId),
  ]);
  const today = todayISO();
  const shared = new Set(share.accounts);
  // Lo previsto es cosa de quien lo apunta: se enseña lo que ya ha pasado.
  const context: AccountContext = {
    transactions: allTransactions.filter((tx) => tx.date <= today),
    transfers: allTransfers.filter((t) => t.date <= today),
    categories: mergeUserCategories(custom),
    concepts: share.concepts,
    today,
    lang,
  };
  const views = all
      .filter((a) => shared.has(a.id))
      .map(({ id, name, kind, color, currency, openingCents }) => {
        const balance = computeBalances([{ id, openingCents }], context.transactions, context.transfers, today).get(id);
        return accountView({ id, name, kind, color, currency }, openingCents, balance?.balanceCents ?? openingCents, context);
      });
  if (!shared.has(LOOSE_ACCOUNT_ID)) return views;
  // Sin cuenta no hay una moneda única: se enseñan los de la moneda principal.
  const loose = context.transactions
    .filter((tx) => !tx.accountId && tx.currency === baseCurrency)
    .map((tx) => ({ ...tx, accountId: LOOSE_ACCOUNT_ID }));
  if (loose.length === 0) return views;
  const account = {
    id: LOOSE_ACCOUNT_ID,
    name: tr("Otros movimientos", "Other transactions"),
    kind: "other" as const,
    color: "var(--brand-500)",
    currency: baseCurrency,
  };
  return [...views, accountView(account, 0, null, { ...context, transactions: loose, transfers: [] })];
}

interface AccountContext {
  transactions: readonly Transaction[];
  transfers: readonly MoneyTransfer[];
  categories: readonly Category[];
  concepts: boolean;
  today: string;
  lang: Lang;
}

function accountView(
  account: Pick<SharedAccount, "id" | "name" | "kind" | "color" | "currency">,
  openingCents: number,
  balanceCents: number | null,
  { transactions, transfers, categories, concepts, today, lang }: AccountContext,
): SharedAccount {
  const own = transactions.filter((tx) => tx.accountId === account.id);
  const ledger = buildLedger({ id: account.id, openingCents }, own, transfers);
  const rows = toLedgerRows(
    ledger.map((item) =>
      item.type === "transaction"
        ? { ...item, transaction: { ...item.transaction, merchant: concepts ? item.transaction.merchant : null, note: null } }
        : item,
    ),
    {
      categories,
      lang,
      today,
      describeTransfer: ({ deltaCents }) => ({
        title: deltaCents < 0 ? tr("Traspaso a otra cuenta", "Transfer to another account") : tr("Traspaso desde otra cuenta", "Transfer from another account"),
        subtitle: null,
      }),
    },
    // Un índice en vez del id del movimiento: fuera no le sirve a nadie.
  ).map((row, i) => ({ ...row, id: String(i) }));

  const first = addMonths(startOfMonth(today), 1 - SHARED_MONTHS);
  const months = Array.from({ length: SHARED_MONTHS }, (_, i) => ({ month: monthKey(addMonths(first, i)), incomeCents: 0, expenseCents: 0 }));
  const byMonth = new Map(months.map((m) => [m.month, m]));
  const spent = new Map<string, SharedAccount["categories"][number]>();
  // Los importes van en la moneda de la cuenta (`assertAccountForUser` no deja mezclar).
  for (const tx of own) {
    const month = byMonth.get(monthKey(tx.date));
    if (!month) continue;
    if (tx.kind === "income") {
      month.incomeCents += tx.amountCents;
      continue;
    }
    month.expenseCents += tx.amountCents;
    const category = findCategory(tx.categoryId, categories, tx.kind);
    const entry = spent.get(category.id) ?? { name: categoryName(category, lang), icon: category.icon, color: category.color, cents: 0 };
    entry.cents += tx.amountCents;
    spent.set(category.id, entry);
  }
  return {
    ...account,
    balanceCents,
    months,
    categories: [...spent.values()].sort((a, b) => b.cents - a.cents),
    rows,
    total: ledger.length,
  };
}

async function loadInvestments(ownerId: string, share: ShareSettings, baseCurrency: string): Promise<SharedInvestments> {
  const [summary, ops] = await Promise.all([
    getPortfolioSummary(ownerId, baseCurrency),
    share.operations ? tables.investmentOps.all(ownerId) : null,
  ]);
  const assets = new Map(summary.positions.map((p) => [p.assetId, p]));
  return {
    valueCents: summary.valueCents,
    investedCents: summary.investedCents,
    pnlCents: summary.pnlCents,
    pnlRatio: summary.pnlRatio,
    positions: summary.positions
      .filter((p) => p.units > 0)
      .map(({ name, symbol, kind, logoUrl, units, price, quoteCurrency, valueCents, pnlCents, pnlRatio, weight }) => ({
        name,
        symbol,
        kind,
        logoUrl,
        units,
        price,
        quoteCurrency,
        valueCents,
        pnlCents,
        pnlRatio,
        weight,
      })),
    operations:
      ops &&
      ops
        .filter((op) => assets.has(op.assetId))
        .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt)
        .slice(0, MAX_OPERATIONS)
        .map((op) => {
          const { side, date, units, unitPrice, amountCents, currency } = toOperationView(op);
          const asset = assets.get(op.assetId);
          return { side, date, units, unitPrice, amountCents, currency, asset: asset?.name ?? "", symbol: asset?.symbol ?? "" };
        }),
  };
}

async function loadWallets(ownerId: string, baseCurrency: string): Promise<{ totalCents: number; tokens: SharedToken[] }> {
  const { wallets } = await getWallets(ownerId, baseCurrency);
  const tokens = new Map<string, SharedToken & { value: number }>();
  for (const wallet of wallets) {
    for (const { symbol, name, logoUrl, amount, unitPrice } of wallet.balances) {
      if (amount <= 0 || unitPrice === null) continue;
      const key = `${symbol.toUpperCase()}|${name}`;
      const entry = tokens.get(key) ?? { name, symbol, logoUrl, amount: 0, valueCents: 0, chains: [], value: 0 };
      entry.amount += amount;
      entry.value += amount * unitPrice;
      if (!entry.chains.includes(wallet.chainName)) entry.chains.push(wallet.chainName);
      tokens.set(key, entry);
    }
  }
  const views = [...tokens.values()]
    // Las dos cosas redondeadas: del valor exacto y el precio saldría la cantidad exacta.
    .map(({ value, ...token }): SharedToken => ({
      ...token,
      amount: roundForSharing(token.amount),
      valueCents: toCents(roundForSharing(value), baseCurrency),
    }))
    .filter((token) => token.valueCents > 0)
    .sort((a, b) => b.valueCents - a.valueCents);
  return { totalCents: views.reduce((sum, token) => sum + token.valueCents, 0), tokens: views };
}
