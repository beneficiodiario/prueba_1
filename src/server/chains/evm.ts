import "server-only";
import { currentLang, tr } from "@/server/i18n";
import { unitsToNumber } from "./encoding";
import { fetchJson, jsonRpc, jsonRpcBatch, jsonRpcEach, withFallback } from "./http";
import { isHyperCoreContract, readHyperCore } from "./hypercore";
import { EVM_TOKENS, NATIVE_COINGECKO, type CuratedToken } from "./tokens";
import { validateEvmAddress } from "./validate";
import { ChainReadError, PartialReadError, type ChainAdapter, type TokenBalance } from "./types";

export interface EvmChainConfig {
  id: string;
  name: string;
  nativeSymbol: string;
  nativeName: string;
  /** Endpoints JSON-RPC públicos sin clave, en orden de preferencia. */
  rpcs: string[];
  /** Instancia Blockscout (API REST v2) con saldos de tokens y precios; null si la red no tiene. */
  blockscout: string | null;
  /** false si el nodo no admite lotes JSON-RPC: los tokens se piden de uno en uno. */
  batch?: false;
  /** Contrato ERC-20 que refleja la moneda nativa: se ignora para no contar dos veces el mismo saldo. */
  nativeAlias?: string;
  /** Saldos de la misma dirección que la red guarda fuera de su EVM. */
  companion?: {
    name: string;
    /** ¿Es de aquí la fila con este contrato? */
    owns: (contract: string) => boolean;
    read: (address: string) => Promise<{ balances: TokenBalance[]; prices: Map<string, number> }>;
  };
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
  // Verificadas en vivo el 2026-12-21 (eth_chainId, saldo y lotes). Hedera tiene lector propio: `hedera.ts`.
  { id: "hyperevm", name: "HyperEVM (Hyperliquid)", nativeSymbol: "HYPE", nativeName: "Hyperliquid", rpcs: ["https://rpc.hyperliquid.xyz/evm", "https://1rpc.io/hyperliquid"], blockscout: null, companion: { name: "Hyperliquid", owns: isHyperCoreContract, read: readHyperCore } },
  { id: "avalanche", name: "Avalanche C-Chain", nativeSymbol: "AVAX", nativeName: "Avalanche", rpcs: ["https://avalanche-c-chain-rpc.publicnode.com", "https://api.avax.network/ext/bc/C/rpc", "https://1rpc.io/avax/c"], blockscout: null },
  { id: "cronos", name: "Cronos", nativeSymbol: "CRO", nativeName: "Cronos", rpcs: ["https://cronos-evm-rpc.publicnode.com", "https://evm.cronos.org"], blockscout: "https://blockscout.cronos.com" },
  { id: "xlayer", name: "X Layer", nativeSymbol: "OKB", nativeName: "OKB", rpcs: ["https://rpc.xlayer.tech", "https://xlayerrpc.okx.com"], blockscout: null },
  { id: "memecore", name: "MemeCore", nativeSymbol: "M", nativeName: "MemeCore", rpcs: ["https://rpc.memecore.net"], blockscout: null },
  { id: "etc", name: "Ethereum Classic", nativeSymbol: "ETC", nativeName: "Ether Classic", rpcs: ["https://geth-at.etc-network.info", "https://etc.etcdesktop.com"], blockscout: "https://etc.blockscout.com" },
  { id: "gatechain", name: "GateChain", nativeSymbol: "GT", nativeName: "GateToken", rpcs: ["https://evm.gatenode.cc"], blockscout: null },
  { id: "mantle", name: "Mantle", nativeSymbol: "MNT", nativeName: "Mantle", rpcs: ["https://mantle-rpc.publicnode.com", "https://rpc.mantle.xyz"], blockscout: null },
  { id: "xdc", name: "XDC Network", nativeSymbol: "XDC", nativeName: "XDC", rpcs: ["https://erpc.xinfin.network", "https://rpc.xinfin.network", "https://rpc1.xinfin.network"], blockscout: null },
  { id: "injective", name: "Injective", nativeSymbol: "INJ", nativeName: "Injective", rpcs: ["https://injective-evm-rpc.publicnode.com", "https://sentry.evm-rpc.injective.network"], blockscout: null },
  { id: "vechain", name: "VeChain", nativeSymbol: "VET", nativeName: "VeChain", rpcs: ["https://rpc-mainnet.vechain.energy"], blockscout: null, batch: false },
  { id: "filecoin", name: "Filecoin EVM", nativeSymbol: "FIL", nativeName: "Filecoin", rpcs: ["https://api.node.glif.io/rpc/v1", "https://filfox.info/rpc/v1"], blockscout: "https://filecoin.blockscout.com" },
  { id: "bttc", name: "BitTorrent Chain", nativeSymbol: "BTT", nativeName: "BitTorrent", rpcs: ["https://rpc.bt.io"], blockscout: null },
  { id: "kcc", name: "KCC (KuCoin)", nativeSymbol: "KCS", nativeName: "KuCoin Token", rpcs: ["https://rpc-mainnet.kcc.network"], blockscout: null },
  { id: "flare", name: "Flare", nativeSymbol: "FLR", nativeName: "Flare", rpcs: ["https://flare-api.flare.network/ext/C/rpc"], blockscout: "https://flare-explorer.flare.network" },
  { id: "sei", name: "Sei", nativeSymbol: "SEI", nativeName: "Sei", rpcs: ["https://sei-evm-rpc.publicnode.com", "https://evm-rpc.sei-apis.com"], blockscout: null },
  { id: "etherlink", name: "Etherlink (Tezos)", nativeSymbol: "XTZ", nativeName: "Tezos", rpcs: ["https://node.mainnet.etherlink.com"], blockscout: "https://explorer.etherlink.com" },
  { id: "monad", name: "Monad", nativeSymbol: "MON", nativeName: "Monad", rpcs: ["https://rpc.monad.xyz", "https://rpc1.monad.xyz"], blockscout: null },
  { id: "gnosis", name: "Gnosis Chain", nativeSymbol: "xDAI", nativeName: "xDAI", rpcs: ["https://gnosis-rpc.publicnode.com", "https://rpc.gnosischain.com", "https://rpc.gnosis.gateway.fm"], blockscout: null },
  { id: "kaia", name: "Kaia", nativeSymbol: "KAIA", nativeName: "Kaia", rpcs: ["https://public-en.node.kaia.io"], blockscout: null },
  { id: "conflux", name: "Conflux eSpace", nativeSymbol: "CFX", nativeName: "Conflux", rpcs: ["https://evm.confluxrpc.com"], blockscout: null },
  { id: "immutable", name: "Immutable zkEVM", nativeSymbol: "IMX", nativeName: "Immutable", rpcs: ["https://rpc.immutable.com"], blockscout: null },
  { id: "plasma", name: "Plasma", nativeSymbol: "XPL", nativeName: "Plasma", rpcs: ["https://rpc.plasma.to"], blockscout: null },
  { id: "iota", name: "IOTA EVM", nativeSymbol: "IOTA", nativeName: "IOTA", rpcs: ["https://json-rpc.evm.iotaledger.net"], blockscout: "https://explorer.evm.iota.org" },
  { id: "sonic", name: "Sonic", nativeSymbol: "S", nativeName: "Sonic", rpcs: ["https://sonic-rpc.publicnode.com", "https://rpc.soniclabs.com"], blockscout: null },
  { id: "wemix", name: "WEMIX3.0", nativeSymbol: "WEMIX", nativeName: "WEMIX", rpcs: ["https://api.wemix.com"], blockscout: null },
  { id: "zksync", name: "ZKsync Era", nativeSymbol: "ETH", nativeName: "Ether", rpcs: ["https://mainnet.era.zksync.io"], blockscout: "https://zksync.blockscout.com", nativeAlias: "0x000000000000000000000000000000000000800A" },
  { id: "chiliz", name: "Chiliz Chain", nativeSymbol: "CHZ", nativeName: "Chiliz", rpcs: ["https://chiliz-rpc.publicnode.com", "https://rpc.chiliz.com"], blockscout: null },
  { id: "plume", name: "Plume", nativeSymbol: "PLUME", nativeName: "Plume", rpcs: ["https://rpc.plume.org"], blockscout: null },
  { id: "linea", name: "Linea", nativeSymbol: "ETH", nativeName: "Ether", rpcs: ["https://linea-rpc.publicnode.com", "https://rpc.linea.build"], blockscout: null },
  { id: "scroll", name: "Scroll", nativeSymbol: "ETH", nativeName: "Ether", rpcs: ["https://scroll-rpc.publicnode.com", "https://rpc.scroll.io"], blockscout: "https://scrollscan.com" },
  { id: "unichain", name: "Unichain", nativeSymbol: "ETH", nativeName: "Ether", rpcs: ["https://unichain-rpc.publicnode.com", "https://mainnet.unichain.org"], blockscout: "https://unichain.blockscout.com" },
  { id: "worldchain", name: "World Chain", nativeSymbol: "ETH", nativeName: "Ether", rpcs: ["https://worldchain-mainnet.g.alchemy.com/public"], blockscout: "https://worldchain-mainnet.explorer.alchemy.com" },
  { id: "megaeth", name: "MegaETH", nativeSymbol: "ETH", nativeName: "Ether", rpcs: ["https://mainnet.megaeth.com/rpc"], blockscout: "https://megaeth.blockscout.com" },
  { id: "celo", name: "Celo", nativeSymbol: "CELO", nativeName: "Celo", rpcs: ["https://celo-rpc.publicnode.com", "https://forno.celo.org"], blockscout: "https://celo.blockscout.com", nativeAlias: "0x471EcE3750Da237f93B8E339c536989b8978a438" },
  { id: "berachain", name: "Berachain", nativeSymbol: "BERA", nativeName: "Berachain", rpcs: ["https://berachain-rpc.publicnode.com", "https://rpc.berachain.com"], blockscout: null },
  { id: "apechain", name: "ApeChain", nativeSymbol: "APE", nativeName: "ApeCoin", rpcs: ["https://rpc.apechain.com"], blockscout: "https://apechain.blockscout.com" },
  { id: "ronin", name: "Ronin", nativeSymbol: "RON", nativeName: "Ronin", rpcs: ["https://api.roninchain.com/rpc"], blockscout: null, batch: false },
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

/** Tokens del catálogo con saldo y, en minúsculas, los contratos que han respondido (también los que están a cero). */
async function curatedTokenBalances(cfg: EvmChainConfig, address: string): Promise<{ balances: TokenBalance[]; answered: Set<string> }> {
  const tokens = EVM_TOKENS[cfg.id] ?? [];
  const answered = new Set<string>();
  if (tokens.length === 0) return { balances: [], answered };
  const calls = tokens.map((tk) => ({ method: "eth_call", params: [{ to: tk.contract, data: balanceOfData(address) }, "latest"] }));
  const results = await withFallback(
    cfg.rpcs.map((url) => ({
      name: new URL(url).host,
      key: url,
      run: async () => {
        const chunks: (string | null)[] = [];
        for (let i = 0; i < calls.length; i += 10) {
          const chunk = calls.slice(i, i + 10);
          chunks.push(...(await (cfg.batch === false ? jsonRpcEach<string>(url, chunk) : jsonRpcBatch<string>(url, chunk))));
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
    answered.add(tk.contract.toLowerCase());
    const amount = unitsToNumber(raw.length > 66 ? `0x${raw.slice(2, 66)}` : raw, tk.decimals);
    if (amount > 0) {
      out.push({ symbol: tk.symbol, name: tk.name, amount, coingeckoId: tk.coingeckoId, contract: tk.contract, logoUrl: null, usdPrice: null });
    }
  });
  return { balances: out, answered };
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

/** Lo leído y, si una fuente no respondió, cuál y qué contratos se quedan sin leer por ello. */
interface SourceRead {
  balances: TokenBalance[];
  failed: { name: string; isUnread: (contract: string) => boolean } | null;
}

async function tokenBalances(cfg: EvmChainConfig, address: string): Promise<SourceRead> {
  const curated = EVM_TOKENS[cfg.id] ?? [];
  if (cfg.blockscout) {
    try {
      const json = await fetchJson(`${cfg.blockscout}/api/v2/addresses/${address}/token-balances`, { timeoutMs: 25_000 });
      const alias = cfg.nativeAlias?.toLowerCase();
      return { balances: parseBlockscoutTokenBalances(json, curated).filter((b) => b.contract?.toLowerCase() !== alias), failed: null };
    } catch {
      // Blockscout caído o lento: por RPC solo se ven los tokens del catálogo.
      const { balances, answered } = await curatedTokenBalances(cfg, address);
      return { balances, failed: { name: "Blockscout", isUnread: (contract) => !answered.has(contract.toLowerCase()) } };
    }
  }
  return { balances: (await curatedTokenBalances(cfg, address)).balances, failed: null };
}

async function companionBalances({ companion }: EvmChainConfig, address: string): Promise<SourceRead & { prices: Map<string, number> }> {
  const empty = { balances: [], prices: new Map<string, number>() };
  if (!companion) return { ...empty, failed: null };
  try {
    return { ...(await companion.read(address)), failed: null };
  } catch {
    return { ...empty, failed: { name: companion.name, isUnread: companion.owns } };
  }
}

const partialMessage = (source: string) =>
  tr(
    `${source} no responde: puede haber saldos sin leer o antiguos.`,
    `${source} isn’t responding: some balances may be missing or old.`,
  );

export function createEvmAdapter(cfg: EvmChainConfig): ChainAdapter {
  return {
    id: cfg.id,
    name: cfg.name,
    nativeSymbol: cfg.nativeSymbol,
    catalogOnly: cfg.blockscout === null,
    validate: validateEvmAddress,
    async fetchBalances(address) {
      const v = validateEvmAddress(address, currentLang());
      if (!v.ok) throw new ChainReadError(v.reason);
      const [wei, tokens, rate, companion] = await Promise.all([
        nativeBalanceWei(cfg, v.normalized),
        tokenBalances(cfg, v.normalized),
        blockscoutNativeRate(cfg, v.normalized),
        companionBalances(cfg, v.normalized),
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
      const priced = (b: TokenBalance) => ({ ...b, usdPrice: b.usdPrice ?? companion.prices.get(b.coingeckoId ?? "") ?? null });
      const balances = [...[native, ...tokens.balances].map(priced), ...companion.balances];
      const failed = [tokens.failed, companion.failed].filter((f) => f !== null);
      if (failed.length > 0) {
        throw new PartialReadError(partialMessage(failed.map((f) => f.name).join(", ")), balances, (contract) => failed.some((f) => f.isUnread(contract)));
      }
      return balances;
    },
  };
}

export const evmAdapters: ChainAdapter[] = EVM_CHAINS.map(createEvmAdapter);
