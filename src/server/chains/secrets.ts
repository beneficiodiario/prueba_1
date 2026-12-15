/**
 * Guardarraíl de seguridad (cliente y servidor): detecta material SECRETO que
 * nunca debe escribirse en la app. Si devuelve algo distinto de null, la entrada
 * se bloquea, no se envía, no se guarda y no se registra en logs.
 */
import { decodeBase58, decodeBase58Check, decodeXrpBase58Check } from "./encoding";
import { translator, type Lang } from "@/lib/i18n";

export type SecretKind =
  | "mnemonic"
  | "wif"
  | "hex-private-key"
  | "extended-private-key"
  | "solana-secret-key"
  | "xrp-secret"
  | "keystore";

export interface SecretDetection {
  kind: SecretKind;
  message: string;
}

export const SECRET_WARNING =
  "Eso parece una clave privada o frase semilla. Nunca la escribas aquí ni en ninguna web. Velora solo necesita tu dirección pública.";
const SECRET_WARNING_EN =
  "That looks like a private key or seed phrase. Never type it here or on any website. Velora only needs your public address.";

const EXTENDED_PRIVATE_PREFIX = /^(xprv|yprv|zprv|Yprv|Zprv|tprv|uprv|vprv|Uprv|Vprv|Ltpv|Mtpv|dgpv)[1-9A-HJ-NP-Za-km-z]{20,}$/;
/** Versiones WIF: Bitcoin (0x80), testnet (0xef), Litecoin (0xb0), Dogecoin (0x9e). */
const WIF_VERSIONS = new Set([0x80, 0xef, 0xb0, 0x9e]);
const MNEMONIC_LENGTHS = new Set([12, 15, 18, 21, 24]);
const XRP_SEED = /^s[1-9A-HJ-NP-Za-km-z]{27,32}$/;
/** Más allá de esto no hay nada que analizar: el servidor rechaza entradas tan largas igualmente. */
const MAX_SCAN = 20_000;
/** Espacios invisibles que algunos gestores de notas o webs meten al copiar. */
const INVISIBLE_SPACES = /[​-‍⁠﻿­]/g;
/** Separadores de palabras en una frase semilla: espacios (incl. U+3000), comas, guiones, barras… */
const WORD_SEPARATORS = /[\s,;|/\\_\-–—·•]+/u;
/** Palabra BIP-39: 3–8 letras (holgura hasta 10 por tildes en forma NFD) o 1–8 caracteres CJK/kana/hangul. */
const WORD = /^(?:[\p{L}\p{M}]{3,10}|[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}ー]{1,8})$/u;

/** Semilla del XRP Ledger ("s…"): versión 0x21 + 16 bytes, o ed25519 (01 E1 4B) + 16 bytes. */
function isXrpSeed(token: string): boolean {
  if (!XRP_SEED.test(token)) return false;
  const payload = decodeXrpBase58Check(token);
  if (!payload) return false;
  return (payload.length === 17 && payload[0] === 0x21) || (payload.length === 19 && payload[0] === 0x01 && payload[1] === 0xe1 && payload[2] === 0x4b);
}

function isWif(token: string): boolean {
  if (!/^[1-9A-HJ-NP-Za-km-z]{50,53}$/.test(token)) return false;
  const payload = decodeBase58Check(token);
  if (!payload) return false;
  if (!WIF_VERSIONS.has(payload[0])) return false;
  return payload.length === 33 || (payload.length === 34 && payload[33] === 0x01);
}

/** Cualquier clave extendida BIP-32 privada (de cualquier red): 78 bytes con 0x00 delante de la clave. */
function isExtendedPrivateKey(token: string): boolean {
  if (EXTENDED_PRIVATE_PREFIX.test(token)) return true;
  if (!/^[1-9A-HJ-NP-Za-km-z]{100,120}$/.test(token)) return false;
  const payload = decodeBase58Check(token);
  return payload !== null && payload.length === 78 && payload[45] === 0x00;
}

function isSolanaSecret(token: string): boolean {
  if (!/^[1-9A-HJ-NP-Za-km-z]{80,90}$/.test(token)) return false;
  const raw = decodeBase58(token);
  return raw !== null && raw.length === 64;
}

/** Formato de exportación de Phantom/solana-keygen: array JSON de 32 o 64 bytes (también dentro de un texto). */
function hasByteArraySecret(input: string): boolean {
  for (const m of input.matchAll(/\[([\d\s,]{63,})\]/g)) {
    const nums = m[1]
      .split(",")
      .map((n) => n.trim())
      .filter(Boolean)
      .map(Number);
    if ((nums.length === 64 || nums.length === 32) && nums.every((n) => Number.isInteger(n) && n >= 0 && n <= 255)) return true;
  }
  return false;
}

