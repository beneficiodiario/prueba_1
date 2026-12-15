/**
 * Contrato común de los lectores de cadenas (modo SOLO LECTURA).
 * Ningún adaptador firma, construye transacciones ni maneja claves privadas:
 * solo consultan datos públicos de la cadena a partir de una dirección o xpub.
 */

export type ValidateResult =
  | { ok: true; normalized: string; kind: "address" | "xpub" }
  | { ok: false; reason: string };

export interface TokenBalance {
  symbol: string;
  name: string;
  /** Cantidad ya dividida por los decimales del token. */
  amount: number;
  /** Id de CoinGecko para valorar (null si no se conoce). */
  coingeckoId: string | null;
  /** Contrato o mint del token (null para la moneda nativa). */
  contract: string | null;
  logoUrl: string | null;
  /** Precio en USD que ofrece la propia fuente (si es fiable); se usa cuando no hay coingeckoId o falla el mercado. */
  usdPrice?: number | null;
}

/** Nombre que se GUARDA para un token de Solana sin catalogar; se traduce al mostrarlo. */
export const UNLISTED_SPL_NAME = "Token SPL sin catalogar";

export type ChainFamily = "utxo" | "evm" | "solana" | "xrp" | "tron";

export interface ChainAdapter {
  id: string;
  name: string;
  nativeSymbol: string;
  validate(input: string): ValidateResult;
  fetchBalances(address: string): Promise<TokenBalance[]>;
}

/** Error de lectura con mensaje apto para mostrar al usuario (ya en su idioma: `tr`). */
export class ChainReadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ChainReadError";
  }
}
