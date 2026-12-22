import "server-only";
import { z } from "zod";
import { assertCanAddWallet } from "@/features/plans/limits";
import { LockTimeoutError, kv, newId, tables, withUserLock, type KVOp } from "@/lib/db";
import type { Wallet, WalletBalance } from "@/lib/db/schema";
import { toCents } from "@/lib/money";
import { ApiError, parseOrThrow } from "@/server/api";
import {
  ChainReadError,
  EVM_CHAIN_IDS,
  PartialReadError,
  STORED_NAMES_EN,
  detectSecret,
  getAdapter,
  getChainMeta,
  validateForChain,
  type TokenBalance,
} from "@/server/chains";
import { getFxRate, getQuotes, refKey, type Quote } from "@/server/market";
import { currentLang, tr } from "@/server/i18n";
import { rateLimit } from "@/server/rate-limit";
import { STALE_MS } from "./constants";
import {
  WALLET_SOURCES,
  type AddWalletResponse,
  type WalletBalanceView,
  type WalletView,
  type WalletsOverview,
  type WalletsSummary,
} from "./types";

/**
 * Servicio de carteras en modo SOLO LECTURA. Solo maneja direcciones públicas y
 * claves públicas extendidas; cualquier material secreto se rechaza antes de
 * tocar la base de datos o la red, y nunca se registra.
 *
 * Datos en Redis (por usuario): `tables.wallets` (una fila por wallet) y
 * `tables.walletBalances` (último saldo completo de cada token; cada fila lleva su
 * `walletId`). Las lecturas cargan cada tabla una sola vez y calculan en memoria.
 * Las comprobaciones de unicidad y los reemplazos de saldos se hacen dentro de
 * `withUserLock(userId, "carteras")`; las llamadas a las cadenas, siempre fuera.
 */

/** Una sola dirección 0x… puede ocupar más de 40 (una por red EVM con saldo). */
export const MAX_WALLETS_PER_USER = 150;
/** Una cartera se considera desactualizada a partir de este tiempo. */
export const STALE_AFTER_MS = STALE_MS;
const SUMMARY_STALE_MS = 30 * 60_000;

/**
 * Presupuestos de tiempo (las rutas que hablan con cadenas tienen `maxDuration = 60`):
 *  - una lectura de cadena se corta a los 45 s (el escaneo de una xpub ya se rinde a los 45 s);
 *  - esperar el cerrojo para guardar, como mucho 4 s (quien lo tiene solo hace 2-3 órdenes);
 *  - los precios, como mucho 8 s (si no, se muestra sin precio y se marca);
 *  45 + 4 + 8 + ~2 s de sesión/ajustes/Redis < 60 s.
 */
export const CHAIN_READ_TIMEOUT_MS = 45_000;
/** "Todas las redes EVM": se consultan a la vez y se queda lo que haya respondido en este tiempo. */
export const EVM_FANOUT_BUDGET_MS = 35_000;
/** Tiempo total por defecto de `syncStaleWallets` (también cuando corre en `after()` del panel). */
export const SYNC_STALE_BUDGET_MS = 40_000;
/** La sincronización automática (panel de inicio) corre como mucho una vez en esta ventana por usuario. */
export const AUTO_SYNC_EVERY_MS = 5 * 60_000;
const PRICE_TIMEOUT_MS = 8_000;
const LOCK_WAIT_MS = 4_000;
/** Por debajo de este margen no se empieza otra lectura dentro de `syncStaleWallets`. */
const MIN_READ_WINDOW_MS = 3_000;
const LOCK_SCOPE = "carteras";

const readTimeoutMessage = () =>
  tr(
    "La red ha tardado demasiado en responder. Mostramos el último saldo completo; inténtalo de nuevo más tarde.",
    "The network took too long to respond. We’re showing the last complete balance; try again later.",
  );

const labelSchema = z
  .string({ error: () => tr("Escribe un nombre.", "Enter a name.") })
  .trim()
  .min(1, { error: () => tr("Escribe un nombre.", "Enter a name.") })
  .max(40, { error: () => tr("Máximo 40 caracteres.", "40 characters at most.") });

const addSchema = z.object({
  chain: z.string({ error: () => tr("Elige una red.", "Choose a network.") }).min(1, { error: () => tr("Elige una red.", "Choose a network.") }).max(20),
  address: z.string({ error: () => tr("Pega una dirección pública.", "Paste a public address.") }).max(200, { error: () => tr("Es demasiado largo para ser una dirección.", "That’s too long to be an address.") }),
  label: z.string().trim().max(40, { error: () => tr("Máximo 40 caracteres.", "40 characters at most.") }).optional(),
  source: z.enum(WALLET_SOURCES, { error: () => tr("Elige de dónde viene la wallet.", "Choose which app the wallet comes from.") }).default("other"),
});
export type AddWalletInput = z.input<typeof addSchema>;

