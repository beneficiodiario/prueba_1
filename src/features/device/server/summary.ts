import "server-only";
import { startDashboardMovements } from "@/features/dashboard/movements";
import { getWealth } from "@/features/dashboard/wealth";
import { getPortfolioSummary } from "@/features/investments/service";
import { listProperties } from "@/features/property/service";
import { listRecurring } from "@/features/recurring/service";
import { getWalletsSummary } from "@/features/wallets/service";
import { startOfMonth, todayISO } from "@/lib/dates";
import { getUserSettings } from "@/server/settings";
import type { DeviceSummary } from "../types";

/**
 * Lo gastado este mes y la cifra que encabeza el inicio (src/app/(app)/app/page.tsx), con sus mismas reglas.
 * Si algo no se puede cargar, falla entero: el widget se queda con lo último, que lleva su fecha, en vez de
 * enseñar un total al que le falta una parte.
 */
export async function getDeviceSummary(userId: string): Promise<DeviceSummary> {
  const movementBlocks = startDashboardMovements(userId);
  const { baseCurrency: currency } = await getUserSettings(userId);
  const today = todayISO();
  const m = movementBlocks(currency, today);
  const [cashflow, overview, portfolio, wallets, recurring, properties] = await Promise.all([
    m.cashflow,
    m.accounts,
    getPortfolioSummary(userId, currency),
    getWalletsSummary(userId, currency),
    listRecurring(userId),
    listProperties(userId),
  ]);
  const wealth = await getWealth({ properties, recurring, accounts: overview.accounts, currency, today });

  const hasAccounts = overview.accounts.length + overview.joined.length > 0;
  const hasWealth = hasAccounts || portfolio.positions.length > 0 || wallets.wallets.length > 0 || properties.length > 0;
  const isNetWorth = properties.length > 0 || (hasWealth && wealth.mortgagesCents + wealth.loansCents > 0);
  return {
    currency,
    month: startOfMonth(today),
    spentCents: cashflow.expenseCents,
    spentApproximate: cashflow.approximate,
    balance: hasWealth
      ? {
          kind: isNetWorth ? "netWorth" : hasAccounts ? "money" : "investments",
          cents: portfolio.valueCents + wallets.totalCents + overview.totalCents + wealth.netCents,
          approximate: overview.approximate || wealth.approximate,
        }
      : { kind: "month", cents: cashflow.netCents, approximate: cashflow.approximate },
    at: new Date().toISOString(),
  };
}
