import { describe, expect, it } from "vitest";
import { p2wpkh } from "@scure/btc-signer/payment.js";
import { HDKey } from "@scure/bip32";
import { existsSync } from "node:fs";
import { toChecksumAddress, unitsToNumber } from "./encoding";
import { getAdapter } from "./index";
import { EVM_TOKENS, NATIVE_COINGECKO } from "./tokens";
import { CHAINS, EVM_CHAIN_IDS, detectChains, validateEvmAddress, validateForChain } from "./validate";

const ok = (chain: string, input: string) => validateForChain(chain, input).ok;

describe("Bitcoin", () => {
  it.each([
    "1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa", // P2PKH (génesis)
    "3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy", // P2SH
    "bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4", // BIP-173 P2WPKH
    "BC1QW508D6QEJXTDG4Y5R3ZARVARY0C5XW7KV8F3T4", // BIP-173 en mayúsculas
    "bc1qrp33g0q5c5txsp9arysrx4k6zdkfs4nce4xj0gdcccefvpysxf3qccfmv3", // BIP-173 P2WSH
    "bc1p5cyxnuxmeuwuvkwfem96lqzszd02n6xdcjrs20cac6yqjjwudpxqkedrcr", // BIP-86 taproot (bech32m)
  ])("acepta %s", (addr) => {
    const r = validateForChain("bitcoin", addr);
    expect(r).toEqual({ ok: true, normalized: addr.startsWith("BC1") ? addr.toLowerCase() : addr, kind: "address" });
  });

  it.each([
    ["1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNb", /código de control/],
    ["bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t5", /código de control/],
    // BIP-350: testigo v1 con checksum bech32 (debe ser bech32m)
    ["bc1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vqh2y7hd", /código de control/],
    ["bc1qW508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4", /código de control/], // mayúsculas mezcladas
    ["tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx", /testnet/], // BIP-173 testnet
    ["LQTpS3VaYTjCr4s9Y1t5zbeY26zevf7Fb3", /Litecoin/],
    ["0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045", /EVM/],
    ["vitalik.eth", /.+/],
  ])("rechaza %s", (addr, reason) => {
    const r = validateForChain("bitcoin", addr);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toMatch(reason);
  });
});