export type SyncResult = { ok: boolean; error?: string };

/** Bloquea material secreto ANTES de cualquier otra validación (y sin repetirlo en el error). */
function assertNoSecret(value: unknown, field: "address" | "label" = "address"): void {
  if (typeof value !== "string") return;
  const secret = detectSecret(value, currentLang());
  if (secret) throw new ApiError(400, secret.message, { [field]: secret.message });
}

function assertNoSecretInput(input: unknown): void {
  const i = input as { address?: unknown; label?: unknown } | null;
  assertNoSecret(i?.address, "address");
  assertNoSecret(i?.label, "label");
}

/**
 * Traduce cualquier fallo inesperado a un ApiError genérico y registra SOLO el tipo de
 * error (nunca el mensaje): así ninguna dirección, xpub o nombre acaba en los logs.
 */
async function withoutLeaks<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (error instanceof LockTimeoutError) throw new ApiError(409, tr(error.message, "Another operation is in progress. Try again in a few seconds."));
    console.error("[wallets] fallo al guardar", error instanceof Error ? error.name : "error");
    throw new ApiError(500, tr("No hemos podido guardar la wallet. Inténtalo de nuevo.", "We couldn’t save the wallet. Please try again."));
  }
}

function lock<T>(userId: string, fn: () => Promise<T>): Promise<T> {
  return withUserLock(userId, LOCK_SCOPE, fn, { waitMs: LOCK_WAIT_MS, ttlMs: 30_000 });
}

function sourceLabel(source: string): string {
  return { ledger: "Ledger", trezor: "Trezor", metamask: "MetaMask", phantom: "Phantom" }[source] ?? "";
}

function defaultLabel(source: string, chainName: string): string {
  const s = sourceLabel(source);
  return s ? `${s} · ${chainName}` : chainName;
}

function isEvm(chain: string): boolean {
  return getChainMeta(chain)?.family === "evm";
}

/** Misma wallet = misma red y misma dirección (en EVM sin distinguir mayúsculas). */
function sameWallet(w: Pick<Wallet, "chain" | "address">, chain: string, address: string): boolean {
  if (w.chain !== chain) return false;
  return isEvm(chain) ? w.address.toLowerCase() === address.toLowerCase() : w.address === address;
}

/** createdAt estrictamente creciente: el orden de la lista no depende de dos altas en el mismo milisegundo. */
function nextCreatedAt(existing: Wallet[], now: number): number {
  return existing.reduce((max, w) => Math.max(max, w.createdAt + 1), now);
}

function sortWallets(wallets: Wallet[]): Wallet[] {
  return [...wallets].sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
}

async function getOwnedWallet(userId: string, walletId: string): Promise<Wallet> {
  const wallet = typeof walletId === "string" && walletId.length <= 100 ? await tables.wallets.get(userId, walletId) : null;
  if (!wallet) throw new ApiError(404, tr("No encontramos esa wallet.", "We couldn’t find that wallet."));
  return wallet;
}

/* ------------------------------------------------------------------ */
/* Lectura de cadenas (fuera de cualquier cerrojo)                     */
/* ------------------------------------------------------------------ */

/** Se acabó el tiempo concedido a una lectura. */
class DeadlineError extends Error {
  constructor() {
    super("deadline");
    this.name = "DeadlineError";
  }
}

/** Corta la espera a los `ms`; la promesa original sigue sola y su resultado tardío se descarta. */
function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new DeadlineError()), Math.max(0, ms));
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

function errorMessage(error: unknown): string {
  if (error instanceof DeadlineError) return readTimeoutMessage();
  if (error instanceof ChainReadError || error instanceof ApiError) return error.message;
  return tr("No hemos podido leer el saldo. Inténtalo de nuevo en unos minutos.", "We couldn’t read the balance. Try again in a few minutes.");
}

function fetchChain(chain: string, address: string, timeoutMs: number): Promise<TokenBalance[]> {
  const adapter = getAdapter(chain);
  if (!adapter) return Promise.reject(new ChainReadError(tr("Esta red ya no está soportada.", "This network is no longer supported.")));
  return withTimeout(adapter.fetchBalances(address), timeoutMs);
}