/** Keystore JSON de Ethereum (clave privada cifrada: con la contraseña da control total). */
function isKeystore(input: string): boolean {
  return /"ciphertext"\s*:/i.test(input) && /"(kdf|cipher)"\s*:/i.test(input);
}

/** Clave privada en hexadecimal (32 o 64 bytes), con o sin 0x y aunque venga en grupos separados por espacios o dos puntos. */
function isHexPrivateKey(input: string): boolean {
  const compact = input.replace(/[\s:]+/g, "");
  return /^(0x)?([0-9a-f]{64}|[0-9a-f]{128})$/i.test(compact);
}

function wordsOf(input: string): string[] {
  return input
    .normalize("NFC")
    .toLowerCase()
    .split(WORD_SEPARATORS)
    .map((w) => w.replace(/^(#?\d+[.):]?)+/u, "").replace(/[.:"'`]+$/u, "").trim())
    .filter(Boolean);
}

function looksLikeMnemonic(input: string): boolean {
  // Frase china escrita sin espacios: 12/15/18/21/24 ideogramas seguidos.
  const han = input.replace(/\s+/g, "");
  if (/^\p{Script=Han}+$/u.test(han) && MNEMONIC_LENGTHS.has(han.length)) return true;
  const words = wordsOf(input);
  if (words.length < 11) return false;
  // 1) La entrada entera es una frase (tolerando una palabra mal copiada).
  if (words.length <= 25) {
    const wordy = words.filter((w) => WORD.test(w)).length;
    const nearValid = [...MNEMONIC_LENGTHS].some((n) => Math.abs(n - words.length) <= 1);
    if (nearValid && wordy >= words.length - 1) return true;
  }
  // 2) Una frase de 12+ palabras metida dentro de un texto más largo.
  let run = 0;
  for (const w of words) {
    run = WORD.test(w) ? run + 1 : 0;
    if (run >= 12) return true;
  }
  return false;
}

function tokenSecret(token: string, lang: Lang): SecretDetection | null {
  const t = translator(lang);
  if (isExtendedPrivateKey(token)) {
    return {
      kind: "extended-private-key",
      message: t(
        "Eso es una clave privada extendida (xprv/yprv/zprv). Da control total de tus fondos: no la escribas nunca aquí ni en ninguna web. Copia la clave pública (xpub/ypub/zpub) o una dirección.",
        "That’s an extended private key (xprv/yprv/zprv). It gives full control of your funds: never type it here or on any website. Copy the public key (xpub/ypub/zpub) or an address instead.",
      ),
    };
  }
  if (/^(0x)?[0-9a-f]{64}$/i.test(token) || /^(0x)?[0-9a-f]{128}$/i.test(token)) {
    return { kind: "hex-private-key", message: t(SECRET_WARNING, SECRET_WARNING_EN) };
  }
  if (isWif(token)) return { kind: "wif", message: t(SECRET_WARNING, SECRET_WARNING_EN) };
  if (isSolanaSecret(token)) return { kind: "solana-secret-key", message: t(SECRET_WARNING, SECRET_WARNING_EN) };
  if (isXrpSeed(token)) return { kind: "xrp-secret", message: t(SECRET_WARNING, SECRET_WARNING_EN) };
  return null;
}

/**
 * Detecta frases semilla y claves privadas. Devuelve null si la entrada parece
 * segura (direcciones públicas, xpub/ypub/zpub, texto normal).
 */
export function detectSecret(input: string, lang: Lang = "es"): SecretDetection | null {
  const t = translator(lang);
  if (typeof input !== "string") return null;
  const trimmed = input.slice(0, MAX_SCAN).replace(INVISIBLE_SPACES, " ").trim();
  if (!trimmed) return null;

  if (looksLikeMnemonic(trimmed)) {
    return {
      kind: "mnemonic",
      message: t(
        "Eso parece una frase semilla (palabras de recuperación). Nunca la escribas aquí ni en ninguna web: quien la tenga puede vaciar tu wallet. Velora solo necesita tu dirección pública.",
        "That looks like a seed phrase (recovery words). Never type it here or on any website: anyone who has it can empty your wallet. Velora only needs your public address.",
      ),
    };
  }
  if (isKeystore(trimmed)) return { kind: "keystore", message: t(SECRET_WARNING, SECRET_WARNING_EN) };
  if (hasByteArraySecret(trimmed)) return { kind: "solana-secret-key", message: t(SECRET_WARNING, SECRET_WARNING_EN) };
  if (isHexPrivateKey(trimmed)) return { kind: "hex-private-key", message: t(SECRET_WARNING, SECRET_WARNING_EN) };

  for (const token of trimmed.split(/[\s,;"'`()[\]{}<>=:]+/).filter(Boolean)) {
    const found = tokenSecret(token.replace(/^0X/, "0x"), lang);
    if (found) return found;
  }
  return null;
}
