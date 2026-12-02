/**
 * Derivación de direcciones PÚBLICAS a partir de una xpub/ypub/zpub (BIP-32/44/49/84/86).
 * Solo se trabaja con claves públicas: no hay forma de obtener claves privadas ni de firmar.
 */
import { HDKey } from "@scure/bip32";
import { p2pkh, p2sh, p2tr, p2wpkh } from "@scure/btc-signer/payment.js";
import { parseXpub, type ParsedXpub } from "./validate";

export type DerivedScript = "p2pkh" | "p2sh-p2wpkh" | "p2wpkh" | "p2tr";

const VERSIONS: Record<ParsedXpub["prefix"], { public: number; private: number }> = {
  xpub: { public: 0x0488b21e, private: 0x0488ade4 },
  ypub: { public: 0x049d7cb2, private: 0x049d7878 },
  zpub: { public: 0x04b24746, private: 0x04b2430c },
};

export const SCRIPT_LABEL: Record<DerivedScript, string> = {
  p2pkh: "Legacy",
  "p2sh-p2wpkh": "SegWit",
  p2wpkh: "Native SegWit",
  p2tr: "Taproot",
};

export interface XpubDeriver {
  prefix: ParsedXpub["prefix"];
  /** Tipos de script posibles: ypub/zpub fijan uno; una xpub de Ledger Live puede ser de cualquiera. */
  candidateScripts: DerivedScript[];
  /** Dirección pública en `change/index` (change 0 = recepción, 1 = cambio). */
  address(script: DerivedScript, change: 0 | 1, index: number): string;
}

export function createXpubDeriver(xpub: string): XpubDeriver {
  const parsed = parseXpub(xpub);
  if (!parsed.ok) throw new Error(parsed.reason);
  const { prefix } = parsed.value;
  const root = HDKey.fromExtendedKey(xpub.trim(), VERSIONS[prefix]);
  if (root.privateKey) throw new Error("Clave privada no admitida.");
  const branches = new Map<number, HDKey>();
  const branch = (change: 0 | 1) => {
    let node = branches.get(change);
    if (!node) {
      node = root.deriveChild(change);
      branches.set(change, node);
    }
    return node;
  };
  return {
    prefix,
    candidateScripts: prefix === "xpub" ? ["p2wpkh", "p2pkh", "p2sh-p2wpkh", "p2tr"] : prefix === "ypub" ? ["p2sh-p2wpkh"] : ["p2wpkh"],
    address(script, change, index) {
      const pub = branch(change).deriveChild(index).publicKey;
      if (!pub) throw new Error("No se pudo derivar la clave pública.");
      let address: string | undefined;
      switch (script) {
        case "p2pkh":
          address = p2pkh(pub).address;
          break;
        case "p2sh-p2wpkh":
          address = p2sh(p2wpkh(pub)).address;
          break;
        case "p2wpkh":
          address = p2wpkh(pub).address;
          break;
        case "p2tr":
          address = p2tr(pub.slice(1)).address;
          break;
      }
      if (!address) throw new Error("No se pudo derivar la dirección.");
      return address;
    },
  };
}

/* ------------------------------------------------------------------ */
/* Escaneo con límite de huecos (gap limit)                            */
/* ------------------------------------------------------------------ */

export interface AddressStats {
  /** Nº de transacciones (confirmadas + en mempool). */
  txCount: number;
  /** Saldo en la unidad mínima (satoshis). */
  balance: number;
}

export interface GapScanOptions {
  gapLimit?: number;
  /** Peticiones simultáneas. */
  concurrency?: number;
  /** Tope de direcciones por rama (protección frente a bucles infinitos). */
  maxAddresses?: number;
}

export interface GapScanResult {
  balance: number;
  /** Índice más alto con actividad (-1 si ninguno). */
  lastUsedIndex: number;
  scanned: number;
  usedAddresses: number;
}

/** Ejecuta `fn` sobre `items` con concurrencia limitada, conservando el orden. */
export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  let failed = false;
  const workers = Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, async () => {
    // Si una petición falla, el resto de trabajadores deja de lanzar peticiones nuevas.
    while (next < items.length && !failed) {
      const i = next++;
      try {
        out[i] = await fn(items[i], i);
      } catch (error) {
        failed = true;
        throw error;
      }
    }
  });
  await Promise.all(workers);
  return out;
}

/**
 * Recorre direcciones consecutivas (0, 1, 2…) hasta encontrar `gapLimit` seguidas
 * sin ninguna transacción (BIP-44) y suma los saldos.
 */
export async function scanWithGapLimit(
  addressAt: (index: number) => string,
  fetchStats: (address: string) => Promise<AddressStats>,
  opts: GapScanOptions = {},
): Promise<GapScanResult> {
  const gapLimit = opts.gapLimit ?? 20;
  const concurrency = opts.concurrency ?? 4;
  const maxAddresses = opts.maxAddresses ?? 1000;
  let balance = 0;
  let lastUsedIndex = -1;
  let scanned = 0;
  let usedAddresses = 0;
  let start = 0;
  while (start < maxAddresses) {
    // Siempre comprobamos hasta lastUsed + gapLimit.
    const end = Math.min(lastUsedIndex + 1 + gapLimit, maxAddresses);
    if (start >= end) break;
    const indices = Array.from({ length: end - start }, (_, k) => start + k);
    const stats = await mapLimit(indices, concurrency, (i) => fetchStats(addressAt(i)));
    scanned += indices.length;
    stats.forEach((s, k) => {
      if (s.txCount > 0) {
        usedAddresses += 1;
        lastUsedIndex = Math.max(lastUsedIndex, indices[k]);
      }
      balance += s.balance;
    });
    start = end;
  }
  return { balance, lastUsedIndex, scanned, usedAddresses };
}