describe("Litecoin y Dogecoin", () => {
  it("valida Litecoin (L…, ltc1…) y rechaza checksum y red equivocada", () => {
    expect(ok("litecoin", "LQTpS3VaYTjCr4s9Y1t5zbeY26zevf7Fb3")).toBe(true);
    const ltc1 = p2wpkh(new Uint8Array(33).fill(2), { bech32: "ltc", pubKeyHash: 0x30, scriptHash: 0x32, wif: 0xb0 }).address!;
    expect(ltc1.startsWith("ltc1q")).toBe(true);
    expect(ok("litecoin", ltc1)).toBe(true);
    expect(ok("litecoin", "LQTpS3VaYTjCr4s9Y1t5zbeY26zevf7Fb4")).toBe(false);
    expect(ok("litecoin", "1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa")).toBe(false);
    expect(ok("litecoin", "bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4")).toBe(false);
  });

  it("valida Dogecoin y rechaza checksum y red equivocada", () => {
    expect(ok("dogecoin", "DH5yaieqoZN36fDVciNyRueRGvGLR3mr7L")).toBe(true);
    expect(ok("dogecoin", "DH5yaieqoZN36fDVciNyRueRGvGLR3mr7M")).toBe(false);
    const r = validateForChain("dogecoin", "1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toMatch(/Bitcoin/);
  });
});

describe("EVM y EIP-55", () => {
  // Vectores del propio EIP-55.
  const MIXED = [
    "0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed",
    "0xfB6916095ca1df60bB79Ce92cE3Ea74c37c5d359",
    "0xdbF03B407c01E7cD3CBea99509d93f8DDDC8C6FB",
    "0xD1220A0cf47c7B9Be7A2E6BA89F429762e7b9aDb",
  ];
  const UPPER = ["0x52908400098527886E0F7030069857D2E4169EE7", "0x8617E340B3D01FA5F11F306F4090FD50E238070D"];
  const LOWER = ["0xde709f2102306220921060314715629080e2fb77", "0x27b1fdb04752bbc536007a920d24acb045561c26"];

  it("calcula el checksum EIP-55", () => {
    for (const a of [...MIXED, ...UPPER, ...LOWER]) expect(toChecksumAddress(a.toLowerCase())).toBe(a);
  });

  it("acepta checksum correcto, todo minúsculas y todo mayúsculas, y normaliza", () => {
    for (const a of [...MIXED, ...UPPER, ...LOWER]) expect(validateEvmAddress(a)).toEqual({ ok: true, normalized: a, kind: "address" });
    expect(validateEvmAddress("0xd8da6bf26964af9d7eed9e03e53415d37aa96045")).toEqual({
      ok: true,
      normalized: "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045",
      kind: "address",
    });
  });

  it("rechaza checksum de mayúsculas incorrecto, longitudes malas y nombres ENS", () => {
    const r = validateEvmAddress("0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAeD");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toMatch(/EIP-55/);
    expect(validateEvmAddress("0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeA").ok).toBe(false);
    const ens = validateEvmAddress("vitalik.eth");
    expect(ens.ok).toBe(false);
    if (!ens.ok) expect(ens.reason).toMatch(/ENS/);
  });

  it("una dirección 0x es válida en todas las redes EVM", () => {
    expect(detectChains("0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045")).toEqual(EVM_CHAIN_IDS);
    expect(EVM_CHAIN_IDS.slice(0, 6)).toEqual(["ethereum", "arbitrum", "optimism", "base", "polygon", "bsc"]);
    expect(EVM_CHAIN_IDS).toEqual(expect.arrayContaining(["avalanche", "hyperevm", "hedera", "cronos", "mantle", "sonic", "linea"]));
  });
});

describe("Solana, XRP y Tron", () => {
  it("Solana: base58 de 32 bytes", () => {
    expect(ok("solana", "86xCnPeV69n6t3DnyGvkKobf9FdN2H9oiVDdaMpo2MMY")).toBe(true);
    expect(ok("solana", "So11111111111111111111111111111111111111112")).toBe(true);
    expect(ok("solana", "86xCnPeV69n6t3DnyGvkKobf9FdN2H9oiVDdaMpo2MM0")).toBe(false); // '0' no existe en base58
    expect(ok("solana", "86xCnPeV69n6t3DnyGvkKobf9FdN2H9o")).toBe(false); // no son 32 bytes
    expect(ok("solana", "toly.sol")).toBe(false);
    const r = validateForChain("solana", "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045");
    expect(r.ok).toBe(false);
  });

  it("XRP: alfabeto de Ripple con checksum", () => {
    expect(ok("xrp", "rEb8TK3gBgk5auZkwc6sHnwrGVJH8DuaLh")).toBe(true);
    expect(ok("xrp", "rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh")).toBe(true);
    expect(ok("xrp", "rEb8TK3gBgk5auZkwc6sHnwrGVJH8DuaLj")).toBe(false);
    expect(ok("xrp", "1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa")).toBe(false);
    const x = validateForChain("xrp", "X7AcgcsBL6XDcUb289X4mJ8djcdyKaB5hJDWMArnXr61cqZ");
    expect(x.ok).toBe(false);
  });

  it("Tron: base58check con versión 0x41", () => {
    expect(ok("tron", "TNaRAoLUyYEV2uF7GUrzSjRQTU8v5ZJ5VR")).toBe(true);
    expect(ok("tron", "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t")).toBe(true);
    expect(ok("tron", "TNaRAoLUyYEV2uF7GUrzSjRQTU8v5ZJ5VS")).toBe(false);
    expect(ok("tron", "1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa")).toBe(false);
  });

  it("detecta la red de cada formato sin ambigüedad", () => {
    expect(detectChains("1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa")).toEqual(["bitcoin"]);
    expect(detectChains("LQTpS3VaYTjCr4s9Y1t5zbeY26zevf7Fb3")).toEqual(["litecoin"]);
    expect(detectChains("DH5yaieqoZN36fDVciNyRueRGvGLR3mr7L")).toEqual(["dogecoin"]);
    expect(detectChains("86xCnPeV69n6t3DnyGvkKobf9FdN2H9oiVDdaMpo2MMY")).toEqual(["solana"]);
    expect(detectChains("rEb8TK3gBgk5auZkwc6sHnwrGVJH8DuaLh")).toEqual(["xrp"]);
    expect(detectChains("TNaRAoLUyYEV2uF7GUrzSjRQTU8v5ZJ5VR")).toEqual(["tron"]);
    expect(detectChains("hola")).toEqual([]);
  });

  it("Hedera: id de cuenta 0.0.x (con o sin código de control) o dirección 0x…", () => {
    expect(detectChains("0.0.7290960")).toEqual(["hedera"]);
    expect(validateForChain("hedera", "0.0.7290960-abcde")).toEqual({ ok: true, normalized: "0.0.7290960", kind: "address" });
    expect(ok("hedera", "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045")).toBe(true);
    for (const bad of ["0.0.0", "0.0.012", "0.0.", "1.0.5", "0.0.5/../x"]) expect(ok("hedera", bad), bad).toBe(false);
    const wrong = validateForChain("ethereum", "0.0.7290960");
    expect(wrong.ok).toBe(false);
    if (!wrong.ok) expect(wrong.reason).toMatch(/es de Hedera, no de Ethereum/);
  });

  it("todas las redes tienen metadatos coherentes, lector y precio de su moneda", () => {
    expect(new Set(CHAINS.map((c) => c.id)).size).toBe(CHAINS.length);
    for (const c of CHAINS) {
      const adapter = getAdapter(c.id);
      expect([adapter?.name, adapter?.nativeSymbol], c.id).toEqual([c.name, c.nativeSymbol]);
      expect(NATIVE_COINGECKO[c.id], c.id).toBeTruthy();
      expect(c.explorer, c.id).toMatch(/^https:\/\/.+\{a\}$/);
    }
  });

  it("las redes sin logo dibujado tienen su imagen en public/chains", () => {
    const drawn = ["bitcoin", "ethereum", "arbitrum", "optimism", "base", "polygon", "bsc", "solana", "litecoin", "dogecoin", "xrp", "tron"];
    for (const c of CHAINS) if (!drawn.includes(c.id)) expect(existsSync(`public/chains/${c.id}.webp`), c.id).toBe(true);
  });

  it("los tokens catalogados tienen contrato válido y sin repetir en su red", () => {
    for (const [chain, tokens] of Object.entries(EVM_TOKENS)) {
      expect(EVM_CHAIN_IDS).toContain(chain);
      for (const tk of tokens) expect(validateEvmAddress(tk.contract), `${chain} ${tk.symbol}`).toMatchObject({ ok: true, normalized: tk.contract });
      expect(new Set(tokens.map((tk) => tk.contract)).size, chain).toBe(tokens.length);
    }
  });
});

describe("validateForChain bloquea secretos", () => {
  it("una frase semilla o clave privada nunca pasa como dirección", () => {
    const r = validateForChain("ethereum", "0x4c0883a69102937d6231471b5dbb6204fe5129617082792ae468d01a3f362318");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toMatch(/clave privada/);
    expect(validateForChain("bitcoin", "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about").ok).toBe(false);
  });
});

describe("QA: vectores negativos adicionales", () => {
  const root = HDKey.fromMasterSeed(new Uint8Array(32).fill(9));

  it.each([
    "bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kemeawh", // BIP-350: v0 con checksum bech32m
    "bc1zw508d6qejxtdg4y5r3zarvary0c5xw7kg3g4ty", // BIP-350: v2 con checksum bech32
    "bc1gmk9yu", // BIP-350: programa vacío
    "bc1pw508d6qejxtdg4y5r3zarvary0c5xw7kt5nd6y", // v1 de 40 bytes: no es taproot
    "tb1pqqqqp399et2xygdj5xreqhjjvcmzhxw4aywxecjdzew6hylgvsesf3hn0c", // taproot de testnet
  ])("Bitcoin rechaza %s", (addr) => {
    expect(validateForChain("bitcoin", addr).ok).toBe(false);
  });

  it("xpub: acepta la de cuenta (profundidad 3) y la raíz (Electrum) y rechaza otras profundidades", () => {
    expect(validateForChain("bitcoin", root.derive("m/84'/0'/0'").publicExtendedKey)).toMatchObject({ ok: true, kind: "xpub" });
    expect(validateForChain("bitcoin", root.publicExtendedKey)).toMatchObject({ ok: true, kind: "xpub" });
    const branch = validateForChain("bitcoin", root.derive("m/84'/0'/0'/0").publicExtendedKey);
    expect(branch.ok).toBe(false);
    if (!branch.ok) expect(branch.reason).toMatch(/cuenta/);
    expect(validateForChain("bitcoin", root.derive("m/84'").publicExtendedKey).ok).toBe(false);
  });

  it("xpub de testnet (tpub) se rechaza con un mensaje claro", () => {
    const tpub = HDKey.fromMasterSeed(new Uint8Array(32).fill(9), { private: 0x04358394, public: 0x043587cf }).publicExtendedKey;
    const r = validateForChain("bitcoin", tpub);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toMatch(/testnet/);
  });

  it("una frase de 24 palabras (más de 140 caracteres) recibe el aviso de secreto, no «demasiado largo»", () => {
    const r = validateForChain("bitcoin", `${"abandon ".repeat(23)}art`);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toMatch(/frase semilla/);
  });

  it("XRP: rechaza checksum malo y Tron: rechaza una dirección de Bitcoin con T delante", () => {
    expect(ok("xrp", "rrrrrrrrrrrrrrrrrrrrrhoLvTp")).toBe(true); // ACCOUNT_ZERO
    expect(ok("xrp", "rrrrrrrrrrrrrrrrrrrrrhoLvTq")).toBe(false);
    expect(ok("tron", "T1A1zP1eP5QGefi2DMPTfTL5SLmv7Divf")).toBe(false);
  });
});

describe("unidades", () => {
  it("divide por los decimales sin perder precisión en enteros grandes", () => {
    expect(unitsToNumber("5801590281237777884", 18)).toBeCloseTo(5.801590281237778, 12);
    expect(unitsToNumber("0x2365826e5ef57f9", 18)).toBeCloseTo(0.15941176090790093, 12);
    expect(unitsToNumber("1", 6)).toBe(0.000001);
    expect(unitsToNumber("0", 18)).toBe(0);
    expect(unitsToNumber("basura", 18)).toBe(0);
    expect(unitsToNumber("123", 0)).toBe(123);
  });
});