/* ------------------------------------------------------------------ */
/* Saldos guardados                                                    */
/* ------------------------------------------------------------------ */

/**
 * Filas de saldo con id estable por token (`<walletId>:<contrato|native>`): una nueva
 * lectura sobrescribe la misma fila y solo se escribe lo que ha cambiado.
 */
function balanceRows(wallet: Pick<Wallet, "id" | "userId">, balances: TokenBalance[], now: number): WalletBalance[] {
  const seen = new Set<string>();
  const rows: WalletBalance[] = [];
  for (const b of balances) {
    if (!Number.isFinite(b.amount)) continue;
    let id = `${wallet.id}:${b.contract ? b.contract.toLowerCase().slice(0, 100) : "native"}`;
    for (let n = 2; seen.has(id); n++) id = `${wallet.id}:${b.contract ? b.contract.toLowerCase().slice(0, 100) : "native"}:${n}`;
    seen.add(id);
    rows.push({
      id,
      walletId: wallet.id,
      userId: wallet.userId,
      symbol: b.symbol.slice(0, 32),
      name: b.name.slice(0, 80),
      amount: b.amount,
      coingeckoId: b.coingeckoId,
      contract: b.contract,
      logoUrl: b.logoUrl,
      usdPrice: typeof b.usdPrice === "number" && Number.isFinite(b.usdPrice) ? b.usdPrice : null,
      updatedAt: now,
    });
  }
  return rows;
}

/** Igualdad ignorando `updatedAt` (que pasa a significar "último cambio de este saldo"). */
function sameBalance(a: WalletBalance, b: WalletBalance): boolean {
  return (
    a.walletId === b.walletId &&
    a.symbol === b.symbol &&
    a.name === b.name &&
    a.amount === b.amount &&
    a.coingeckoId === b.coingeckoId &&
    a.contract === b.contract &&
    a.logoUrl === b.logoUrl &&
    a.usdPrice === b.usdPrice
  );
}

/**
 * Operaciones que sustituyen los saldos de una wallet: borra las filas que ya no están,
 * escribe las nuevas o cambiadas y no toca las idénticas.
 */
function replaceBalanceOps(userId: string, walletId: string, current: WalletBalance[], next: WalletBalance[]): KVOp[] {
  const old = new Map(current.filter((b) => b.walletId === walletId).map((b) => [b.id, b]));
  const ops: KVOp[] = [];
  const keep = new Set(next.map((b) => b.id));
  for (const id of old.keys()) if (!keep.has(id)) ops.push(tables.walletBalances.deleteOp(userId, id));
  for (const row of next) {
    const prev = old.get(row.id);
    if (!prev || !sameBalance(prev, row)) ops.push(tables.walletBalances.putOp(userId, row));
  }
  return ops;
}

/**
 * Completa una lectura a medias con lo guardado: las filas que no se han podido leer se conservan y,
 * en las leídas, el logo y el precio de respaldo que solo daba la fuente caída.
 */
function mergePartial(previous: WalletBalance[], read: WalletBalance[], partial: PartialReadError): WalletBalance[] {
  const old = new Map(previous.map((b) => [b.id, b]));
  const readIds = new Set(read.map((b) => b.id));
  return [
    ...read.map((b) => ({ ...b, logoUrl: b.logoUrl ?? old.get(b.id)?.logoUrl ?? null, usdPrice: b.usdPrice ?? old.get(b.id)?.usdPrice ?? null })),
    ...previous.filter((b) => !readIds.has(b.id) && b.contract !== null && partial.isUnread(b.contract)),
  ];
}

/**
 * Guarda una lectura: saldos + `lastSyncedAt` en un único grupo atómico. Con `partial` es una lectura
 * a medias: queda el aviso y `lastSyncedAt` sigue marcando la última completa.
 * Devuelve false si la wallet se borró mientras se leía la cadena (no se resucita).
 */
async function storeBalances(userId: string, walletId: string, balances: TokenBalance[], now: number, partial: PartialReadError | null = null): Promise<boolean> {
  return lock(userId, async () => {
    const [wallet, current] = await Promise.all([tables.wallets.get(userId, walletId), tables.walletBalances.all(userId)]);
    if (!wallet) return false;
    const read = balanceRows(wallet, balances, now);
    const next = partial ? mergePartial(current.filter((b) => b.walletId === walletId), read, partial) : read;
    const ops = replaceBalanceOps(userId, walletId, current, next);
    ops.push(tables.wallets.putOp(userId, { ...wallet, lastSyncedAt: partial ? wallet.lastSyncedAt : now, lastError: partial?.message ?? null }));
    await kv.atomic(ops);
    return true;
  });
}

