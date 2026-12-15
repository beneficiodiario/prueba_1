import "server-only";
import { currentLang } from "@/server/i18n";
import { unitsToNumber } from "./encoding";
import { fetchJson, jsonRpc, jsonRpcBatch, withFallback } from "./http";
import { EVM_TOKENS, NATIVE_COINGECKO, type CuratedToken } from "./tokens";
import { validateEvmAddress } from "./validate";
import { ChainReadError, type ChainAdapter, type TokenBalance } from "./types";

export interface EvmChainConfig {
  id: string;
  name: string;
  nativeSymbol: string;
  nativeName: string;
  /** Endpoints JSON-RPC públicos sin clave, en orden de preferencia. */
  rpcs: string[];
  /** Instancia Blockscout (API REST v2) con saldos de tokens y precios; null si la red no tiene. */
  blockscout: string | null;
}

/** Endpoints verificados en vivo el 2026-12-02. */
export const EVM_CHAINS: EvmChainConfig[] = [
  {
    id: "ethereum",
    name: "Ethereum",
    nativeSymbol: "ETH",
    nativeName: "Ether",
    rpcs: ["https://ethereum-rpc.publicnode.com", "https://1rpc.io/eth", "https://eth.drpc.org"],
    blockscout: "https://eth.blockscout.com",
  },
  {
    id: "arbitrum",
    name: "Arbitrum One",
    nativeSymbol: "ETH",
    nativeName: "Ether",
    rpcs: ["https://arbitrum-one-rpc.publicnode.com", "https://arb1.arbitrum.io/rpc"],
    blockscout: "https://arbitrum.blockscout.com",
  },
  {
    id: "optimism",
    name: "OP Mainnet",
    nativeSymbol: "ETH",
    nativeName: "Ether",
    rpcs: ["https://optimism-rpc.publicnode.com", "https://mainnet.optimism.io"],
    blockscout: "https://explorer.optimism.io",
  },
  {
    id: "base",
    name: "Base",
    nativeSymbol: "ETH",
    nativeName: "Ether",
    rpcs: ["https://base-rpc.publicnode.com", "https://mainnet.base.org"],
    blockscout: "https://base.blockscout.com",
  },
  {
    id: "polygon",
    name: "Polygon",
    nativeSymbol: "POL",
    nativeName: "Polygon Ecosystem Token",
    rpcs: ["https://polygon-bor-rpc.publicnode.com", "https://1rpc.io/matic", "https://polygon.drpc.org"],
    blockscout: "https://polygon.blockscout.com",
  },
  {
    id: "bsc",
    name: "BNB Chain",
    nativeSymbol: "BNB",
    nativeName: "BNB",
    rpcs: ["https://bsc-rpc.publicnode.com", "https://bsc-dataseed.bnbchain.org"],
    blockscout: null,
  },
];

/* ------------------------------------------------------------------ */
/* Filtro anti-spam                                                    */
/* ------------------------------------------------------------------ */

const SUSPICIOUS = /(https?:|www\.|\.(com|io|xyz|org|net|app|finance|site|top|vip|gift|live|pro|cc)\b|t\.me|claim|visit|reward|airdrop|voucher|bonus|redeem|giveaway|eligible|free\s|\$\s?\d)/i;

/** Nombre o símbolo típico de tokens basura enviados por airdrop. */
export function isSuspiciousToken(symbol: string, name: string): boolean {
  if (!symbol || symbol.length > 24) return true;
  if (/[^\x20-\x7E₮]/.test(symbol)) return true; // caracteres invisibles/homógrafos en el símbolo
  return SUSPICIOUS.test(symbol) || SUSPICIOUS.test(name);
}

/** Máximo de tokens que guardamos por wallet (las direcciones famosas reciben miles de airdrops). */
export const MAX_TOKENS = 150;

interface BlockscoutToken {
  address_hash?: string;
  address?: string;
  circulating_market_cap?: string | null;
  decimals?: string | null;
  exchange_rate?: string | null;
  holders_count?: string | null;
  holders?: string | null;
  icon_url?: string | null;
  name?: string | null;
  symbol?: string | null;
  type?: string;
  volume_24h?: string | null;
  reputation?: string | null;
}

function num(v: unknown): number {
  const n = typeof v === "string" || typeof v === "number" ? Number(v) : NaN;
  return Number.isFinite(n) ? n : 0;
}

/**
 * Convierte la respuesta de `GET /api/v2/addresses/:a/token-balances` de Blockscout
 * en saldos: solo ERC-20 con saldo, sin spam evidente, precio solo si es fiable.
 */
