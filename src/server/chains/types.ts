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
  /** Cantidad ya dividida por los decimales del token. Negativa solo si es una deuda (se resta del total). */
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

/** Nombres que se GUARDAN para los saldos del exchange de Hyperliquid: dicen dónde está el dinero. */
export const HYPERCORE_NAMES = {
  spot: "En el exchange (HyperCore)",
  perps: "En perpetuos (HyperCore)",
  vaults: "En vaults (HyperCore)",
  staking: "En staking (HyperCore)",
  loan: "Préstamo (HyperCore)",
} as const;

/** Traducción al inglés de los nombres guardados que son texto nuestro. */
export const STORED_NAMES_EN: Readonly<Record<string, string>> = {
  [UNLISTED_SPL_NAME]: "Unlisted SPL token",
  [HYPERCORE_NAMES.spot]: "On the exchange (HyperCore)",
  [HYPERCORE_NAMES.perps]: "In perpetuals (HyperCore)",
  [HYPERCORE_NAMES.vaults]: "In vaults (HyperCore)",
  [HYPERCORE_NAMES.staking]: "Staked (HyperCore)",
  [HYPERCORE_NAMES.loan]: "Loan (HyperCore)",
};

export type ChainFamily = "utxo" | "evm" | "solana" | "xrp" | "tron";

export interface ChainAdapter {
  id: string;
  name: string;
  nativeSymbol: string;
  /** La red no tiene una fuente que liste los tokens de una dirección: solo se leen los del catálogo. */
  catalogOnly?: boolean;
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

/**
 * Faltó una de las fuentes de la red. Lo leído vale; lo que dependía de esa fuente no se sabe, así
 * que quien guarda los saldos conserva el anterior (con su aviso) en vez de darlo por cero.
 */
export class PartialReadError extends ChainReadError {
  constructor(
    message: string,
    public readonly balances: TokenBalance[],
    /** ¿Se ha quedado sin leer el saldo de este contrato? La moneda nativa siempre se lee. */
    public readonly isUnread: (contract: string) => boolean,
  ) {
    super(message);
    this.name = "PartialReadError";
  }
}