/** Anota el fallo de lectura sin tocar los saldos guardados. */
async function storeError(userId: string, walletId: string, message: string): Promise<void> {
  await lock(userId, async () => {
    const wallet = await tables.wallets.get(userId, walletId);
    if (wallet && wallet.lastError !== message) await tables.wallets.put(userId, { ...wallet, lastError: message });
  });
}

/* ------------------------------------------------------------------ */
/* Sincronización                                                      */
/* ------------------------------------------------------------------ */

type SyncOutcome = SyncResult & { cut?: boolean };

const inFlight = new Map<string, Promise<SyncOutcome>>();

/**
 * Lee la cadena (fuera del cerrojo) y sustituye los saldos guardados. Un fallo no los toca y una
 * lectura a medias solo actualiza lo que sí se ha leído. Nunca lanza.
 * `budgetCut`: si el corte por tiempo es del presupuesto del lote (no de la red), no se anota error.
 */
function runSync(wallet: Wallet, timeoutMs: number, budgetCut = false): Promise<SyncOutcome> {
  const running = inFlight.get(wallet.id);
  if (running) return running;
  const job = (async (): Promise<SyncOutcome> => {
    let balances: TokenBalance[];
    try {
      balances = await fetchChain(wallet.chain, wallet.address, timeoutMs);
    } catch (error) {
      if (budgetCut && error instanceof DeadlineError) return { ok: false, error: readTimeoutMessage(), cut: true };
      const message = errorMessage(error);
      const saved =
        error instanceof PartialReadError
          ? storeBalances(wallet.userId, wallet.id, error.balances, Date.now(), error)
          : storeError(wallet.userId, wallet.id, message);
      await saved.catch((e: unknown) => {
        console.error("[wallets] no se pudo anotar el fallo", e instanceof Error ? e.name : "error");
      });
      return { ok: false, error: message };
    }
    try {
      const stored = await storeBalances(wallet.userId, wallet.id, balances, Date.now());
      return stored ? { ok: true } : { ok: false, error: tr("Esta wallet ya no está en tu lista.", "This wallet is no longer in your list.") };
    } catch (error) {
      console.error("[wallets] no se pudo guardar el saldo", error instanceof Error ? error.name : "error");
      return { ok: false, error: tr("No hemos podido guardar el saldo. Inténtalo de nuevo.", "We couldn’t save the balance. Please try again.") };
    }
  })();
  inFlight.set(wallet.id, job);
  return job.finally(() => inFlight.delete(wallet.id));
}

/** Lee los saldos de la cadena y sustituye los guardados. Nunca lanza por un fallo del proveedor. */
export async function syncWallet(userId: string, walletId: string): Promise<SyncResult> {
  const wallet = await getOwnedWallet(userId, walletId);
  const { ok, error } = await runSync(wallet, CHAIN_READ_TIMEOUT_MS);
  return error === undefined ? { ok } : { ok, error };
}

export interface SyncStaleOptions {
  /** Tiempo total máximo (por defecto `SYNC_STALE_BUDGET_MS`). */
  budgetMs?: number;
  /**
   * true (por defecto): como mucho una vez cada `AUTO_SYNC_EVERY_MS` por usuario entre todas
   * las instancias (el panel lo lanza en `after()` en cada visita). La ruta de "actualizar
   * todo" pasa false: ya tiene su propio límite.
   */
  throttle?: boolean;
}

/**
 * Sincroniza las wallets cuya última lectura tenga más de `maxAgeMs` (de dos en dos),
 * sin pasarse del presupuesto de tiempo: lo que no da tiempo a leer se queda como estaba.
 */
export async function syncStaleWallets(
  userId: string,
  maxAgeMs: number = STALE_AFTER_MS,
  opts: SyncStaleOptions = {},
): Promise<{ synced: number; failed: number }> {
  const started = Date.now();
  const deadline = started + (opts.budgetMs ?? SYNC_STALE_BUDGET_MS);
  if (opts.throttle !== false) {
    const gate = await rateLimit(`wallets-auto-sync:${userId}`, { limit: 1, windowMs: AUTO_SYNC_EVERY_MS });
    if (!gate.ok) return { synced: 0, failed: 0 };
  }
  const list = sortWallets(await tables.wallets.all(userId));
  const stale = list.filter((w) => w.lastSyncedAt === null || started - w.lastSyncedAt >= maxAgeMs);
  let synced = 0;
  let failed = 0;
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(2, stale.length) }, async () => {
      while (next < stale.length) {
        const remaining = deadline - Date.now();
        if (remaining < MIN_READ_WINDOW_MS) return;
        const w = stale[next++];
        const r = await runSync(w, Math.min(CHAIN_READ_TIMEOUT_MS, remaining), remaining < CHAIN_READ_TIMEOUT_MS);
        if (r.ok) synced += 1;
        else if (!r.cut) failed += 1;
      }
    }),
  );
  return { synced, failed };
}

