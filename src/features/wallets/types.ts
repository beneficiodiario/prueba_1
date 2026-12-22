/** Tipos serializables compartidos entre servidor y cliente del módulo de carteras. */

export const WALLET_SOURCES = ["ledger", "trezor", "metamask", "phantom", "other"] as const;
export type WalletSource = (typeof WALLET_SOURCES)[number];

/** Valor especial de `chain` para añadir una dirección 0x… en todas las redes EVM con saldo. */
export const ALL_EVM = "evm-all";

export interface WalletBalanceView {
  id: string;
  symbol: string;
  name: string;
  amount: number;
  contract: string | null;
  logoUrl: string | null;
  native: boolean;
  /** Precio unitario en la moneda base (null si no se conoce). */
  unitPrice: number | null;
  valueCents: number | null;
}

export interface WalletView {
  id: string;
  chain: string;
  chainName: string;
  nativeSymbol: string;
  address: string;
  kind: "address" | "xpub";
  label: string;
  source: string;
  lastSyncedAt: number | null;
  lastError: string | null;
  createdAt: number;
  /** Suma de los saldos con precio; null si hay saldo pero ningún precio disponible. */
  valueCents: number | null;
  /** Moneda nativa + tokens con precio o del catálogo, de mayor a menor valor. */
  balances: WalletBalanceView[];
  /** Tokens sin precio conocido (posible spam o poco líquidos), ocultos por defecto. */
  unpricedBalances: WalletBalanceView[];
  /** En esta red solo se leen los tokens más conocidos: puede haber otros que no se ven. */
  catalogOnly: boolean;
}

export interface WalletsOverview {
  currency: string;
  totalCents: number;
  asOf: number;
  /** false si el proveedor de precios no respondió (los importes pueden estar incompletos). */
  pricesAvailable: boolean;
  wallets: WalletView[];
}

export interface WalletsSummary {
  totalCents: number;
  wallets: { id: string; label: string; chain: string; valueCents: number | null; lastSyncedAt: number | null }[];
  asOf: number;
  /** true si el total puede no ser fiable o actual (falta un precio, falló una lectura o el saldo es antiguo). */
  stale: boolean;
  /** true solo si hay un problema real (precio no disponible, lectura fallida, wallet sin leer); no por antigüedad. */
  needsAttention?: boolean;
}

export interface AddWalletResponse {
  overview: WalletsOverview;
  /** Ids de las wallets creadas. */
  added: string[];
  /** Redes EVM revisadas sin saldo (solo con "todas las redes EVM"). */
  skipped: string[];
  /** Redes EVM que no se pudieron leer. */
  failed: string[];
}
