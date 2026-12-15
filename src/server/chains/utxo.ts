import "server-only";
import type { Lang } from "@/lib/i18n";
import { currentLang, tr } from "@/server/i18n";
import { createXpubDeriver, scanWithGapLimit, type AddressStats, type DerivedScript } from "./derive";
import { fetchJson, sleep, withFallback } from "./http";
import { NATIVE_COINGECKO } from "./tokens";
import { validateBitcoin, validateUtxoAddress } from "./validate";
import { ChainReadError, type ChainAdapter, type TokenBalance } from "./types";

/* ------------------------------------------------------------------ */
/* Parsers (exportados para tests)                                     */
/* ------------------------------------------------------------------ */

interface EsploraStats {
  funded_txo_sum?: number;
  spent_txo_sum?: number;
  tx_count?: number;
}

/** Respuesta de `GET /api/address/:addr` de Esplora (mempool.space, blockstream.info, litecoinspace.org). */
export function parseEsploraAddress(json: unknown): AddressStats {
  if (!json || typeof json !== "object") throw new Error("Respuesta no válida");
  const { chain_stats, mempool_stats } = json as { chain_stats?: EsploraStats; mempool_stats?: EsploraStats };
  if (!chain_stats || typeof chain_stats.funded_txo_sum !== "number") throw new Error("Respuesta no válida");
  const part = (s: EsploraStats | undefined) => ({
    balance: (s?.funded_txo_sum ?? 0) - (s?.spent_txo_sum ?? 0),
    tx: s?.tx_count ?? 0,
  });
  const c = part(chain_stats);
  const m = part(mempool_stats);
  return { balance: c.balance + m.balance, txCount: c.tx + m.tx };
}

/** Respuesta de `GET /v1/{coin}/main/addrs/:addr/balance` de BlockCypher. */
export function parseBlockcypherBalance(json: unknown): AddressStats {
  const j = json as { final_balance?: unknown; final_n_tx?: unknown } | null;
  if (!j || typeof j.final_balance !== "number") throw new Error("Respuesta no válida");
  return { balance: j.final_balance, txCount: typeof j.final_n_tx === "number" ? j.final_n_tx : 0 };
}

/** Respuesta de `GET /{coin}/dashboards/address/:addr` de Blockchair. */
export function parseBlockchairAddress(json: unknown, address: string): AddressStats {
  const data = (json as { data?: Record<string, { address?: { balance?: unknown; transaction_count?: unknown } }> } | null)?.data;
  const entry = data?.[address]?.address;
  if (!entry || typeof entry.balance !== "number") throw new Error("Respuesta no válida");
  return { balance: entry.balance, txCount: typeof entry.transaction_count === "number" ? entry.transaction_count : 0 };
}

/* ------------------------------------------------------------------ */
/* Ritmo educado por host                                              */
/* ------------------------------------------------------------------ */

const nextSlot = new Map<string, number>();

/** Espacia el inicio de peticiones al mismo host al menos `intervalMs`. */
async function pace(host: string, intervalMs: number): Promise<void> {
  const now = Date.now();
  const slot = Math.max(now, nextSlot.get(host) ?? 0);
  nextSlot.set(host, slot + intervalMs);
  if (slot > now) await sleep(slot - now);
}

async function paced<T>(url: string, intervalMs: number): Promise<T> {
  await pace(new URL(url).host, intervalMs);
  return fetchJson<T>(url, { timeoutMs: 8000 });
}

/* ------------------------------------------------------------------ */
/* Fuentes                                                             */
/* ------------------------------------------------------------------ */

const ESPLORA: Record<string, { name: string; base: string }[]> = {
  bitcoin: [
    { name: "mempool.space", base: "https://mempool.space/api" },
    { name: "blockstream.info", base: "https://blockstream.info/api" },
  ],
  litecoin: [{ name: "litecoinspace.org", base: "https://litecoinspace.org/api" }],
};

function esploraSources(chain: string, address: string) {
  return (ESPLORA[chain] ?? []).map((s) => ({
    name: s.name,
    key: s.name,
    run: async () => parseEsploraAddress(await paced(`${s.base}/address/${encodeURIComponent(address)}`, 120)),
  }));
}

function blockcypherSource(coin: "ltc" | "doge", address: string) {
  return {
    name: "BlockCypher",
    key: `blockcypher-${coin}`,
    run: async () =>
      parseBlockcypherBalance(await paced(`https://api.blockcypher.com/v1/${coin}/main/addrs/${encodeURIComponent(address)}/balance`, 400)),
  };
}

function blockchairSource(coin: "dogecoin", address: string) {
  return {
    name: "Blockchair",
    key: `blockchair-${coin}`,
    run: async () =>
      parseBlockchairAddress(await paced(`https://api.blockchair.com/${coin}/dashboards/address/${encodeURIComponent(address)}?limit=0`, 1000), address),
  };
}

