/**
 * Wallets en modo SOLO LECTURA. Únicamente se guardan datos públicos
 * (dirección o clave pública extendida xpub). Nunca claves privadas ni semillas:
 * la aplicación no puede mover fondos.
 */
export interface Wallet {
  id: string;
  userId: string;
  /** Red: "bitcoin", "ethereum", "solana", "polygon"… */
  chain: string;
  /** Dirección pública o xpub/ypub/zpub. */
  address: string;
  label: string;
  /** Origen declarado por el usuario: "ledger", "trezor", "metamask", "exchange", "other". */
  source: string;
  lastSyncedAt: number | null;
  lastError: string | null;
  createdAt: number;
}

/** Último saldo conocido de cada token de una wallet. */
export interface WalletBalance {
  id: string;
  walletId: string;
  userId: string;
  symbol: string;
  name: string;
  /** Cantidad en unidades enteras del token (ya dividida por sus decimales). */
  amount: number;
  /** Id de CoinGecko para valorar el saldo (null si no se conoce el precio). */
  coingeckoId: string | null;
  /** Dirección del contrato para tokens (null en la moneda nativa). */
  contract: string | null;
  logoUrl: string | null;
  /**
   * Precio unitario en USD que dio la propia fuente al sincronizar (Blockscout), ya filtrado
   * contra spam. Respaldo para valorar tokens sin id de CoinGecko o si el mercado no responde.
   */
  usdPrice: number | null;
  updatedAt: number;
}
