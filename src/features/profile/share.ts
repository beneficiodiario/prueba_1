/** Qué datos enseña cada persona en su perfil público. Módulo puro (servidor y cliente). */
import { ASSET_KINDS } from "@/features/investments/types";
import type { MoneyAccount, Wallet } from "@/lib/db/schema";
import type { AssetKind, OpSide } from "@/lib/db/schema/investments";
import type { LedgerRow } from "@/features/accounts/ledger-rows";

/** Los movimientos que no están en ninguna cuenta se comparten como si fueran una más, con este id. */
export const LOOSE_ACCOUNT_ID = "sin-cuenta";
export const MAX_SHARED_ACCOUNTS = 40;
export const MAX_SHARED_WALLETS = 150;
/** Perfiles de cuando las wallets se encendían en bloque: vale por todas hasta que toque alguna. */
const ALL_WALLETS = "todas";

/** Los que se pueden enseñar. Una opción no: su nombre lleva el precio de ejercicio y, vendida, su valor resta. */
export const SHAREABLE_KINDS = ASSET_KINDS.filter((kind) => kind !== "option");
/** Los que había cuando las inversiones se encendían en bloque. Los de después nacen apagados. */
const BLOCK_KINDS: readonly AssetKind[] = ["crypto", "stock", "etf", "fund", "commodity", "custom"];

/** Lo que ha elegido enseñar. Todo apagado mientras no diga lo contrario. */
export interface ShareSettings {
  /** Ids de sus cuentas (y `LOOSE_ACCOUNT_ID`). */
  accounts: string[];
  /** Enseñar también el comercio o concepto de cada movimiento. */
  concepts: boolean;
  /** Tipos de inversión. Lo que añada después de un tipo encendido también se ve. */
  investments: AssetKind[];
  /** Compras y ventas de esos tipos, además de lo que tiene. */
  operations: boolean;
  /** Ids de sus wallets. */
  wallets: string[];
}

export const NOTHING_SHARED: Readonly<ShareSettings> = { accounts: [], concepts: false, investments: [], operations: false, wallets: [] };

const idList = (raw: unknown, max: number): string[] =>
  Array.isArray(raw) ? [...new Set(raw.filter((id): id is string => typeof id === "string" && id !== ""))].slice(0, max) : [];

/** Interpreta lo guardado: lo que no se entienda queda apagado. */
export function parseShareSettings(raw: unknown): ShareSettings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const kinds = idList(r.investments, ASSET_KINDS.length);
  return {
    accounts: idList(r.accounts, MAX_SHARED_ACCOUNTS),
    concepts: r.concepts === true,
    // `true`: de cuando las inversiones y las wallets se encendían en bloque.
    investments: SHAREABLE_KINDS.filter((kind) => (r.investments === true ? BLOCK_KINDS : kinds).includes(kind)),
    operations: r.operations === true,
    wallets: r.wallets === true ? [ALL_WALLETS] : idList(r.wallets, MAX_SHARED_WALLETS),
  };
}

/** Lo que cambia al tocar un interruptor. Solo eso: una pestaña vieja no vuelve a encender lo que se apagó en otra. */
export interface ShareChange {
  /** Id de cuenta → enseñarla o no. */
  accounts?: Record<string, boolean>;
  concepts?: boolean;
  investments?: Partial<Record<AssetKind, boolean>>;
  operations?: boolean;
  /** Id de wallet → enseñarla o no. */
  wallets?: Record<string, boolean>;
}

function toggled<T extends string>(on: readonly T[], changes: Partial<Record<T, boolean>>): T[] {
  const kept = on.filter((id) => changes[id] !== false);
  const added = (Object.keys(changes) as T[]).filter((id) => changes[id] && !kept.includes(id));
  return [...kept, ...added];
}

export function applyShareChange(share: ShareSettings, { accounts = {}, investments = {}, wallets = {}, ...flags }: ShareChange): ShareSettings {
  return {
    ...share,
    ...flags,
    accounts: toggled(share.accounts, accounts),
    investments: toggled(share.investments, investments),
    wallets: toggled(share.wallets, wallets),
  };
}

export const sharesSomething = (s: ShareSettings): boolean => s.accounts.length + s.investments.length + s.wallets.length > 0;
export const sharesWallet = ({ wallets }: Pick<ShareSettings, "wallets">, id: string): boolean => wallets.includes(id) || wallets.includes(ALL_WALLETS);

/** Lo que tiene para elegir en su pantalla de perfil. */
export interface Shareable {
  accounts: Pick<MoneyAccount, "id" | "name" | "kind" | "color">[];
  looseMovements: boolean;
  /** Tipos de los que tiene algo. */
  investments: AssetKind[];
  wallets: Pick<Wallet, "id" | "label" | "chain" | "address">[];
}

// ───────────────────────── Lo que ve quien NO tiene cuenta: solo nombres ─────────────────────────

/**
 * Ni un número: ni importes, ni unidades, ni porcentajes, ni cuántos hay. Las listas van por orden
 * alfabético, porque el orden por valor ya diría qué pesa más.
 */