export function parseBlockscoutTokenBalances(json: unknown, curated: CuratedToken[]): TokenBalance[] {
  if (!Array.isArray(json)) throw new Error("Respuesta no válida");
  const byContract = new Map(curated.map((c) => [c.contract.toLowerCase(), c]));
  const out: (TokenBalance & { usdValue: number })[] = [];
  for (const item of json as { token?: BlockscoutToken; value?: string }[]) {
    const token = item?.token;
    if (!token || token.type !== "ERC-20") continue;
    const contract = token.address_hash ?? token.address;
    if (!contract || !/^0x[0-9a-fA-F]{40}$/.test(contract)) continue;
    const known = byContract.get(contract.toLowerCase());
    const symbol = (token.symbol ?? "").trim();
    const name = (token.name ?? "").trim() || symbol;
    if (!known) {
      if (token.reputation && token.reputation !== "ok") continue;
      if (isSuspiciousToken(symbol, name)) continue;
    }
    const decimals = known?.decimals ?? Math.min(36, Math.max(0, Math.trunc(num(token.decimals))));
    const amount = unitsToNumber(item.value ?? "0", decimals);
    if (!(amount > 0)) continue;
    const rate = num(token.exchange_rate);
    const marketCap = num(token.circulating_market_cap);
    const trusted =
      known !== undefined ||
      (rate > 0 &&
        marketCap >= 1_000_000 &&
        num(token.volume_24h) >= 10_000 &&
        num(token.holders_count ?? token.holders) >= 100 &&
        // Un airdrop masivo suele ser una porción enorme del suministro: si "tienes" más
        // del 1 % de la capitalización de un token desconocido, no nos fiamos de su precio.
        rate * amount <= marketCap * 0.01);
    const usdPrice = trusted && rate > 0 ? rate : null;
    out.push({
      symbol: known?.symbol ?? symbol,
      name: known?.name ?? name,
      amount,
      coingeckoId: known?.coingeckoId ?? null,
      contract,
      logoUrl: token.icon_url && token.icon_url.startsWith("https://") ? token.icon_url : null,
      usdPrice,
      usdValue: usdPrice ? usdPrice * amount : 0,
    });
  }
  // Primero lo que vale algo (de mayor a menor), luego lo conocido sin precio y luego el resto.
  out.sort((a, b) => b.usdValue - a.usdValue || Number(b.coingeckoId !== null) - Number(a.coingeckoId !== null));
  return out.slice(0, MAX_TOKENS).map(({ usdValue, ...rest }) => {
    void usdValue;
    return rest;
  });
}

/** `balanceOf(address)` codificado para eth_call. */
export function balanceOfData(owner: string): string {
  return `0x70a08231${owner.toLowerCase().replace(/^0x/, "").padStart(64, "0")}`;
}

/* ------------------------------------------------------------------ */
/* Lectura                                                             */
/* ------------------------------------------------------------------ */

async function nativeBalanceWei(cfg: EvmChainConfig, address: string): Promise<string> {
  return withFallback(
    cfg.rpcs.map((url) => ({
      name: new URL(url).host,
      key: url,
      run: async () => {
        const hex = await jsonRpc<string>(url, "eth_getBalance", [address, "latest"]);
        if (typeof hex !== "string" || !/^0x[0-9a-fA-F]*$/.test(hex)) throw new Error("Respuesta no válida");
        return hex === "0x" ? "0x0" : hex;
      },
    })),
  );
}

async function curatedTokenBalances(cfg: EvmChainConfig, address: string): Promise<TokenBalance[]> {
  const tokens = EVM_TOKENS[cfg.id] ?? [];
  if (tokens.length === 0) return [];
  const calls = tokens.map((tk) => ({ method: "eth_call", params: [{ to: tk.contract, data: balanceOfData(address) }, "latest"] }));
  const results = await withFallback(
    cfg.rpcs.map((url) => ({
      name: new URL(url).host,
      key: url,
      run: async () => {
        const chunks: (string | null)[] = [];
        for (let i = 0; i < calls.length; i += 10) {
          chunks.push(...(await jsonRpcBatch<string>(url, calls.slice(i, i + 10))));
        }
        if (chunks.every((r) => r === null)) throw new Error("Sin resultados");
        return chunks;
      },
    })),
  );
  const out: TokenBalance[] = [];
  tokens.forEach((tk, i) => {
    const raw = results[i];
    if (!raw || !/^0x[0-9a-fA-F]+$/.test(raw)) return;
    const amount = unitsToNumber(raw.length > 66 ? `0x${raw.slice(2, 66)}` : raw, tk.decimals);
    if (amount > 0) {
      out.push({ symbol: tk.symbol, name: tk.name, amount, coingeckoId: tk.coingeckoId, contract: tk.contract, logoUrl: null, usdPrice: null });
    }
  });
  return out;
}

async function blockscoutNativeRate(cfg: EvmChainConfig, address: string): Promise<number | null> {
  if (!cfg.blockscout) return null;
  try {
    const json = await fetchJson<{ exchange_rate?: string | null }>(`${cfg.blockscout}/api/v2/addresses/${address}`, { timeoutMs: 8000 });
    const rate = num(json?.exchange_rate);
    return rate > 0 ? rate : null;
  } catch {
    return null;
  }
}

async function tokenBalances(cfg: EvmChainConfig, address: string): Promise<TokenBalance[]> {
  const curated = EVM_TOKENS[cfg.id] ?? [];
  if (cfg.blockscout) {
    try {
      const json = await fetchJson(`${cfg.blockscout}/api/v2/addresses/${address}/token-balances`, { timeoutMs: 25_000 });
      return parseBlockscoutTokenBalances(json, curated);
    } catch {
      // Blockscout caído o lento: respaldo con los tokens principales vía RPC.
    }
  }
  return curatedTokenBalances(cfg, address);
}

export function createEvmAdapter(cfg: EvmChainConfig): ChainAdapter {
  return {
    id: cfg.id,
    name: cfg.name,
    nativeSymbol: cfg.nativeSymbol,
    validate: validateEvmAddress,
    async fetchBalances(address) {
      const v = validateEvmAddress(address, currentLang());
      if (!v.ok) throw new ChainReadError(v.reason);
      const [wei, tokens, rate] = await Promise.all([
        nativeBalanceWei(cfg, v.normalized),
        tokenBalances(cfg, v.normalized),
        blockscoutNativeRate(cfg, v.normalized),
      ]);
      const native: TokenBalance = {
        symbol: cfg.nativeSymbol,
        name: cfg.nativeName,
        amount: unitsToNumber(wei, 18),
        coingeckoId: NATIVE_COINGECKO[cfg.id] ?? null,
        contract: null,
        logoUrl: null,
        usdPrice: rate,
      };
      return [native, ...tokens];
    },
  };
}

export const evmAdapters: ChainAdapter[] = EVM_CHAINS.map(createEvmAdapter);
