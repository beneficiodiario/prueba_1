/**
 * Validación de direcciones públicas y claves públicas extendidas.
 * Módulo puro: se usa en el cliente (validación en vivo) y en el servidor.
 */
import { bech32, bech32m } from "@scure/base";
import { translator, type Lang } from "@/lib/i18n";
import { decodeBase58, decodeBase58Check, decodeXrpBase58Check, toChecksumAddress } from "./encoding";
import { detectSecret } from "./secrets";
import type { ChainFamily, ValidateResult } from "./types";

export interface ChainMeta {
  id: string;
  name: string;
  nativeSymbol: string;
  family: ChainFamily;
  /** Color de marca para el icono. */
  color: string;
  /** Admite claves públicas extendidas (xpub/ypub/zpub). */
  supportsXpub: boolean;
  /** Plantilla de URL del explorador público para ver la dirección. */
  explorer: string;
}

export const CHAINS: readonly ChainMeta[] = [
  { id: "bitcoin", name: "Bitcoin", nativeSymbol: "BTC", family: "utxo", color: "#F7931A", supportsXpub: true, explorer: "https://mempool.space/address/{a}" },
  { id: "ethereum", name: "Ethereum", nativeSymbol: "ETH", family: "evm", color: "#627EEA", supportsXpub: false, explorer: "https://eth.blockscout.com/address/{a}" },
  { id: "arbitrum", name: "Arbitrum One", nativeSymbol: "ETH", family: "evm", color: "#28A0F0", supportsXpub: false, explorer: "https://arbitrum.blockscout.com/address/{a}" },
  { id: "optimism", name: "OP Mainnet", nativeSymbol: "ETH", family: "evm", color: "#FF0420", supportsXpub: false, explorer: "https://explorer.optimism.io/address/{a}" },
  { id: "base", name: "Base", nativeSymbol: "ETH", family: "evm", color: "#0052FF", supportsXpub: false, explorer: "https://base.blockscout.com/address/{a}" },
  { id: "polygon", name: "Polygon", nativeSymbol: "POL", family: "evm", color: "#8247E5", supportsXpub: false, explorer: "https://polygon.blockscout.com/address/{a}" },
  { id: "bsc", name: "BNB Chain", nativeSymbol: "BNB", family: "evm", color: "#F0B90B", supportsXpub: false, explorer: "https://bscscan.com/address/{a}" },
  { id: "solana", name: "Solana", nativeSymbol: "SOL", family: "solana", color: "#9945FF", supportsXpub: false, explorer: "https://solscan.io/account/{a}" },
  { id: "litecoin", name: "Litecoin", nativeSymbol: "LTC", family: "utxo", color: "#345D9D", supportsXpub: false, explorer: "https://litecoinspace.org/address/{a}" },
  { id: "dogecoin", name: "Dogecoin", nativeSymbol: "DOGE", family: "utxo", color: "#C2A633", supportsXpub: false, explorer: "https://blockchair.com/dogecoin/address/{a}" },
  { id: "xrp", name: "XRP Ledger", nativeSymbol: "XRP", family: "xrp", color: "#3A87F5", supportsXpub: false, explorer: "https://livenet.xrpl.org/accounts/{a}" },
  { id: "tron", name: "Tron", nativeSymbol: "TRX", family: "tron", color: "#EF0027", supportsXpub: false, explorer: "https://tronscan.org/#/address/{a}" },
];

export const CHAIN_IDS = CHAINS.map((c) => c.id);
export const EVM_CHAIN_IDS = CHAINS.filter((c) => c.family === "evm").map((c) => c.id);

export function getChainMeta(id: string): ChainMeta | undefined {
  return CHAINS.find((c) => c.id === id);
}

/* ------------------------------------------------------------------ */
/* UTXO (Bitcoin, Litecoin, Dogecoin)                                  */
/* ------------------------------------------------------------------ */

interface UtxoParams {
  name: string;
  /** Versiones base58 válidas (P2PKH, P2SH). */
  base58Versions: number[];
  /** Prefijo bech32 (null si la red no usa segwit nativo). */
  hrp: string | null;
}