/* ------------------------------------------------------------------ */
/* Altas, cambios y bajas                                              */
/* ------------------------------------------------------------------ */

const tooManyWallets = () =>
  new ApiError(400, tr(`Puedes conectar hasta ${MAX_WALLETS_PER_USER} wallets.`, `You can connect up to ${MAX_WALLETS_PER_USER} wallets.`));

function assertCanAdd(existing: Wallet[], chain: string, chainName: string, address: string): void {
  const dup = existing.find((w) => sameWallet(w, chain, address));
  if (dup) {
    throw new ApiError(
      409,
      tr(`Ya tienes esta wallet de ${chainName} añadida como «${dup.label}».`, `You already have this ${chainName} wallet, added as “${dup.label}”.`),
      { address: tr("Ya está añadida.", "Already added.") },
    );
  }
  if (existing.length >= MAX_WALLETS_PER_USER) {
    throw tooManyWallets();
  }
}

export async function addWallet(userId: string, input: AddWalletInput | unknown): Promise<{ wallet: Wallet; sync: SyncResult }> {
  assertNoSecretInput(input);
  return withoutLeaks(() => addWalletUnsafe(userId, input));
}

async function addWalletUnsafe(userId: string, input: unknown): Promise<{ wallet: Wallet; sync: SyncResult }> {
  const data = parseOrThrow(addSchema, input);
  const meta = getChainMeta(data.chain);
  if (!meta) {
    const message = tr("Elige una red soportada.", "Choose a supported network.");
    throw new ApiError(400, message, { chain: message });
  }
  const valid = validateForChain(data.chain, data.address, currentLang());
  if (!valid.ok) throw new ApiError(400, valid.reason, { address: valid.reason });
  const address = valid.normalized;

  // Comprobación previa (sin cerrojo) para no consultar la cadena en vano; se repite dentro del cerrojo.
  assertCanAdd(await tables.wallets.all(userId), data.chain, meta.name, address);
  await assertCanAddWallet(userId, address);

  let balances: TokenBalance[] | null = null;
  let sync: SyncResult;
  try {
    balances = await fetchChain(data.chain, address, CHAIN_READ_TIMEOUT_MS);
    sync = { ok: true };
  } catch (error) {
    if (error instanceof PartialReadError) balances = error.balances;
    sync = { ok: false, error: errorMessage(error) };
  }

  const wallet = await lock(userId, async () => {
    const current = await tables.wallets.all(userId);
    assertCanAdd(current, data.chain, meta.name, address);
    await assertCanAddWallet(userId, address);
    const now = Date.now();
    const row: Wallet = {
      id: newId(),
      userId,
      chain: data.chain,
      address,
      label: data.label?.trim() || defaultLabel(data.source, meta.name),
      source: data.source,
      lastSyncedAt: sync.ok ? now : null,
      lastError: sync.ok ? null : (sync.error ?? null),
      createdAt: nextCreatedAt(current, now),
    };
    const ops: KVOp[] = [tables.wallets.putOp(userId, row)];
    if (balances) for (const b of balanceRows(row, balances, now)) ops.push(tables.walletBalances.putOp(userId, b));
    await kv.atomic(ops);
    return row;
  });
  return { wallet, sync };
}

function hasValue(balances: TokenBalance[]): boolean {
  return balances.some((b) => b.amount > 0 && (b.contract === null || b.coingeckoId !== null || (b.usdPrice ?? 0) > 0));
}

/**
 * Añade una dirección 0x… en todas las redes EVM donde tenga saldo. Si no tiene
 * saldo en ninguna, la añade en Ethereum para poder seguirla. Las redes que no
 * responden dentro de `EVM_FANOUT_BUDGET_MS` cuentan como fallidas.
 */
export async function addWalletAllEvm(
  userId: string,
  input: Omit<AddWalletInput, "chain"> | unknown,
): Promise<{ added: string[]; skipped: string[]; failed: string[] }> {
  assertNoSecretInput(input);
  return withoutLeaks(() => addWalletAllEvmUnsafe(userId, input));
}

