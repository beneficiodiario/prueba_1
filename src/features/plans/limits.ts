import "server-only";
import { tables } from "@/lib/db";
import type { Asset, Receipt, Wallet } from "@/lib/db/schema";
import { dateInTimeZone, monthKey, todayISO } from "@/lib/dates";
import { ApiError } from "@/server/api";
import { tr } from "@/server/i18n";
import { limitsFor } from "./access";
import { PLAN_LIMITS, fitsHoldings, type HoldingsCount, type PlanId, type PlanLimits } from "./rules";

/**
 * Límites de cada plan, en el momento de añadir algo. Con los planes sin vender no comprueban nada ni
 * gastan órdenes. Nunca quitan nada: quien ya tenga más de lo que incluye su plan lo conserva.
 */

const atLimit = (plan: PlanId, es: string, en: string, more: { es: string; en: string }) =>
  new ApiError(403, plan === "free" ? tr(`${es} ${more.es}`, `${en} ${more.en}`) : tr(es, en));

export async function assertCanAddAccount(userId: string, current: number): Promise<void> {
  const access = await limitsFor(userId);
  if (!access || current < access.limits.accounts) return;
  const { accounts } = access.limits;
  throw atLimit(
    access.plan,
    `Tu plan incluye ${accounts} cuentas y ya las tienes todas.`,
    `Your plan includes ${accounts} accounts and you’re using them all.`,
    { es: `Con Investor puedes tener ${PLAN_LIMITS.investor.accounts}.`, en: `With Investor you can have ${PLAN_LIMITS.investor.accounts}.` },
  );
}

/** `sharedIds`: cuentas propias que ya están compartidas o con un enlace pendiente. */
export async function assertCanShareAccount(userId: string, accountId: string, sharedIds: ReadonlySet<string>): Promise<void> {
  if (sharedIds.has(accountId)) return;
  const access = await limitsFor(userId);
  if (!access || sharedIds.size < access.limits.sharedAccounts) return;
  const { sharedAccounts } = access.limits;
  if (sharedAccounts === 0) {
    throw new ApiError(
      403,
      tr(
        `Compartir cuentas es del plan Investor: puedes compartir ${PLAN_LIMITS.investor.sharedAccounts}.`,
        `Sharing accounts is part of Investor: you can share ${PLAN_LIMITS.investor.sharedAccounts}.`,
      ),
    );
  }
  throw new ApiError(
    403,
    tr(`Tu plan incluye ${sharedAccounts} cuentas compartidas y ya las usas todas.`, `Your plan includes ${sharedAccounts} shared accounts and you’re using them all.`),
  );
}

/** Una dirección ocupa un hueco aunque tenga saldo en varias redes. */
export function countHoldings(wallets: readonly Pick<Wallet, "address">[], assets: readonly Pick<Asset, "kind">[]): HoldingsCount {
  const etf = assets.filter((a) => a.kind === "etf").length;
  return { etf, other: new Set(wallets.map((w) => w.address)).size + assets.length - etf };
}

function holdingsError(plan: PlanId, limits: PlanLimits, addingEtf: boolean): ApiError {
  const { holdings, etfHoldings } = limits;
  if (etfHoldings > 0 && !addingEtf) {
    return new ApiError(
      403,
      tr(
        `Tu plan incluye ${holdings} wallets e inversiones, más ${etfHoldings} ETF. Ya no te caben más que ETF.`,
        `Your plan includes ${holdings} wallets and investments, plus ${etfHoldings} ETFs. You only have room for ETFs now.`,
      ),
    );
  }
  const total = holdings + etfHoldings;
  const { investor } = PLAN_LIMITS;
  return atLimit(
    plan,
    `Tu plan incluye ${total} wallets e inversiones y ya las tienes todas.`,
    `Your plan includes ${total} wallets and investments and you’re using them all.`,
    {
      es: `Con Investor puedes tener ${investor.holdings + investor.etfHoldings}.`,
      en: `With Investor you can have ${investor.holdings + investor.etfHoldings}.`,
    },
  );
}

/** Antes de guardar una wallet nueva. Otra red de una dirección que ya está no ocupa más. */
export async function assertCanAddWallet(userId: string, address: string): Promise<void> {
  const access = await limitsFor(userId);
  if (!access) return;
  const [wallets, assets] = await Promise.all([tables.wallets.all(userId), tables.assets.all(userId)]);
  if (wallets.some((w) => w.address === address)) return;
  if (!fitsHoldings(access.limits, countHoldings(wallets, assets), { etf: 0, other: 1 })) throw holdingsError(access.plan, access.limits, false);
}

/** Antes de guardar un activo nuevo. */
export async function assertCanAddAsset(userId: string, kind: Asset["kind"]): Promise<void> {
  const access = await limitsFor(userId);
  if (!access) return;
  const [wallets, assets] = await Promise.all([tables.wallets.all(userId), tables.assets.all(userId)]);
  const etf = kind === "etf";
  if (!fitsHoldings(access.limits, countHoldings(wallets, assets), etf ? { etf: 1, other: 0 } : { etf: 0, other: 1 })) {
    throw holdingsError(access.plan, access.limits, etf);
  }
}

const receiptsInMonth = (receipts: readonly Pick<Receipt, "createdAt">[], month: string) =>
  receipts.filter((r) => monthKey(dateInTimeZone(new Date(r.createdAt))) === month).length;

/**
 * Por qué no cabe la foto de otro ticket este mes, o null si cabe. No es un error: el gasto se guarda
 * igual, sin foto. `except`: el ticket que se está guardando, que ya tiene fila.
 */
export async function receiptPhotoLimit(userId: string, except: string): Promise<string | null> {
  const access = await limitsFor(userId);
  if (!access) return null;
  const used = receiptsInMonth((await tables.receipts.all(userId)).filter((r) => r.id !== except), monthKey(todayISO()));
  const max = access.limits.receiptPhotosPerMonth;
  if (used < max) return null;
  return tr(`Este mes ya has guardado las ${max} fotos de tickets de tu plan.`, `You’ve already saved the ${max} receipt photos your plan includes this month.`);
}

/** Exportar a CSV e importar movimientos son de Investor. La copia completa en JSON la tiene todo el mundo (RGPD). */
export async function assertCsvAllowed(userId: string): Promise<void> {
  const access = await limitsFor(userId);
  if (!access || access.plan === "investor") return;
  throw new ApiError(
    403,
    tr(
      "Importar el extracto del banco y exportar los movimientos en CSV es del plan Investor. Puedes descargar todos tus datos en JSON desde Ajustes.",
      "Importing your bank statement and exporting transactions as CSV is part of Investor. You can download all your data as JSON from Settings.",
    ),
  );
}
