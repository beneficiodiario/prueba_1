import "server-only";
import { INVESTOR_KEY, kv, userKey, withUserLock } from "@/lib/db";
import type { InvestorSettings } from "@/lib/db/schema";
import { DEFAULT_BAND_POINTS } from "./rebalance";

const DEFAULTS: InvestorSettings = {
  targets: null,
  bandPoints: DEFAULT_BAND_POINTS,
  driftNotified: false,
  foreignAssetIds: [],
  lastDeclared721Cents: null,
  updatedAt: 0,
};

export async function readInvestorSettings(userId: string): Promise<InvestorSettings> {
  return { ...DEFAULTS, ...(await kv.get<InvestorSettings>(userKey(userId, INVESTOR_KEY))) };
}

export const updateInvestorSettings = (userId: string, patch: Partial<InvestorSettings>): Promise<InvestorSettings> =>
  withUserLock(userId, "herramientas", async () => {
    const next = { ...(await readInvestorSettings(userId)), ...patch, updatedAt: Date.now() };
    await kv.set(userKey(userId, INVESTOR_KEY), next);
    return next;
  });