async function addWalletAllEvmUnsafe(userId: string, input: unknown): Promise<{ added: string[]; skipped: string[]; failed: string[] }> {
  const data = parseOrThrow(addSchema.omit({ chain: true }), input);
  const valid = validateForChain("ethereum", data.address, currentLang());
  if (!valid.ok) throw new ApiError(400, valid.reason, { address: valid.reason });
  const address = valid.normalized;

  const before = await tables.wallets.all(userId);
  const already = new Set(before.filter((w) => EVM_CHAIN_IDS.includes(w.chain) && sameWallet(w, w.chain, address)).map((w) => w.chain));
  const pending = EVM_CHAIN_IDS.filter((c) => !already.has(c));
  if (pending.length === 0) throw new ApiError(409, tr("Esta dirección ya está añadida en todas las redes EVM.", "This address is already added on every EVM network."), { address: tr("Ya está añadida.", "Already added.") });
  if (before.length >= MAX_WALLETS_PER_USER) throw tooManyWallets();
  await assertCanAddWallet(userId, address);

  const deadline = Date.now() + EVM_FANOUT_BUDGET_MS;
  const results = await Promise.allSettled(pending.map((chain) => fetchChain(chain, address, deadline - Date.now())));
  const withBalance: { chain: string; balances: TokenBalance[]; error: string | null }[] = [];
  const skipped: string[] = [];
  const failed: string[] = [];
  results.forEach((r, i) => {
    if (r.status === "fulfilled") {
      if (hasValue(r.value)) withBalance.push({ chain: pending[i], balances: r.value, error: null });
      else skipped.push(pending[i]);
    } else if (r.reason instanceof PartialReadError && hasValue(r.reason.balances)) {
      withBalance.push({ chain: pending[i], balances: r.reason.balances, error: r.reason.message });
    } else {
      failed.push(pending[i]);
    }
  });
  // Sin saldo en ninguna red: se sigue en Ethereum si Ethereum respondió (aunque otra red esté caída).
  const eth = results[pending.indexOf("ethereum")];
  if (withBalance.length === 0 && already.size === 0 && eth?.status === "fulfilled") {
    withBalance.push({ chain: "ethereum", balances: eth.value, error: null });
    skipped.splice(skipped.indexOf("ethereum"), 1);
  }
  if (withBalance.length === 0) {
    if (failed.length > 0) {
      throw new ApiError(
        502,
        tr(
          "No hemos podido consultar las redes EVM ahora mismo. Inténtalo de nuevo en unos minutos.",
          "We couldn’t check the EVM networks right now. Try again in a few minutes.",
        ),
      );
    }
    throw new ApiError(400, tr("Esa dirección no tiene saldo en ninguna otra red EVM.", "That address has no balance on any other EVM network."));
  }

  const added = await lock(userId, async () => {
    const current = await tables.wallets.all(userId);
    // Otra petición pudo añadir alguna de estas redes mientras se leían las cadenas.
    const toAdd = withBalance.filter(({ chain }) => !current.some((w) => sameWallet(w, chain, address)));
    if (toAdd.length === 0) throw new ApiError(409, tr("Esta dirección ya está añadida en esas redes.", "This address is already added on those networks."), { address: tr("Ya está añadida.", "Already added.") });
    if (MAX_WALLETS_PER_USER - current.length < toAdd.length) throw tooManyWallets();
    await assertCanAddWallet(userId, address);
    const now = Date.now();
    let createdAt = nextCreatedAt(current, now);
    const ops: KVOp[] = [];
    const ids: string[] = [];
    for (const { chain, balances, error } of toAdd) {
      const meta = getChainMeta(chain)!;
      const row: Wallet = {
        id: newId(),
        userId,
        chain,
        address,
        label: data.label?.trim() ? `${data.label.trim()} · ${meta.name}`.slice(0, 60) : defaultLabel(data.source, meta.name),
        source: data.source,
        lastSyncedAt: error ? null : now,
        lastError: error,
        createdAt: createdAt++,
      };
      ops.push(tables.wallets.putOp(userId, row));
      for (const b of balanceRows(row, balances, now)) ops.push(tables.walletBalances.putOp(userId, b));
      ids.push(row.id);
    }
    await kv.atomic(ops);
    return ids;
  });
  return { added, skipped, failed };
}