const UTXO: Record<string, UtxoParams> = {
  bitcoin: { name: "Bitcoin", base58Versions: [0x00, 0x05], hrp: "bc" },
  // Las antiguas P2SH "3…" de Litecoin coinciden con las de Bitcoin: solo se aceptan L…/M…/ltc1….
  litecoin: { name: "Litecoin", base58Versions: [0x30, 0x32], hrp: "ltc" },
  dogecoin: { name: "Dogecoin", base58Versions: [0x1e, 0x16], hrp: null },
};

/** Versión base58 → red, para dar pistas de "red equivocada". */
const BASE58_VERSION_NETWORK: Record<number, string> = {
  0x00: "Bitcoin",
  0x05: "Bitcoin",
  0x6f: "Bitcoin testnet",
  0xc4: "Bitcoin testnet",
  0x30: "Litecoin",
  0x32: "Litecoin",
  0x1e: "Dogecoin",
  0x16: "Dogecoin",
  0x41: "Tron",
};

const HRP_NETWORK: Record<string, string> = { bc: "Bitcoin", tb: "Bitcoin testnet", bcrt: "Bitcoin regtest", ltc: "Litecoin", tltc: "Litecoin testnet" };

function decodeSegwit(input: string): { hrp: string; version: number; program: Uint8Array } | null {
  const lower = input.toLowerCase();
  if (input !== lower && input !== input.toUpperCase()) return null; // mayúsculas y minúsculas mezcladas
  for (const codec of [bech32, bech32m]) {
    try {
      const { prefix, words } = codec.decode(lower as `${string}1${string}`, 90);
      if (words.length === 0) continue;
      const version = words[0];
      const program = codec.fromWords(words.slice(1));
      // v0 usa bech32; v1+ usa bech32m (BIP-350).
      if (version === 0 && codec !== bech32) continue;
      if (version !== 0 && codec !== bech32m) continue;
      return { hrp: prefix, version, program };
    } catch {
      // probar el siguiente códec
    }
  }
  return null;
}

export function validateUtxoAddress(chain: string, input: string, lang: Lang = "es"): ValidateResult {
  const t = translator(lang);
  const params = UTXO[chain];
  const value = input.trim();
  if (!params) return { ok: false, reason: t("Red no soportada.", "Unsupported network.") };
  if (!value) return { ok: false, reason: t("Pega una dirección.", "Paste an address.") };
  const notThisChain = t(`No es una dirección de ${params.name}.`, `That isn’t a ${params.name} address.`);

  if (/^[a-z]{2,4}1/i.test(value)) {
    const seg = decodeSegwit(value);
    if (!seg) return { ok: false, reason: t("La dirección no es válida: revisa que la hayas copiado entera (el código de control no cuadra).", "That address isn’t valid: check you copied all of it (the checksum doesn’t match).") };
    if (params.hrp === null || seg.hrp !== params.hrp) {
      const net = HRP_NETWORK[seg.hrp];
      return { ok: false, reason: net ? t(`Es una dirección de ${net}, no de ${params.name}.`, `That’s a ${net} address, not a ${params.name} one.`) : notThisChain };
    }
    if (seg.version === 0 && seg.program.length !== 20 && seg.program.length !== 32) {
      return { ok: false, reason: t("La dirección segwit tiene una longitud no válida.", "That SegWit address has an invalid length.") };
    }
    if (seg.version === 1 && seg.program.length !== 32) {
      return { ok: false, reason: t("La dirección taproot tiene una longitud no válida.", "That Taproot address has an invalid length.") };
    }
    if (seg.version > 1) return { ok: false, reason: t("Ese tipo de dirección segwit aún no está soportado.", "That type of SegWit address isn’t supported yet.") };
    return { ok: true, normalized: value.toLowerCase(), kind: "address" };
  }

  if (!/^[1-9A-HJ-NP-Za-km-z]{25,36}$/.test(value)) {
    return { ok: false, reason: t(`No parece una dirección de ${params.name}.`, `That doesn’t look like a ${params.name} address.`) };
  }
  const payload = decodeBase58Check(value);
  if (!payload) return { ok: false, reason: t("La dirección no es válida: revisa que la hayas copiado entera (el código de control no cuadra).", "That address isn’t valid: check you copied all of it (the checksum doesn’t match).") };
  if (payload.length !== 21) return { ok: false, reason: notThisChain };
  if (!params.base58Versions.includes(payload[0])) {
    const net = BASE58_VERSION_NETWORK[payload[0]];
    return { ok: false, reason: net ? t(`Es una dirección de ${net}, no de ${params.name}.`, `That’s a ${net} address, not a ${params.name} one.`) : notThisChain };
  }
  return { ok: true, normalized: value, kind: "address" };
}

