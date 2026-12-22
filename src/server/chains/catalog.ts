/**
 * Catálogo de redes admitidas. Datos puros (sin dependencias): lo comparten la validación,
 * los lectores, la interfaz y los textos públicos. El lector de cada red EVM está en `evm.ts`.
 */
import type { ChainFamily } from "./types";

export interface ChainMeta {
  id: string;
  name: string;
  nativeSymbol: string;
  family: ChainFamily;
  /** Color de marca para el icono. */
  color: string;
  /** Admite claves públicas extendidas (xpub/ypub/zpub). */
  supportsXpub: boolean;
  /** Plantilla de URL del explorador público para ver la dirección. */
  explorer: string;
}

export const CHAINS: readonly ChainMeta[] = [
  { id: "bitcoin", name: "Bitcoin", nativeSymbol: "BTC", family: "utxo", color: "#F7931A", supportsXpub: true, explorer: "https://mempool.space/address/{a}" },
  { id: "ethereum", name: "Ethereum", nativeSymbol: "ETH", family: "evm", color: "#627EEA", supportsXpub: false, explorer: "https://eth.blockscout.com/address/{a}" },
  { id: "arbitrum", name: "Arbitrum One", nativeSymbol: "ETH", family: "evm", color: "#28A0F0", supportsXpub: false, explorer: "https://arbitrum.blockscout.com/address/{a}" },
  { id: "optimism", name: "OP Mainnet", nativeSymbol: "ETH", family: "evm", color: "#FF0420", supportsXpub: false, explorer: "https://explorer.optimism.io/address/{a}" },
  { id: "base", name: "Base", nativeSymbol: "ETH", family: "evm", color: "#0052FF", supportsXpub: false, explorer: "https://base.blockscout.com/address/{a}" },
  { id: "polygon", name: "Polygon", nativeSymbol: "POL", family: "evm", color: "#8247E5", supportsXpub: false, explorer: "https://polygon.blockscout.com/address/{a}" },
  { id: "bsc", name: "BNB Chain", nativeSymbol: "BNB", family: "evm", color: "#F0B90B", supportsXpub: false, explorer: "https://bscscan.com/address/{a}" },
  // Con red EVM propia y moneda en el top 200 de CoinMarketCap (21 dic 2026), por orden de ranking, y después otras redes EVM muy usadas.
  { id: "hyperevm", name: "HyperEVM (Hyperliquid)", nativeSymbol: "HYPE", family: "evm", color: "#072723", supportsXpub: false, explorer: "https://hyperevmscan.io/address/{a}" },
  { id: "avalanche", name: "Avalanche C-Chain", nativeSymbol: "AVAX", family: "evm", color: "#E84142", supportsXpub: false, explorer: "https://snowtrace.io/address/{a}" },
  { id: "hedera", name: "Hedera", nativeSymbol: "HBAR", family: "evm", color: "#000000", supportsXpub: false, explorer: "https://hashscan.io/mainnet/account/{a}" },
  { id: "cronos", name: "Cronos", nativeSymbol: "CRO", family: "evm", color: "#002D74", supportsXpub: false, explorer: "https://explorer.cronos.com/address/{a}" },
  { id: "xlayer", name: "X Layer", nativeSymbol: "OKB", family: "evm", color: "#000000", supportsXpub: false, explorer: "https://www.oklink.com/xlayer/address/{a}" },
  { id: "memecore", name: "MemeCore", nativeSymbol: "M", family: "evm", color: "#8B5CF6", supportsXpub: false, explorer: "https://memecorescan.io/address/{a}" },
  { id: "etc", name: "Ethereum Classic", nativeSymbol: "ETC", family: "evm", color: "#328332", supportsXpub: false, explorer: "https://etc.blockscout.com/address/{a}" },
  { id: "gatechain", name: "GateChain", nativeSymbol: "GT", family: "evm", color: "#0068FF", supportsXpub: false, explorer: "https://www.gatescan.org/address/{a}" },
  { id: "mantle", name: "Mantle", nativeSymbol: "MNT", family: "evm", color: "#000000", supportsXpub: false, explorer: "https://mantlescan.xyz/address/{a}" },
  { id: "xdc", name: "XDC Network", nativeSymbol: "XDC", family: "evm", color: "#1F4CED", supportsXpub: false, explorer: "https://xdcscan.com/address/{a}" },
  { id: "injective", name: "Injective", nativeSymbol: "INJ", family: "evm", color: "#0A0E1A", supportsXpub: false, explorer: "https://blockscout.injective.network/address/{a}" },
  { id: "vechain", name: "VeChain", nativeSymbol: "VET", family: "evm", color: "#15BDFF", supportsXpub: false, explorer: "https://explore.vechain.org/accounts/{a}" },
  { id: "filecoin", name: "Filecoin EVM", nativeSymbol: "FIL", family: "evm", color: "#0090FF", supportsXpub: false, explorer: "https://filecoin.blockscout.com/address/{a}" },
  { id: "bttc", name: "BitTorrent Chain", nativeSymbol: "BTT", family: "evm", color: "#000000", supportsXpub: false, explorer: "https://bttcscan.com/address/{a}" },
  { id: "kcc", name: "KCC (KuCoin)", nativeSymbol: "KCS", family: "evm", color: "#0B1323", supportsXpub: false, explorer: "https://scan.kcc.io/address/{a}" },
  { id: "flare", name: "Flare", nativeSymbol: "FLR", family: "evm", color: "#E62058", supportsXpub: false, explorer: "https://flare-explorer.flare.network/address/{a}" },
  { id: "sei", name: "Sei", nativeSymbol: "SEI", family: "evm", color: "#9E1F19", supportsXpub: false, explorer: "https://seiscan.io/address/{a}" },
  { id: "etherlink", name: "Etherlink (Tezos)", nativeSymbol: "XTZ", family: "evm", color: "#38FF9C", supportsXpub: false, explorer: "https://explorer.etherlink.com/address/{a}" },
  { id: "monad", name: "Monad", nativeSymbol: "MON", family: "evm", color: "#836EF9", supportsXpub: false, explorer: "https://monadscan.com/address/{a}" },
  { id: "gnosis", name: "Gnosis Chain", nativeSymbol: "xDAI", family: "evm", color: "#04795B", supportsXpub: false, explorer: "https://gnosisscan.io/address/{a}" },
  { id: "kaia", name: "Kaia", nativeSymbol: "KAIA", family: "evm", color: "#BFF009", supportsXpub: false, explorer: "https://kaiascan.io/address/{a}" },
  { id: "conflux", name: "Conflux eSpace", nativeSymbol: "CFX", family: "evm", color: "#1E1E1E", supportsXpub: false, explorer: "https://evm.confluxscan.net/address/{a}" },
  { id: "immutable", name: "Immutable zkEVM", nativeSymbol: "IMX", family: "evm", color: "#000000", supportsXpub: false, explorer: "https://explorer.immutable.com/address/{a}" },
  { id: "plasma", name: "Plasma", nativeSymbol: "XPL", family: "evm", color: "#162F29", supportsXpub: false, explorer: "https://plasmascan.to/address/{a}" },
  { id: "iota", name: "IOTA EVM", nativeSymbol: "IOTA", family: "evm", color: "#FFFFFF", supportsXpub: false, explorer: "https://explorer.evm.iota.org/address/{a}" },
  { id: "sonic", name: "Sonic", nativeSymbol: "S", family: "evm", color: "#FFFFFF", supportsXpub: false, explorer: "https://sonicscan.org/address/{a}" },
  { id: "wemix", name: "WEMIX3.0", nativeSymbol: "WEMIX", family: "evm", color: "#FFFFFF", supportsXpub: false, explorer: "https://explorer.wemix.com/address/{a}" },
  { id: "zksync", name: "ZKsync Era", nativeSymbol: "ETH", family: "evm", color: "#FFFFFF", supportsXpub: false, explorer: "https://explorer.zksync.io/address/{a}" },
  { id: "chiliz", name: "Chiliz Chain", nativeSymbol: "CHZ", family: "evm", color: "#FF004A", supportsXpub: false, explorer: "https://chiliscan.com/address/{a}" },
  { id: "plume", name: "Plume", nativeSymbol: "PLUME", family: "evm", color: "#FF3D00", supportsXpub: false, explorer: "https://explorer.plume.org/address/{a}" },
  { id: "linea", name: "Linea", nativeSymbol: "ETH", family: "evm", color: "#121212", supportsXpub: false, explorer: "https://lineascan.build/address/{a}" },
  { id: "scroll", name: "Scroll", nativeSymbol: "ETH", family: "evm", color: "#FFEEDA", supportsXpub: false, explorer: "https://scrollscan.com/address/{a}" },
  { id: "unichain", name: "Unichain", nativeSymbol: "ETH", family: "evm", color: "#F50DB4", supportsXpub: false, explorer: "https://uniscan.xyz/address/{a}" },
  { id: "worldchain", name: "World Chain", nativeSymbol: "ETH", family: "evm", color: "#000000", supportsXpub: false, explorer: "https://worldscan.org/address/{a}" },
  { id: "megaeth", name: "MegaETH", nativeSymbol: "ETH", family: "evm", color: "#DFD9D9", supportsXpub: false, explorer: "https://megaeth.blockscout.com/address/{a}" },
  { id: "celo", name: "Celo", nativeSymbol: "CELO", family: "evm", color: "#FCFF52", supportsXpub: false, explorer: "https://celoscan.io/address/{a}" },
  { id: "berachain", name: "Berachain", nativeSymbol: "BERA", family: "evm", color: "#814625", supportsXpub: false, explorer: "https://berascan.com/address/{a}" },
  { id: "apechain", name: "ApeChain", nativeSymbol: "APE", family: "evm", color: "#0054FA", supportsXpub: false, explorer: "https://apescan.io/address/{a}" },
  { id: "ronin", name: "Ronin", nativeSymbol: "RON", family: "evm", color: "#1273EA", supportsXpub: false, explorer: "https://app.roninchain.com/address/{a}" },
  { id: "solana", name: "Solana", nativeSymbol: "SOL", family: "solana", color: "#9945FF", supportsXpub: false, explorer: "https://solscan.io/account/{a}" },
  { id: "litecoin", name: "Litecoin", nativeSymbol: "LTC", family: "utxo", color: "#345D9D", supportsXpub: false, explorer: "https://litecoinspace.org/address/{a}" },
  { id: "dogecoin", name: "Dogecoin", nativeSymbol: "DOGE", family: "utxo", color: "#C2A633", supportsXpub: false, explorer: "https://blockchair.com/dogecoin/address/{a}" },
  { id: "xrp", name: "XRP Ledger", nativeSymbol: "XRP", family: "xrp", color: "#3A87F5", supportsXpub: false, explorer: "https://livenet.xrpl.org/accounts/{a}" },
  { id: "tron", name: "Tron", nativeSymbol: "TRX", family: "tron", color: "#EF0027", supportsXpub: false, explorer: "https://tronscan.org/#/address/{a}" },
];

export const CHAIN_IDS = CHAINS.map((c) => c.id);
export const EVM_CHAIN_IDS = CHAINS.filter((c) => c.family === "evm").map((c) => c.id);

export function getChainMeta(id: string): ChainMeta | undefined {
  return CHAINS.find((c) => c.id === id);
}