export async function renameWallet(userId: string, walletId: string, label: unknown): Promise<Wallet> {
  assertNoSecret(label, "label");
  const name = parseOrThrow(labelSchema, label);
  return withoutLeaks(() =>
    lock(userId, async () => {
      const wallet = await getOwnedWallet(userId, walletId);
      const updated = { ...wallet, label: name };
      await tables.wallets.put(userId, updated);
      return updated;
    }),
  );
}

/** Deja de seguir una wallet: la fila y todos sus saldos se borran en un solo grupo atómico. */
export async function removeWallet(userId: string, walletId: string): Promise<void> {
  await withoutLeaks(() =>
    lock(userId, async () => {
      const [wallet, balances] = await Promise.all([getOwnedWallet(userId, walletId), tables.walletBalances.all(userId)]);
      const ops = replaceBalanceOps(userId, wallet.id, balances, []);
      ops.push(tables.wallets.deleteOp(userId, wallet.id));
      await kv.atomic(ops);
    }),
  );
}

/* ------------------------------------------------------------------ */
/* Valoración                                                          */
/* ------------------------------------------------------------------ */

interface Pricer {
  unitPrice(b: Pick<WalletBalance, "coingeckoId" | "usdPrice">): number | null;
  pricesAvailable: boolean;
}

/** Precios de todos los saldos en la moneda base. Nunca lanza: lo que falte queda en null. */
async function buildPricer(balances: Pick<WalletBalance, "coingeckoId" | "usdPrice">[], baseCurrency: string): Promise<Pricer> {
  const base = baseCurrency.toUpperCase();
  const ids = [...new Set(balances.map((b) => b.coingeckoId).filter((id): id is string => !!id))];
  let quotes: Record<string, Quote | null> = {};
  let pricesAvailable = true;
  if (ids.length > 0) {
    try {
      quotes = await withTimeout(getQuotes(ids.map((providerId) => ({ provider: "coingecko" as const, providerId }))), PRICE_TIMEOUT_MS);
    } catch {
      pricesAvailable = false;
    }
  }
  const currencies = new Set<string>(["USD"]);
  for (const q of Object.values(quotes)) if (q?.currency) currencies.add(q.currency.toUpperCase());
  const fx = new Map<string, number | null>();
  await Promise.all(
    [...currencies].map(async (cur) => {
      if (cur === base) {
        fx.set(cur, 1);
        return;
      }
      try {
        const rate = await withTimeout(getFxRate(cur, base), PRICE_TIMEOUT_MS);
        fx.set(cur, typeof rate === "number" && Number.isFinite(rate) && rate > 0 ? rate : null);
      } catch {
        fx.set(cur, null);
      }
    }),
  );
  return {
    pricesAvailable,
    unitPrice(b) {
      if (b.coingeckoId) {
        const q = quotes[refKey({ provider: "coingecko", providerId: b.coingeckoId })];
        if (q && Number.isFinite(q.price) && q.price >= 0) {
          const rate = fx.get(q.currency.toUpperCase());
          if (rate) return q.price * rate;
        }
      }
      if (b.usdPrice !== null && b.usdPrice !== undefined && b.usdPrice >= 0) {
        const rate = fx.get("USD");
        if (rate) return b.usdPrice * rate;
      }
      return null;
    },
  };
}

function valueOf(amount: number, unitPrice: number | null, currency: string): number | null {
  if (unitPrice === null) return null;
  const cents = toCents(amount * unitPrice, currency);
  return Number.isFinite(cents) ? cents : null;
}

function walletValue(views: WalletBalanceView[]): number | null {
  const nonZero = views.filter((v) => v.amount !== 0);
  const priced = nonZero.filter((v) => v.valueCents !== null);
  if (nonZero.length > 0 && priced.length === 0) return null;
  return priced.reduce((sum, v) => sum + (v.valueCents ?? 0), 0);
}

/** Wallets (1 orden) y, si hay alguna, todos sus saldos (1 orden). */
async function loadAll(userId: string): Promise<{ wallets: Wallet[]; balances: WalletBalance[] }> {
  const wallets = sortWallets(await tables.wallets.all(userId));
  const balances = wallets.length ? await tables.walletBalances.all(userId) : [];
  return { wallets, balances };
}

function isXpub(address: string): boolean {
  return /^[xyz]pub/.test(address);
}