/* ------------------------------------------------------------------ */
/* Claves públicas extendidas (Bitcoin)                                */
/* ------------------------------------------------------------------ */

export type XpubScript = "p2pkh" | "p2sh-p2wpkh" | "p2wpkh";

export interface ParsedXpub {
  prefix: "xpub" | "ypub" | "zpub";
  /** Tipo de script que implica el prefijo (para xpub Ledger Live puede ser cualquiera: se detecta al leer). */
  script: XpubScript;
  depth: number;
}

const XPUB_VERSIONS: Record<number, ParsedXpub["prefix"]> = {
  0x0488b21e: "xpub",
  0x049d7cb2: "ypub",
  0x04b24746: "zpub",
};
const PRIVATE_EXT_VERSIONS = new Set([0x0488ade4, 0x049d7878, 0x04b2430c, 0x0295b005, 0x02aa7a99, 0x04358394, 0x044a4e28, 0x045f18bc]);
const TESTNET_PUB_VERSIONS = new Set([0x043587cf, 0x044a5262, 0x045f1cf6]);
const MULTISIG_PUB_VERSIONS = new Set([0x0295b43f, 0x02aa7ed3]);

export function parseXpub(input: string, lang: Lang = "es"): { ok: true; value: ParsedXpub } | { ok: false; reason: string } {
  const t = translator(lang);
  const value = input.trim();
  const payload = decodeBase58Check(value);
  if (!payload || payload.length !== 78) {
    return { ok: false, reason: t("La clave pública extendida no es válida: revisa que la hayas copiado entera.", "That extended public key isn’t valid: check you copied all of it.") };
  }
  const version = ((payload[0] << 24) | (payload[1] << 16) | (payload[2] << 8) | payload[3]) >>> 0;
  if (PRIVATE_EXT_VERSIONS.has(version)) {
    return { ok: false, reason: t("Eso es una clave PRIVADA extendida. Nunca la escribas aquí ni en ninguna web. Copia la clave pública (xpub/ypub/zpub).", "That’s an extended PRIVATE key. Never type it here or on any website. Copy the public key (xpub/ypub/zpub) instead.") };
  }
  if (TESTNET_PUB_VERSIONS.has(version)) return { ok: false, reason: t("Es una clave de testnet; solo se admite Bitcoin real (mainnet).", "That’s a testnet key; only real Bitcoin (mainnet) is supported.") };
  if (MULTISIG_PUB_VERSIONS.has(version)) return { ok: false, reason: t("Las claves de wallets multifirma (Ypub/Zpub) aún no están soportadas.", "Multisig wallet keys (Ypub/Zpub) aren’t supported yet.") };
  const prefix = XPUB_VERSIONS[version];
  if (!prefix) return { ok: false, reason: t("No es una clave pública extendida de Bitcoin (xpub, ypub o zpub).", "That isn’t a Bitcoin extended public key (xpub, ypub or zpub).") };
  const keyByte = payload[45];
  if (keyByte !== 0x02 && keyByte !== 0x03) return { ok: false, reason: t("La clave pública extendida no es válida.", "That extended public key isn’t valid.") };
  // Solo claves de cuenta (profundidad 3: m/purpose'/coin'/account', lo que exportan Ledger, Trezor, Sparrow…)
  // o raíz de Electrum (profundidad 0). Con otra profundidad derivaríamos direcciones que nadie usa y
  // mostraríamos un saldo 0 falso.
  const depth = payload[4];
  if (depth !== 0 && depth !== 3) {
    return { ok: false, reason: t("Esa clave no es la de una cuenta. Copia la xpub/ypub/zpub de la cuenta completa (en Ledger Live: la cuenta › Editar cuenta › Registros avanzados).", "That key isn’t for an account. Copy the xpub/ypub/zpub of the whole account (in Ledger Live: the account › Edit account › Advanced logs).") };
  }
  const script: XpubScript = prefix === "xpub" ? "p2pkh" : prefix === "ypub" ? "p2sh-p2wpkh" : "p2wpkh";
  return { ok: true, value: { prefix, script, depth } };
}

