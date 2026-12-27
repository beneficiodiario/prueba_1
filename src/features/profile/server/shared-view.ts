import "server-only";
import { createHash } from "node:crypto";
import { loadMembers, membersOf, partOf } from "@/features/accounts/access";
import { buildLedger, computeBalances } from "@/features/accounts/calc";
import { toLedgerRows } from "@/features/accounts/ledger-rows";
import { listAccounts } from "@/features/accounts/service";
import { OWNER, sharesOf, type Share } from "@/features/accounts/shares";
import { portfolioTotals } from "@/features/investments/calc";
import { countsUnits } from "@/features/investments/products";
import { getPortfolioSummary, listOperationsToday } from "@/features/investments/service";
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
  hasSharedData,
  roundForSharing,
  sharesSomething,
  sharesWallet,
  toOutline,
  type SharedAccount,
  type SharedInvestments,
  type SharedNumbers,
  type SharedOutline,
  type SharedToken,
  type ShareSettings,
} from "../share";
import { blockedBetween } from "./blocks";
import { forgetPublic, TtlLru } from "./public-cache";
import { getPublicShare, type PublicShare } from "./service";
import { readProfile } from "./store";

/**
 * Lo que una persona enseña en su perfil público. Solo lee: aquí no hay ninguna función que escriba
 * en los datos de nadie.
 *
 *  - `getSharedOutline` es para cualquiera y solo devuelve nombres.
 *  - `getSharedNumbers` exige el id de quien mira: sin sesión no hay forma de pedirlos, así que los
 *    números nunca viajan al navegador de quien no tiene cuenta (no es que se tapen allí).
 *  - Nunca salen notas, tickets, quién apuntó cada movimiento, la otra cuenta de un traspaso, ni las
 *    direcciones y los nombres de las wallets.
 *  - De una cuenta repartida por porcentajes sale solo la parte de quien comparte, y sin movimientos:
 *    lo demás es dinero de otras personas, que no han elegido enseñarlo.
 *
 * Coste: hasta 14 órdenes de Redis y una lectura de precios por perfil, idioma e instancia cada 5 min.
 * Un perfil con muchas visitas no cuesta más que uno con pocas.
 */

export const SHARED_VIEW_TTL_MS = 5 * 60_000;
/** Si faltaba algún precio, se vuelve a intentar antes. */
const STALE_TTL_MS = 30_000;
const MAX_OPERATIONS = 100;

const cache = new TtlLru<SharedNumbers>(40, SHARED_VIEW_TTL_MS);
/** Lo que se está calculando: muchas visitas a la vez hacen un solo cálculo. */
const pending = new Map<string, Promise<SharedNumbers | null>>();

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
        if (numbers) cache.set(key, numbers, numbers.stale ? STALE_TTL_MS : SHARED_VIEW_TTL_MS);
        return numbers;
      })
      .finally(() => pending.delete(key));
    pending.set(key, running);
  }
  return running;
}

const loadIfAny = async (handle: string): Promise<SharedNumbers | null> => {
  const sharing = await getPublicShare(handle);
  const numbers = sharing && (await loadNumbers(sharing));
  return numbers && hasSharedData(numbers) ? numbers : null;
};

/** Números de un perfil público para alguien con sesión. null si no es público o no comparte nada. */
export async function getSharedNumbers(viewerId: string, handle: string): Promise<SharedNumbers | null> {
  if (!viewerId) return null;
  const ownerId = (await getPublicShare(handle))?.ownerId;
  if (!ownerId || (await blockedBetween(viewerId, ownerId))) return null;
  return loadIfAny(handle);
}

