import "server-only";
import { fetchJson } from "./http";
import { EVM_TOKENS, NATIVE_COINGECKO } from "./tokens";
import { HYPERCORE_NAMES, type TokenBalance } from "./types";

/**
 * HyperCore: la cuenta del exchange de Hyperliquid, que comparte dirección con HyperEVM pero
 * lleva sus saldos aparte (spot, perpetuos, vaults y staking). Ningún saldo está en los dos
 * lados: pasar fondos de uno a otro los descuenta del primero.
 *
 * Solo lectura con la API pública `info` y la dirección pública. Las sumas se contrastaron el
 * 2026-12-22 con el total que publica la propia Hyperliquid (`portfolio`) en cuentas de cada modo.
 */
const INFO_URL = "https://api.hyperliquid.xyz/info";

/** Prefijo de los contratos de estas filas: las distingue de los tokens de HyperEVM. */
const CONTRACT_PREFIX = "hypercore:";
export const isHyperCoreContract = (contract: string) => contract.startsWith(CONTRACT_PREFIX);

/** Índices de token en HyperCore. */
const USDC = 0;
const STHYPE = 119;
const HYPE = 150;
/** Mercado spot tan pequeño que su precio no dice nada: el token se muestra sin valorar. */
const MIN_DAILY_VOLUME_USD = 10_000;

/**
 * Modos de cuenta (`userAbstraction`) → ¿el margen de perpetuos ya está dentro del saldo spot?
 * En los modos unificados sí, y sumar `clearinghouseState` contaría el mismo dinero dos veces.
 */
const PERPS_INSIDE_SPOT = new Map([
  ["unifiedAccount", true],
  ["portfolioMargin", true],
  ["default", false],
  ["disabled", false],
  ["dexAbstraction", false],
]);

const invalid = () => new Error("Respuesta no válida");

function decimal(v: unknown): number {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  if (!Number.isFinite(n)) throw invalid();
  return n;
}

function list<T>(v: unknown): T[] {
  if (!Array.isArray(v)) throw invalid();
  return v as T[];
}

export interface SpotAsset {
  coingeckoId: string | null;
  usdPrice: number | null;
}

/** `spotMetaAndAssetCtxs` → id de CoinGecko y precio en USDC de cada token, por su índice. */
export function parseSpotMarket(json: unknown): Map<number, SpotAsset> {
  const [meta, ctxs] = list<unknown>(json);
  const { tokens, universe } = (meta ?? {}) as { tokens?: unknown; universe?: unknown };
  // Los precios no vienen en el orden de los pares: se casan por nombre.
  const ctxByPair = new Map(list<{ coin?: string; markPx?: string; dayNtlVlm?: string }>(ctxs).map((c) => [c.coin, c]));
  const prices = new Map<number, number>();
  for (const pair of list<{ name?: string; tokens?: number[] }>(universe)) {
    const [base, quote] = pair.tokens ?? [];
    const ctx = ctxByPair.get(pair.name);
    if (base === undefined || quote !== USDC || !ctx) continue;
    const price = Number(ctx.markPx);
    if (price > 0 && Number(ctx.dayNtlVlm) >= MIN_DAILY_VOLUME_USD) prices.set(base, price);
  }
  const idByContract = new Map((EVM_TOKENS.hyperevm ?? []).map((t) => [t.contract.toLowerCase(), t.coingeckoId]));
  const ids = new Map([
    [USDC, "usd-coin"],
    // En HyperCore son participaciones (wstHYPE), que valen algo más que un stHYPE de la EVM.
    [STHYPE, "staked-hype-shares"],
    [HYPE, NATIVE_COINGECKO.hyperevm],
  ]);
  return new Map(
    list<{ index: number; evmContract?: { address?: string } | null }>(tokens).map(({ index, evmContract }) => [
      index,
      {
        coingeckoId: ids.get(index) ?? idByContract.get(evmContract?.address?.toLowerCase() ?? "") ?? null,
        usdPrice: index === USDC ? 1 : (prices.get(index) ?? null),
      },
    ]),
  );
}