export function validateBitcoin(input: string, lang: Lang = "es"): ValidateResult {
  const t = translator(lang);
  const value = input.trim();
  if (/^[xyztuvXYZTUV](pub|prv)/.test(value) || /^(Ltub|Mtub|Ltpv|Mtpv)/.test(value)) {
    if (/^(Ltub|Mtub)/.test(value)) return { ok: false, reason: t("Es una clave de Litecoin; aquí solo se admiten claves de Bitcoin.", "That’s a Litecoin key; only Bitcoin keys are supported here.") };
    const parsed = parseXpub(value, lang);
    if (!parsed.ok) return parsed;
    return { ok: true, normalized: value, kind: "xpub" };
  }
  return validateUtxoAddress("bitcoin", value, lang);
}

/* ------------------------------------------------------------------ */
/* EVM                                                                 */
/* ------------------------------------------------------------------ */

const ENS_LIKE = /^[^\s/]+\.(eth|xyz|box|base\.eth|cb\.id)$/i;

export function validateEvmAddress(input: string, lang: Lang = "es"): ValidateResult {
  const t = translator(lang);
  const value = input.trim();
  if (ENS_LIKE.test(value) && !value.startsWith("0x")) {
    return {
      ok: false,
      reason: t(
        "Los nombres ENS (como nombre.eth) no son direcciones. Abre tu wallet y copia la dirección que empieza por 0x.",
        "ENS names (like name.eth) aren’t addresses. Open your wallet and copy the address starting with 0x.",
      ),
    };
  }
  if (!/^0x[0-9a-fA-F]{40}$/.test(value)) {
    if (/^0x[0-9a-fA-F]*$/i.test(value)) return { ok: false, reason: t("Una dirección EVM tiene 0x seguido de 40 caracteres hexadecimales.", "An EVM address is 0x followed by 40 hexadecimal characters.") };
    return { ok: false, reason: t("No parece una dirección EVM (empieza por 0x y tiene 42 caracteres).", "That doesn’t look like an EVM address (it starts with 0x and has 42 characters).") };
  }
  const body = value.slice(2);
  const checksummed = toChecksumAddress(value);
  const isUniform = body === body.toLowerCase() || body === body.toUpperCase();
  if (!isUniform && checksummed !== value) {
    return { ok: false, reason: t("La dirección tiene un error de mayúsculas/minúsculas (checksum EIP-55): revisa que la hayas copiado bien.", "That address has an upper/lower case error (EIP-55 checksum): check you copied it correctly.") };
  }
  return { ok: true, normalized: checksummed, kind: "address" };
}

/* ------------------------------------------------------------------ */
/* Solana, XRP, Tron                                                   */
/* ------------------------------------------------------------------ */

export function validateSolanaAddress(input: string, lang: Lang = "es"): ValidateResult {
  const t = translator(lang);
  const value = input.trim();
  if (/\.sol$/i.test(value)) {
    return { ok: false, reason: t("Los nombres .sol no son direcciones. Copia la dirección pública desde tu wallet (Phantom: pulsa tu cuenta para copiarla).", ".sol names aren’t addresses. Copy the public address from your wallet (Phantom: tap your account to copy it).") };
  }
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(value)) return { ok: false, reason: t("No parece una dirección de Solana.", "That doesn’t look like a Solana address.") };
  const raw = decodeBase58(value);
  if (!raw || raw.length !== 32) return { ok: false, reason: t("No parece una dirección de Solana (debe codificar 32 bytes).", "That doesn’t look like a Solana address (it must encode 32 bytes).") };
  return { ok: true, normalized: value, kind: "address" };
}

