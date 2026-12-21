import "server-only";
import { evmAdapters } from "./evm";
import { hederaAdapter } from "./hedera";
import { solanaAdapter } from "./solana";
import { bitcoinAdapter, dogecoinAdapter, litecoinAdapter } from "./utxo";
import { tronAdapter, xrpAdapter } from "./xrp-tron";
import type { ChainAdapter } from "./types";

/**
 * Registro de lectores de cadena en modo SOLO LECTURA. Ningún adaptador expone
 * métodos de escritura: no hay firma, ni construcción de transacciones, ni claves privadas.
 */
const ADAPTERS: ChainAdapter[] = [bitcoinAdapter, ...evmAdapters, hederaAdapter, solanaAdapter, litecoinAdapter, dogecoinAdapter, xrpAdapter, tronAdapter];
const BY_ID = new Map(ADAPTERS.map((a) => [a.id, a]));

export function getAdapter(chain: string): ChainAdapter | undefined {
  return BY_ID.get(chain);
}

export function listAdapters(): ChainAdapter[] {
  return [...ADAPTERS];
}

export * from "./types";
export { CHAINS, CHAIN_IDS, EVM_CHAIN_IDS, getChainMeta, detectChains, validateForChain, type ChainMeta } from "./validate";
export { detectSecret, SECRET_WARNING, type SecretDetection } from "./secrets";
