import "server-only";
import { exportBrokerImport, exportConnections } from "@/features/connections/export";
import { readDailyState } from "@/features/daily/server/service";
import { exportProfile } from "@/features/profile/server/lifecycle";
import { readRecurringState } from "@/features/recurring/state";
import { getLastRuleRun, listRules } from "@/features/rules/server/rules";
import { listTags } from "@/features/rules/server/tags";
import { getLastImport } from "@/features/transactions/import/service";
import { auth } from "@/lib/auth";
import { INVESTOR_KEY, LAST_BROKER_IMPORT_KEY, PLAN_KEY, kv, tables, userKey } from "@/lib/db";
import type { BrokerImport, InvestorSettings, PlanRecord } from "@/lib/db/schema";
import { ApiError } from "@/server/api";
import { getUserSettings } from "@/server/settings";
import type { ExportSource, Timestamp } from "./export";

const ms = (value: Timestamp | null | undefined): number => {
  if (value === null || value === undefined) return 0;
  const t = value instanceof Date ? value.getTime() : new Date(value).getTime();
  return Number.isFinite(t) ? t : 0;
};

/**
 * Lee todos los datos del usuario (siempre por el id de la sesión): cada tabla UNA vez
 * (`tables.x.all` = una orden a Redis) y se ordena en memoria.
 * Coste: usuario (1) + cuentas (2) + sesiones (1 + una por sesión) + preferencias (1) + una por tabla + perfil (2) + Investor, plan, recurrentes e importaciones (5).
 */
export async function collectUserData(userId: string): Promise<ExportSource> {
  const ctx = await auth.$context;
  const [
    account,
    accounts,
    sessions,
    settings,
    transactions,
    categories,
    budgets,
    receipts,
    assets,
    investmentOps,
    dividends,
    wallets,
    walletBalances,
    recurring,
    splits,
    cards,
    moneyAccounts,
    transfers,
    properties,
    accountMembers,
    accountInvites,
    sharedWithMe,
    accountSplits,
    pushDevices,
    profile,
    lastImport,
    priceAlerts,
    investorSettings,
    plan,
    daily,
    tags,
    rules,
    lastRuleRun,
    recurringState,
    goals,
    connections,
    connectionStates,
    lastBrokerImport,
    assistants,
    captureDevices,
    capturedPayments,
  ] = await Promise.all([
    ctx.internalAdapter.findUserById(userId),
    ctx.internalAdapter.findAccounts(userId),
    ctx.internalAdapter.listSessions(userId),
    getUserSettings(userId),
    tables.transactions.all(userId),
    tables.categories.all(userId),
    tables.budgets.all(userId),
    tables.receipts.all(userId),
    tables.assets.all(userId),
    tables.investmentOps.all(userId),
    tables.dividends.all(userId),
    tables.wallets.all(userId),
    tables.walletBalances.all(userId),
    tables.recurring.all(userId),
    tables.splits.all(userId),
    tables.cards.all(userId),
    tables.accounts.all(userId),
    tables.transfers.all(userId),
    tables.properties.all(userId),
    tables.accountMembers.all(userId),
    tables.accountInvites.all(userId),
    tables.sharedWithMe.all(userId),
    tables.accountSplits.all(userId),
    tables.pushDevices.all(userId),
    exportProfile(userId),
    getLastImport(userId),
    tables.priceAlerts.all(userId),
    kv.get<InvestorSettings>(userKey(userId, INVESTOR_KEY)),
    kv.get<PlanRecord>(userKey(userId, PLAN_KEY)),
    readDailyState(userId),
    listTags(userId),
    listRules(userId),
    getLastRuleRun(userId),
    readRecurringState(userId),
    tables.goals.all(userId),
    tables.connections.all(userId),
    tables.connectionStates.all(userId),
    kv.get<BrokerImport>(userKey(userId, LAST_BROKER_IMPORT_KEY)),
    tables.assistantGrants.all(userId),
    tables.captureDevices.all(userId),
    tables.capturedPayments.all(userId),
  ]);
  if (!account) throw new ApiError(404, "No encontramos tu cuenta.");

  return {
    account: {
      id: account.id,
      name: account.name,
      email: account.email,
      emailVerified: account.emailVerified,
      image: account.image ?? null,
      createdAt: account.createdAt,
      updatedAt: account.updatedAt,
    },
    signInMethods: accounts
      .filter((a) => a.userId === userId)
      .map((a) => ({ providerId: a.providerId, createdAt: a.createdAt }))
      .sort((a, b) => ms(a.createdAt) - ms(b.createdAt)),
    sessions: sessions
      .filter((s) => s.userId === userId)
      .map((s) => ({
        createdAt: s.createdAt,
        updatedAt: s.updatedAt,
        expiresAt: s.expiresAt,
        ipAddress: s.ipAddress ?? null,
        userAgent: s.userAgent ?? null,
      }))
      .sort((a, b) => ms(b.updatedAt) - ms(a.updatedAt)),
    settings,
    transactions: transactions.sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt),
    lastImport,
    tags,
    rules,
    lastRuleRun,
    daily,
    categories: categories.sort((a, b) => a.createdAt - b.createdAt),
    budgets: budgets.sort((a, b) => a.createdAt - b.createdAt),
    receipts: receipts.sort((a, b) => b.createdAt - a.createdAt),
    assets: assets.sort((a, b) => a.createdAt - b.createdAt),
    investmentOps: investmentOps.sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt),
    dividends: dividends.sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt),
    connections: exportConnections(connections, connectionStates, assets),
    lastBrokerImport: exportBrokerImport(lastBrokerImport),
    wallets: wallets.sort((a, b) => a.createdAt - b.createdAt),
    walletBalances,
    recurring: recurring.sort((a, b) => a.createdAt - b.createdAt),
    recurringState,
    splits: splits.sort((a, b) => b.date.localeCompare(a.date)),
    cards: cards.sort((a, b) => a.createdAt - b.createdAt),
    moneyAccounts: moneyAccounts.sort((a, b) => a.createdAt - b.createdAt),
    transfers: transfers.sort((a, b) => b.date.localeCompare(a.date)),
    goals: goals.sort((a, b) => a.createdAt - b.createdAt),
    properties: properties.sort((a, b) => a.createdAt - b.createdAt),
    accountMembers: accountMembers.sort((a, b) => a.createdAt - b.createdAt),
    accountInvites,
    sharedWithMe: sharedWithMe.sort((a, b) => a.createdAt - b.createdAt),
    accountSplits,
    assistants: assistants.sort((a, b) => a.createdAt - b.createdAt),
    pushDevices: pushDevices.sort((a, b) => a.createdAt - b.createdAt),
    captureDevices: captureDevices.sort((a, b) => a.createdAt - b.createdAt),
    capturedPayments: capturedPayments.sort((a, b) => a.paidAt - b.paidAt),
    priceAlerts: priceAlerts.sort((a, b) => a.createdAt - b.createdAt),
    investorSettings,
    plan,
    profile,
  };
}