/** `spotClearinghouseState` → un saldo por token. En portfolio margin un préstamo es un saldo negativo. */
export function parseSpotBalances(json: unknown, market: Map<number, SpotAsset>): TokenBalance[] {
  const rows = list<{ coin?: unknown; token?: unknown; total?: unknown }>((json as { balances?: unknown } | null)?.balances);
  return rows.flatMap((row) => {
    if (typeof row.coin !== "string" || typeof row.token !== "number") throw invalid();
    const amount = decimal(row.total);
    if (amount === 0) return [];
    const asset = market.get(row.token);
    return [
      {
        symbol: row.coin,
        name: amount < 0 ? HYPERCORE_NAMES.loan : HYPERCORE_NAMES.spot,
        amount,
        coingeckoId: asset?.coingeckoId ?? null,
        contract: `${CONTRACT_PREFIX}spot:${row.token}`,
        logoUrl: null,
        usdPrice: asset?.usdPrice ?? null,
      },
    ];
  });
}

/** Dinero en USDC de un apartado de la cuenta (perpetuos o vaults). */
function usdc(name: string, contract: string, amount: number): TokenBalance[] {
  return amount === 0 ? [] : [{ symbol: "USDC", name, amount, coingeckoId: "usd-coin", contract, logoUrl: null, usdPrice: 1 }];
}

const sum = (values: number[]) => values.reduce((total, v) => total + v, 0);

function info(type: string, params: Record<string, string> = {}): Promise<unknown> {
  return fetchJson(INFO_URL, { body: { type, ...params } });
}

/** Valor de la cuenta de perpetuos (margen + ganancias sin cerrar) sumando todos los dex, no solo el principal. */
async function perpsValue(user: string): Promise<number> {
  const dexs = list<{ name?: string } | null>(await info("perpDexs"));
  const states = await Promise.all(dexs.map((dex) => info("clearinghouseState", { user, dex: dex?.name ?? "" })));
  return sum(states.map((s) => decimal((s as { marginSummary?: { accountValue?: unknown } } | null)?.marginSummary?.accountValue)));
}

export interface HyperCoreAccount {
  balances: TokenBalance[];
  /** Precio en USD del exchange por id de CoinGecko, tenga o no saldo la cuenta. */
  prices: Map<string, number>;
}

/** Todo lo que la dirección tiene en HyperCore. Lanza si falta alguna parte: nunca da un total a medias. */
export async function readHyperCore(user: string): Promise<HyperCoreAccount> {
  const [mode, spot, market, vaults, staking] = await Promise.all([
    info("userAbstraction", { user }),
    info("spotClearinghouseState", { user }),
    info("spotMetaAndAssetCtxs"),
    info("userVaultEquities", { user }),
    info("delegatorSummary", { user }),
  ]);
  const perpsInsideSpot = PERPS_INSIDE_SPOT.get(String(mode));
  if (perpsInsideSpot === undefined) throw invalid();

  const assets = parseSpotMarket(market);
  const { delegated, undelegated, totalPendingWithdrawal } = (staking ?? {}) as Record<string, unknown>;
  const staked = decimal(delegated) + decimal(undelegated) + decimal(totalPendingWithdrawal);
  const balances = [
    ...parseSpotBalances(spot, assets),
    ...usdc(HYPERCORE_NAMES.perps, `${CONTRACT_PREFIX}perps`, perpsInsideSpot ? 0 : await perpsValue(user)),
    ...usdc(HYPERCORE_NAMES.vaults, `${CONTRACT_PREFIX}vaults`, sum(list<{ equity?: unknown }>(vaults).map((v) => decimal(v.equity)))),
    ...(staked > 0
      ? [{ symbol: "HYPE", name: HYPERCORE_NAMES.staking, amount: staked, coingeckoId: NATIVE_COINGECKO.hyperevm, contract: `${CONTRACT_PREFIX}staking`, logoUrl: null, usdPrice: assets.get(HYPE)?.usdPrice ?? null }]
      : []),
  ];
  const prices = new Map([...assets.values()].flatMap((a) => (a.coingeckoId && a.usdPrice !== null ? [[a.coingeckoId, a.usdPrice] as const] : [])));
  return { balances, prices };
}