/** Solo los nombres de lo que comparte, para quien no tiene cuenta. */
export async function getSharedOutline(handle: string): Promise<SharedOutline | null> {
  const numbers = await loadIfAny(handle);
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

/** Clave de una cuenta para la dirección de su página. El id de verdad no sale del servidor. */
const publicKey = (ownerId: string, accountId: string) => createHash("sha256").update(`${ownerId}:${accountId}`).digest("hex").slice(0, 12);

/** null si, mientras se leían los datos, ha cambiado lo que quiere enseñar. */
async function compute(ownerId: string, share: ShareSettings, lang: Lang): Promise<SharedNumbers | null> {
  const { baseCurrency } = await getUserSettings(ownerId);
  const [accounts, investments, wallets] = await Promise.all([
    share.accounts.length > 0 ? loadAccounts(ownerId, share, baseCurrency, lang) : [],
    share.investments.length > 0 ? loadInvestments(ownerId, share, baseCurrency) : null,
    share.wallets.length > 0 ? loadWallets(ownerId, share, baseCurrency) : null,
  ]);
  // Los ajustes pueden venir de memoria y haber cambiado en otra instancia. Se miran DESPUÉS de leer
  // los datos: al borrar una cuenta, sus movimientos pasan a «sin cuenta» una vez apagado ese dato.
  const now = await readProfile(ownerId);
  if (!now?.isPublic || JSON.stringify(now.share) !== JSON.stringify(share)) {
    forgetPublic(now);
    return null;
  }
  const fx = createFxConverter(baseCurrency);
  const balances = await Promise.all(accounts.map((a) => fx.convert(a.balanceCents ?? 0, a.currency)));
  return {
    currency: baseCurrency,
    totalCents: balances.reduce((sum, cents) => sum + cents, 0) + (investments?.view.valueCents ?? 0) + (wallets?.totalCents ?? 0),
    accounts: accounts.map((account) => ({ ...account, id: publicKey(ownerId, account.id) })),
    investments: investments && investments.view,
    wallets: wallets && { totalCents: wallets.totalCents, tokens: wallets.tokens },
    asOf: Date.now(),
    stale: fx.approximate || !!investments?.stale || !!wallets?.stale,
  };
}

async function loadAccounts(ownerId: string, share: ShareSettings, baseCurrency: string, lang: Lang): Promise<SharedAccount[]> {
  const [all, allTransactions, allTransfers, custom, members] = await Promise.all([
    listAccounts(ownerId),
    loadTransactions(ownerId),
    tables.transfers.all(ownerId),
    tables.categories.all(ownerId),
    loadMembers(ownerId),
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
      const view = accountView({ id, name, kind, color, currency }, openingCents, balance?.balanceCents ?? openingCents, context);
      const shares = sharesOf(membersOf(members, id));
      return shares ? ownPart(view, shares) : view;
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

/** Lo que le toca al titular de una cuenta repartida, con los porcentajes de hoy. */
function ownPart(view: SharedAccount, shares: readonly Share[]): SharedAccount {
  const part = (cents: number) => partOf(cents, shares, OWNER);
  return {
    ...view,
    split: true,
    balanceCents: view.balanceCents === null ? null : part(view.balanceCents),
    months: view.months.map((m) => ({ ...m, incomeCents: part(m.incomeCents), expenseCents: part(m.expenseCents) })),
    categories: view.categories.map((c) => ({ ...c, cents: part(c.cents) })).filter((c) => c.cents > 0),
    rows: [],
    total: 0,
  };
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
    split: false,
    months,
    categories: [...spent.values()].sort((a, b) => b.cents - a.cents),
    rows,
    total: ledger.length,
  };
}

async function loadInvestments(ownerId: string, share: ShareSettings, baseCurrency: string): Promise<{ view: SharedInvestments; stale: boolean }> {
  const [summary, ops] = await Promise.all([
    getPortfolioSummary(ownerId, baseCurrency),
    share.operations ? listOperationsToday(ownerId) : null,
  ]);
  // Sin poder leer la cartera, el resumen llega vacío: enseñar «0 €» sería mentir.
  if (summary.stale && summary.positions.length === 0) throw new Error("No se ha podido leer la cartera.");
  // Los totales y los pesos salen solo de lo elegido: con los de toda la cartera se sabría cuánto vale el resto.
  const chosen = summary.positions.filter((p) => share.investments.includes(p.kind));
  const { valueCents: total, investedCents, pnlCents, pnlRatio } = portfolioTotals(
    chosen.map(({ valueCents, investedCents: costBaseCents, realizedCents, dayChangeCents }) => ({ valueCents, costBaseCents, realizedCents, dayChangeCents })),
  );
  const assets = new Map(chosen.map((p) => [p.assetId, p]));
  const view: SharedInvestments = {
    valueCents: total,
    investedCents,
    pnlCents,
    pnlRatio,
    positions: chosen
      .filter((p) => p.units > 0)
      .map(({ name, symbol, kind, details, logoUrl, units, price, quoteCurrency, valueCents, pnlCents, pnlRatio }) => ({
        name,
        symbol,
        kind,
        logoUrl,
        units: countsUnits(details) ? units : null,
        price: countsUnits(details) ? price : null,
        quoteCurrency,
        valueCents,
        pnlCents,
        pnlRatio,
        weight: total > 0 ? valueCents / total : 0,
      })),
    operations:
      ops &&
      ops
        // Lo que se presta y se devuelve, o se aporta a un plan sin valor liquidativo, no son compras ni ventas de unidades.
        .filter((op) => assets.has(op.assetId) && countsUnits(assets.get(op.assetId)?.details))
        .slice(0, MAX_OPERATIONS)
        .map(({ assetId, side, date, units, unitPrice, amountCents, currency }) => {
          const asset = assets.get(assetId);
          return { side, date, units, unitPrice, amountCents, currency, asset: asset?.name ?? "", symbol: asset?.symbol ?? "" };
        }),
  };
  return { view, stale: summary.stale };
}

async function loadWallets(ownerId: string, share: ShareSettings, baseCurrency: string): Promise<{ totalCents: number; tokens: SharedToken[]; stale: boolean }> {
  const { wallets, pricesAvailable } = await getWallets(ownerId, baseCurrency);
  const tokens = new Map<string, Omit<SharedToken, "valueCents"> & { price: number | null }>();
  for (const wallet of wallets.filter((w) => sharesWallet(share, w.id))) {
    for (const { symbol, name, logoUrl, amount, unitPrice } of wallet.balances) {
      if (amount <= 0) continue;
      const key = `${symbol.toUpperCase()}|${name}`;
      const entry = tokens.get(key) ?? { name, symbol, logoUrl, amount: 0, chains: [], price: null };
      entry.amount += amount;
      entry.price ??= unitPrice;
      if (!entry.chains.includes(wallet.chainName)) entry.chains.push(wallet.chainName);
      tokens.set(key, entry);
    }
  }
  const views = [...tokens.values()]
    .map(({ price, ...token }): SharedToken => {
      // El valor sale de la cantidad ya redondeada. Si saliera de la exacta, viendo cómo cambia con
      // cada precio se iría estrechando hasta dar con ella.
      const amount = roundForSharing(token.amount);
      return { ...token, amount, valueCents: price === null ? null : toCents(amount * price, baseCurrency) };
    })
    .filter((token) => token.valueCents !== 0)
    .sort((a, b) => (b.valueCents ?? -1) - (a.valueCents ?? -1));
  return {
    totalCents: views.reduce((sum, token) => sum + (token.valueCents ?? 0), 0),
    tokens: views,
    stale: !pricesAvailable || views.some((token) => token.valueCents === null),
  };
}