export function addressStats(chain: string, address: string): Promise<AddressStats> {
  switch (chain) {
    case "bitcoin":
      return withFallback(esploraSources("bitcoin", address));
    case "litecoin":
      return withFallback([...esploraSources("litecoin", address), blockcypherSource("ltc", address)]);
    case "dogecoin":
      return withFallback([blockcypherSource("doge", address), blockchairSource("dogecoin", address)]);
    default:
      throw new ChainReadError(tr("Red no soportada.", "Unsupported network."));
  }
}

/* ------------------------------------------------------------------ */
/* xpub                                                                */
/* ------------------------------------------------------------------ */

export interface XpubScanDeps {
  stats: (address: string) => Promise<AddressStats>;
  gapLimit?: number;
  concurrency?: number;
  /** Momento (epoch ms) a partir del cual se abandona el escaneo con error en vez de dar un saldo incompleto. */
  deadline?: number;
}

/** Tiempo máximo de escaneo de una xpub: la petición HTTP que lo dispara no puede quedarse colgada. */
export const XPUB_SCAN_BUDGET_MS = 45_000;

export const XPUB_TIMEOUT_MESSAGE =
  "Esta cuenta tiene tantas direcciones que no hemos podido leerla entera a tiempo. Mostramos el último saldo completo; inténtalo de nuevo más tarde.";
const XPUB_TIMEOUT_MESSAGE_EN =
  "This account has so many addresses that we couldn’t read it all in time. We’re showing the last complete balance; try again later.";

/**
 * Suma el saldo (en satoshis) de una cuenta HD. Para una xpub "genérica" (Ledger
 * Live usa el prefijo xpub para todas sus cuentas) detecta qué tipos de script
 * tienen actividad mirando las primeras direcciones de recepción.
 */
export async function scanXpubBalance(xpub: string, deps: XpubScanDeps): Promise<{ sats: number; scripts: DerivedScript[] }> {
  const deriver = createXpubDeriver(xpub);
  const { deadline } = deps;
  // Un saldo parcial nunca se devuelve como completo: si se acaba el tiempo, error (y se conserva el último saldo bueno).
  const stats = (address: string) => {
    if (deadline !== undefined && Date.now() > deadline) {
      return Promise.reject(new ChainReadError(tr(XPUB_TIMEOUT_MESSAGE, XPUB_TIMEOUT_MESSAGE_EN)));
    }
    return deps.stats(address);
  };
  let scripts = deriver.candidateScripts;
  if (scripts.length > 1) {
    const used: DerivedScript[] = [];
    for (const script of scripts) {
      const probes = await Promise.all([0, 1].map((i) => stats(deriver.address(script, 0, i))));
      if (probes.some((p) => p.txCount > 0)) used.push(script);
    }
    if (used.length === 0) return { sats: 0, scripts: [] };
    scripts = used;
  }
  let sats = 0;
  for (const script of scripts) {
    for (const change of [0, 1] as const) {
      const result = await scanWithGapLimit((i) => deriver.address(script, change, i), stats, {
        gapLimit: deps.gapLimit ?? 20,
        concurrency: deps.concurrency ?? 3,
      });
      sats += result.balance;
    }
  }
  return { sats, scripts };
}

/* ------------------------------------------------------------------ */
/* Adaptadores                                                         */
/* ------------------------------------------------------------------ */

function native(chain: string, symbol: string, name: string, sats: number): TokenBalance {
  return {
    symbol,
    name,
    amount: sats / 1e8,
    coingeckoId: NATIVE_COINGECKO[chain] ?? null,
    contract: null,
    logoUrl: null,
  };
}

export const bitcoinAdapter: ChainAdapter = {
  id: "bitcoin",
  name: "Bitcoin",
  nativeSymbol: "BTC",
  validate: validateBitcoin,
  async fetchBalances(address) {
    const v = validateBitcoin(address, currentLang());
    if (!v.ok) throw new ChainReadError(v.reason);
    if (v.kind === "xpub") {
      const { sats } = await scanXpubBalance(v.normalized, {
        stats: (a) => addressStats("bitcoin", a),
        deadline: Date.now() + XPUB_SCAN_BUDGET_MS,
      });
      return [native("bitcoin", "BTC", "Bitcoin", sats)];
    }
    const stats = await addressStats("bitcoin", v.normalized);
    return [native("bitcoin", "BTC", "Bitcoin", stats.balance)];
  },
};

function simpleUtxoAdapter(id: "litecoin" | "dogecoin", name: string, symbol: string): ChainAdapter {
  const validate = (input: string, lang?: Lang) => validateUtxoAddress(id, input, lang);
  return {
    id,
    name,
    nativeSymbol: symbol,
    validate,
    async fetchBalances(address) {
      const v = validate(address, currentLang());
      if (!v.ok) throw new ChainReadError(v.reason);
      const stats = await addressStats(id, v.normalized);
      return [native(id, symbol, name, stats.balance)];
    },
  };
}

export const litecoinAdapter = simpleUtxoAdapter("litecoin", "Litecoin", "LTC");
export const dogecoinAdapter = simpleUtxoAdapter("dogecoin", "Dogecoin", "DOGE");