export interface SharedOutline {
  accounts: (Pick<MoneyAccount, "name" | "kind" | "color"> & { categories: string[] })[];
  assets: { name: string; symbol: string; kind: AssetKind; logoUrl: string | null }[];
  tokens: { name: string; symbol: string; logoUrl: string | null }[];
}

// ───────────────────────── Lo que ve quien tiene cuenta: solo lectura ─────────────────────────

export interface SharedAccount extends Pick<MoneyAccount, "name" | "kind" | "color" | "currency"> {
  /** Clave para su página: no es el id de la cuenta. */
  id: string;
  /** null en los movimientos sin cuenta: no hay saldo que enseñar. */
  balanceCents: number | null;
  /** Repartida por porcentajes con otras personas: las cifras son solo su parte y los movimientos no se enseñan. */
  split: boolean;
  /** Del mes más antiguo al actual ("YYYY-MM"). */
  months: { month: string; incomeCents: number; expenseCents: number }[];
  /** En qué ha gastado en esos meses, de más a menos. */
  categories: { name: string; icon: string; color: string; cents: number }[];
  /** Del más reciente al más antiguo. */
  rows: LedgerRow[];
  /** Apuntes que hay en total (pueden ser más que `rows`). */
  total: number;
}

export interface SharedPosition {
  name: string;
  symbol: string;
  kind: AssetKind;
  logoUrl: string | null;
  /** null si no se cuenta en unidades (lo que se presta y los planes sin valor liquidativo). */
  units: number | null;
  /** Precio actual en `quoteCurrency`; null si no se conoce. */
  price: number | null;
  quoteCurrency: string;
  valueCents: number;
  pnlCents: number;
  pnlRatio: number | null;
  /** Peso en lo que comparte (0–1), nunca en toda la cartera: de ahí saldría lo que no enseña. */
  weight: number;
}

export interface SharedOperation {
  side: OpSide;
  date: string;
  asset: string;
  symbol: string;
  units: number;
  unitPrice: number;
  amountCents: number;
  currency: string;
}

export interface SharedInvestments {
  valueCents: number;
  investedCents: number;
  pnlCents: number;
  pnlRatio: number | null;
  positions: SharedPosition[];
  /** null si no las comparte. */
  operations: SharedOperation[] | null;
}

/** Un activo sumado en todas sus wallets: ni direcciones, ni nombres de wallet, ni cantidades exactas. */
export interface SharedToken {
  name: string;
  symbol: string;
  logoUrl: string | null;
  amount: number;
  /** null si ahora no se conoce su precio. */
  valueCents: number | null;
  /** Redes en las que lo tiene. */
  chains: string[];
}

export interface SharedNumbers {
  /** Moneda de quien comparte. */
  currency: string;
  /** Suma de lo que comparte (sin los movimientos sin cuenta, que no tienen saldo). */
  totalCents: number;
  accounts: SharedAccount[];
  investments: SharedInvestments | null;
  wallets: { totalCents: number; tokens: SharedToken[] } | null;
  asOf: number;
  /** Falta algún precio o cambio de moneda: las cifras pueden no estar al día. */
  stale: boolean;
}

/** ¿Hay algo que ver? Lo elegido puede haberse quedado vacío (una cuenta que se borró). */
export const hasSharedData = ({ accounts, investments, wallets }: SharedNumbers): boolean =>
  accounts.length > 0 || !!investments?.positions.length || !!investments?.operations?.length || !!wallets?.tokens.length;

/** Los números sin los movimientos, que solo se mandan al abrir cada cuenta. */
export interface SharedOverview extends Omit<SharedNumbers, "accounts"> {
  accounts: Pick<SharedAccount, "id" | "name" | "kind" | "color" | "currency" | "balanceCents" | "split" | "months">[];
}

export function toOverview({ accounts, ...numbers }: SharedNumbers): SharedOverview {
  return {
    ...numbers,
    accounts: accounts.map(({ id, name, kind, color, currency, balanceCents, split, months }) => ({ id, name, kind, color, currency, balanceCents, split, months })),
  };
}

/** Meses de ingresos y gastos que se enseñan de cada cuenta. */
export const SHARED_MONTHS = 6;

/**
 * Redondea a 4 cifras significativas. Con el saldo exacto de una wallet cualquiera podría buscarlo
 * en la cadena y dar con su dirección; así no se puede.
 */
export function roundForSharing(value: number): number {
  return value === 0 || !Number.isFinite(value) ? 0 : Number(value.toPrecision(4));
}

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);

/** De los números, los nombres. Copia campo a campo: un dato nuevo no se cuela aquí por descuido. */
export function toOutline(numbers: SharedNumbers): SharedOutline {
  return {
    accounts: numbers.accounts.map(({ name, kind, color, categories }) => ({
      name,
      kind,
      color,
      categories: categories.map((c) => c.name).sort((a, b) => a.localeCompare(b)),
    })),
    assets: (numbers.investments?.positions ?? []).map(({ name, symbol, kind, logoUrl }) => ({ name, symbol, kind, logoUrl })).sort(byName),
    tokens: (numbers.wallets?.tokens ?? []).map(({ name, symbol, logoUrl }) => ({ name, symbol, logoUrl })).sort(byName),
  };
}