export function validateXrpAddress(input: string, lang: Lang = "es"): ValidateResult {
  const t = translator(lang);
  const value = input.trim();
  if (/^X[1-9A-HJ-NP-Za-km-z]{46}$/.test(value)) {
    return { ok: false, reason: t("Es una dirección X (con etiqueta incluida). Usa la dirección clásica que empieza por «r».", "That’s an X-address (with the tag included). Use the classic address starting with “r”.") };
  }
  if (!/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(value)) return { ok: false, reason: t("Una dirección del XRP Ledger empieza por «r» y tiene entre 25 y 35 caracteres.", "An XRP Ledger address starts with “r” and has 25 to 35 characters.") };
  const payload = decodeXrpBase58Check(value);
  if (!payload) return { ok: false, reason: t("La dirección no es válida: revisa que la hayas copiado entera (el código de control no cuadra).", "That address isn’t valid: check you copied all of it (the checksum doesn’t match).") };
  if (payload.length !== 21 || payload[0] !== 0x00) return { ok: false, reason: t("No es una dirección del XRP Ledger.", "That isn’t an XRP Ledger address.") };
  return { ok: true, normalized: value, kind: "address" };
}

export function validateTronAddress(input: string, lang: Lang = "es"): ValidateResult {
  const t = translator(lang);
  const value = input.trim();
  if (!/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(value)) return { ok: false, reason: t("Una dirección de Tron empieza por «T» y tiene 34 caracteres.", "A Tron address starts with “T” and has 34 characters.") };
  const payload = decodeBase58Check(value);
  if (!payload) return { ok: false, reason: t("La dirección no es válida: revisa que la hayas copiado entera (el código de control no cuadra).", "That address isn’t valid: check you copied all of it (the checksum doesn’t match).") };
  if (payload.length !== 21 || payload[0] !== 0x41) return { ok: false, reason: t("No es una dirección de Tron.", "That isn’t a Tron address.") };
  return { ok: true, normalized: value, kind: "address" };
}

/* ------------------------------------------------------------------ */
/* Entrada principal                                                   */
/* ------------------------------------------------------------------ */

function rawValidate(chain: string, input: string, lang: Lang = "es"): ValidateResult {
  const t = translator(lang);
  const meta = getChainMeta(chain);
  if (!meta) return { ok: false, reason: t("Red no soportada.", "Unsupported network.") };
  switch (chain) {
    case "bitcoin":
      return validateBitcoin(input, lang);
    case "litecoin":
    case "dogecoin":
      return validateUtxoAddress(chain, input, lang);
    case "solana":
      return validateSolanaAddress(input, lang);
    case "xrp":
      return validateXrpAddress(input, lang);
    case "tron":
      return validateTronAddress(input, lang);
    default:
      return meta.family === "evm" ? validateEvmAddress(input, lang) : { ok: false, reason: t("Red no soportada.", "Unsupported network.") };
  }
}

/** Redes en las que la entrada es una dirección/xpub válida (una 0x… vale en todas las EVM). */
export function detectChains(input: string): string[] {
  const value = input.trim();
  if (!value || detectSecret(value)) return [];
  return CHAIN_IDS.filter((id) => rawValidate(id, value).ok);
}

/**
 * Valida una entrada para una red concreta. Rechaza siempre material secreto
 * y, si la dirección es de otra red, lo dice.
 */
export function validateForChain(chain: string, input: string, lang: Lang = "es"): ValidateResult {
  const t = translator(lang);
  const value = typeof input === "string" ? input.trim() : "";
  if (!value) return { ok: false, reason: t("Pega una dirección pública o una xpub.", "Paste a public address or an xpub.") };
  // El guardarraíl va primero: una frase de 24 palabras supera los 140 caracteres y merece el aviso claro.
  const secret = detectSecret(value, lang);
  if (secret) return { ok: false, reason: secret.message };
  if (value.length > 140) return { ok: false, reason: t("Es demasiado largo para ser una dirección.", "That’s too long to be an address.") };
  const result = rawValidate(chain, value, lang);
  if (result.ok) return result;
  const others = detectChains(value).filter((id) => id !== chain);
  const meta = getChainMeta(chain);
  if (others.length > 0 && meta) {
    const isEvm = others.every((id) => EVM_CHAIN_IDS.includes(id));
    const where = isEvm ? t("una red EVM (Ethereum, Base, Polygon…)", "an EVM network (Ethereum, Base, Polygon…)") : (getChainMeta(others[0])?.name ?? others[0]);
    return {
      ok: false,
      reason: t(`Esa dirección es de ${where}, no de ${meta.name}. Cambia la red.`, `That address belongs to ${where}, not ${meta.name}. Change the network.`),
    };
  }
  return result;
}
