/**
 * Utilidades de codificación puras (cliente y servidor). Sin red, sin claves privadas.
 */
import { base58, base58xrp, createBase58check } from "@scure/base";
import { sha256 } from "@noble/hashes/sha2.js";
import { keccak_256 } from "@noble/hashes/sha3.js";

const b58check = createBase58check(sha256);

/** Decodifica base58check (doble SHA-256). Devuelve null si el formato o el checksum no son válidos. */
export function decodeBase58Check(input: string): Uint8Array | null {
  try {
    return b58check.decode(input);
  } catch {
    return null;
  }
}

export function decodeBase58(input: string): Uint8Array | null {
  try {
    return base58.decode(input);
  } catch {
    return null;
  }
}

function sha256d(bytes: Uint8Array): Uint8Array {
  return sha256(sha256(bytes));
}

/** base58check con el alfabeto de Ripple (direcciones clásicas del XRP Ledger). */
export function decodeXrpBase58Check(input: string): Uint8Array | null {
  let raw: Uint8Array;
  try {
    raw = base58xrp.decode(input);
  } catch {
    return null;
  }
  if (raw.length < 5) return null;
  const payload = raw.slice(0, -4);
  const checksum = raw.slice(-4);
  const expected = sha256d(payload).slice(0, 4);
  for (let i = 0; i < 4; i++) if (checksum[i] !== expected[i]) return null;
  return payload;
}

export function bytesToHex(bytes: Uint8Array): string {
  let out = "";
  for (const b of bytes) out += b.toString(16).padStart(2, "0");
  return out;
}

export function keccakHex(text: string): string {
  return bytesToHex(keccak_256(new TextEncoder().encode(text)));
}

/** Convierte una dirección EVM (40 hex) a su forma con checksum EIP-55. */
export function toChecksumAddress(address: string): string {
  const lower = address.toLowerCase().replace(/^0x/, "");
  const hash = keccakHex(lower);
  let out = "0x";
  for (let i = 0; i < lower.length; i++) {
    const c = lower[i];
    out += parseInt(hash[i], 16) >= 8 ? c.toUpperCase() : c;
  }
  return out;
}

/** Convierte una cantidad entera (string decimal o hex 0x…) a unidades con `decimals`. */
export function unitsToNumber(raw: string | bigint, decimals: number): number {
  let value: bigint;
  try {
    value = typeof raw === "bigint" ? raw : BigInt(raw);
  } catch {
    return 0;
  }
  if (value === BigInt(0)) return 0;
  const negative = value < BigInt(0);
  if (negative) value = -value;
  const s = value.toString().padStart(decimals + 1, "0");
  const whole = s.slice(0, s.length - decimals) || "0";
  const frac = decimals > 0 ? s.slice(s.length - decimals) : "";
  const n = Number(frac ? `${whole}.${frac}` : whole);
  return negative ? -n : n;
}