/** Wallets del usuario con sus saldos valorados en la moneda base. */
export async function getWallets(userId: string, baseCurrency: string): Promise<WalletsOverview> {
  const currency = baseCurrency.toUpperCase();
  const { wallets, balances } = await loadAll(userId);
  const known = new Set(wallets.map((w) => w.id));
  const owned = balances.filter((b) => known.has(b.walletId));
  const pricer = await buildPricer(owned, currency);
  const byWallet = new Map<string, WalletBalance[]>();
  for (const b of owned) {
    const list = byWallet.get(b.walletId);
    if (list) list.push(b);
    else byWallet.set(b.walletId, [b]);
  }

  let totalCents = 0;
  const views: WalletView[] = wallets.map((w) => {
    const meta = getChainMeta(w.chain);
    // Tokens del catálogo: si les falta el precio es un fallo que hay que enseñar, no un posible spam.
    const listed = new Set<string>();
    const rows = (byWallet.get(w.id) ?? []).map<WalletBalanceView>((b) => {
      if (b.coingeckoId) listed.add(b.id);
      const unitPrice = pricer.unitPrice(b);
      return {
        id: b.id,
        symbol: b.symbol,
        name: tr(b.name, STORED_NAMES_EN[b.name] ?? b.name),
        amount: b.amount,
        contract: b.contract,
        logoUrl: b.logoUrl,
        native: b.contract === null,
        unitPrice,
        valueCents: valueOf(b.amount, unitPrice, currency),
      };
    });
    rows.sort(
      (a, b) =>
        (b.valueCents ?? -1) - (a.valueCents ?? -1) || Number(b.native) - Number(a.native) || a.symbol.localeCompare(b.symbol),
    );
    const isShown = (r: WalletBalanceView) => r.native || r.unitPrice !== null || listed.has(r.id);
    const shown = rows.filter(isShown);
    const hidden = rows.filter((r) => !isShown(r));
    const valueCents = walletValue(rows);
    totalCents += valueCents ?? 0;
    return {
      id: w.id,
      chain: w.chain,
      chainName: meta?.name ?? w.chain,
      nativeSymbol: meta?.nativeSymbol ?? "",
      address: w.address,
      kind: isXpub(w.address) ? "xpub" : "address",
      label: w.label,
      source: w.source,
      lastSyncedAt: w.lastSyncedAt ?? null,
      lastError: w.lastError ?? null,
      createdAt: w.createdAt,
      valueCents,
      balances: shown,
      unpricedBalances: hidden,
      catalogOnly: getAdapter(w.chain)?.catalogOnly ?? false,
    };
  });
  return { currency, totalCents, asOf: Date.now(), pricesAvailable: pricer.pricesAvailable, wallets: views };
}

/**
 * Resumen para el panel de inicio: solo lee saldos guardados (2 órdenes a Redis, no
 * consulta cadenas) y nunca lanza porque un proveedor o la base de datos fallen.
 */
export async function getWalletsSummary(userId: string, baseCurrency: string): Promise<WalletsSummary> {
  const now = Date.now();
  try {
    const overview = await getWallets(userId, baseCurrency);
    // Problema real: el total mostrado puede quedarse corto o no reflejar la última lectura.
    const needsAttention =
      !overview.pricesAvailable ||
      overview.wallets.some(
        (w) =>
          w.lastSyncedAt === null ||
          w.valueCents === null ||
          // La última lectura falló, entera o en parte: hay saldos de una lectura anterior.
          w.lastError !== null ||
          // Un activo que debería tener precio (p. ej. la moneda nativa) no lo tiene: el total se queda corto.
          w.balances.some((b) => b.amount !== 0 && b.valueCents === null),
      );
    // Saldo antiguo: los precios son de ahora, pero la cadena se leyó hace un rato.
    const outdated = overview.wallets.some((w) => w.lastSyncedAt !== null && now - w.lastSyncedAt > SUMMARY_STALE_MS);
    const stale = needsAttention || outdated;
    return {
      totalCents: overview.totalCents,
      wallets: overview.wallets.map((w) => ({ id: w.id, label: w.label, chain: w.chain, valueCents: w.valueCents, lastSyncedAt: w.lastSyncedAt })),
      asOf: overview.asOf,
      stale,
      needsAttention,
    };
  } catch (error) {
    console.error("[wallets] resumen no disponible", error instanceof Error ? error.name : "error");
    return { totalCents: 0, wallets: [], asOf: now, stale: true };
  }
}

/** Respuesta común de las rutas que modifican carteras. */
export async function addResponse(userId: string, baseCurrency: string, result: { added: string[]; skipped?: string[]; failed?: string[] }): Promise<AddWalletResponse> {
  return {
    overview: await getWallets(userId, baseCurrency),
    added: result.added,
    skipped: result.skipped ?? [],
    failed: result.failed ?? [],
  };
}
