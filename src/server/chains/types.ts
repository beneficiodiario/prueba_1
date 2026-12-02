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

export type ChainFamily = "utxo" | "evm" | "solana" | "xrp" | "tron";

export interface ChainAdapter {
  id: string;
  name: string;
  nativeSymbol: string;
  validate(input: string): ValidateResult;
  fetchBalances(address: string): Promise<TokenBalance[]>;
}

/** Error de lectura con mensaje en español apto para mostrar al usuario. */
export class ChainReadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ChainReadError";
  }
}
