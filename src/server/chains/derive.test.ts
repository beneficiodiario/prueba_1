import { describe, expect, it, vi } from "vitest";
import { HDKey } from "@scure/bip32";
import { pbkdf2 } from "@noble/hashes/pbkdf2.js";
import { sha512 } from "@noble/hashes/sha2.js";
import { createXpubDeriver, mapLimit, scanWithGapLimit, type AddressStats } from "./derive";
import { parseXpub, validateBitcoin } from "./validate";
import { XPUB_TIMEOUT_MESSAGE, scanXpubBalance } from "./utxo";

/** Vector oficial BIP-84 (mnemónico "abandon … about"), cuenta 0. */
const BIP84_ZPUB =
  "zpub6rFR7y4Q2AijBEqTUquhVz398htDFrtymD9xYYfG1m4wAcvPhXNfE3EfH1r1ADqtfSdVCToUG868RvUUkgDKf31mGDtKsAYz2oz2AGutZYs";
const MNEMONIC = "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about";

/** Semilla BIP-39 (solo en el test, para reproducir los vectores publicados). */
function seed(): Uint8Array {
  return pbkdf2(sha512, new TextEncoder().encode(MNEMONIC), new TextEncoder().encode("mnemonic"), { c: 2048, dkLen: 64 });
}

function accountXpub(path: string, versions?: { public: number; private: number }): string {
  return HDKey.fromMasterSeed(seed(), versions).derive(path).publicExtendedKey;
}

describe("derivación desde claves públicas extendidas", () => {
  it("BIP-84: zpub publicado → direcciones de recepción y cambio", () => {
    const d = createXpubDeriver(BIP84_ZPUB);
    expect(d.candidateScripts).toEqual(["p2wpkh"]);
    expect(d.address("p2wpkh", 0, 0)).toBe("bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu");
    expect(d.address("p2wpkh", 0, 1)).toBe("bc1qnjg0jd8228aq7egyzacy8cys3knf9xvrerkf9g");
    expect(d.address("p2wpkh", 1, 0)).toBe("bc1q8c6fshw2dlwun7ekn9qwf37cu2rn755upcp6el");
  });

  it("BIP-84: la zpub derivada del mnemónico coincide con la publicada", () => {
    expect(accountXpub("m/84'/0'/0'", { public: 0x04b24746, private: 0x04b2430c })).toBe(BIP84_ZPUB);
  });

  it("BIP-44: xpub → P2PKH (1LqBGSKu…)", () => {
    const xpub = accountXpub("m/44'/0'/0'");
    expect(xpub.startsWith("xpub")).toBe(true);
    const d = createXpubDeriver(xpub);
    expect(d.address("p2pkh", 0, 0)).toBe("1LqBGSKuX5yYUonjxT5qGfpUsXKYYWeabA");
    // Una xpub "genérica" (como las de Ledger Live) admite los cuatro tipos y se detecta al leer.
    expect(d.candidateScripts).toEqual(["p2wpkh", "p2pkh", "p2sh-p2wpkh", "p2tr"]);
  });

  it("BIP-49: ypub → P2SH-P2WPKH (37VucYSa…)", () => {
    const ypub = accountXpub("m/49'/0'/0'", { public: 0x049d7cb2, private: 0x049d7878 });
    expect(ypub.startsWith("ypub")).toBe(true);
    const d = createXpubDeriver(ypub);
    expect(d.candidateScripts).toEqual(["p2sh-p2wpkh"]);
    expect(d.address("p2sh-p2wpkh", 0, 0)).toBe("37VucYSaXLCAsxYyAPfbSi9eh4iEcbShgf");
  });

  it("BIP-86: xpub de cuenta taproot → bc1p5cyx…", () => {
    const d = createXpubDeriver(accountXpub("m/86'/0'/0'"));
    expect(d.address("p2tr", 0, 0)).toBe("bc1p5cyxnuxmeuwuvkwfem96lqzszd02n6xdcjrs20cac6yqjjwudpxqkedrcr");
  });

  it("rechaza claves privadas extendidas", () => {
    const xprv = HDKey.fromMasterSeed(seed()).derive("m/84'/0'/0'").privateExtendedKey;
    const parsed = parseXpub(xprv);
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.reason).toMatch(/PRIVADA/);
    expect(() => createXpubDeriver(xprv)).toThrow();
    expect(validateBitcoin(xprv).ok).toBe(false);
  });

  it("valida xpub/ypub/zpub y detecta checksum roto", () => {
    expect(validateBitcoin(BIP84_ZPUB)).toEqual({ ok: true, normalized: BIP84_ZPUB, kind: "xpub" });
    const broken = BIP84_ZPUB.slice(0, -1) + (BIP84_ZPUB.endsWith("s") ? "t" : "s");
    expect(validateBitcoin(broken).ok).toBe(false);
  });
});

describe("escaneo con gap limit", () => {
  function fakeStats(used: Record<number, number>, calls: string[]) {
    return async (address: string): Promise<AddressStats> => {
      calls.push(address);
      const i = Number(address.replace("addr", ""));
      return i in used ? { txCount: 1, balance: used[i] } : { txCount: 0, balance: 0 };
    };
  }

  it("sigue escaneando mientras aparezcan direcciones usadas dentro del hueco", async () => {
    const calls: string[] = [];
    const r = await scanWithGapLimit((i) => `addr${i}`, fakeStats({ 0: 100, 1: 50, 5: 0, 24: 7 }, calls), { gapLimit: 20 });
    expect(r.balance).toBe(157);
    expect(r.lastUsedIndex).toBe(24);
    expect(r.usedAddresses).toBe(4);
    expect(r.scanned).toBe(45); // 0..44: 20 vacías tras la 24
    expect(new Set(calls).size).toBe(45);
  });

  it("una cuenta vacía solo consulta gapLimit direcciones", async () => {
    const calls: string[] = [];
    const r = await scanWithGapLimit((i) => `addr${i}`, fakeStats({}, calls), { gapLimit: 20 });
    expect(r).toEqual({ balance: 0, lastUsedIndex: -1, scanned: 20, usedAddresses: 0 });
  });

  it("no encuentra direcciones más allá del hueco", async () => {
    const r = await scanWithGapLimit((i) => `addr${i}`, fakeStats({ 0: 1, 21: 999 }, []), { gapLimit: 20 });
    expect(r.balance).toBe(1);
    expect(r.scanned).toBe(21);
  });

  it("respeta el tope de direcciones", async () => {
    const used = Object.fromEntries(Array.from({ length: 300 }, (_, i) => [i, 1]));
    const r = await scanWithGapLimit((i) => `addr${i}`, fakeStats(used, []), { gapLimit: 20, maxAddresses: 100 });
    expect(r.scanned).toBe(100);
  });

  it("mapLimit limita la concurrencia y conserva el orden", async () => {
    let active = 0;
    let peak = 0;
    const out = await mapLimit([5, 1, 3, 2, 4], 2, async (n) => {
      active += 1;
      peak = Math.max(peak, active);
      await new Promise((r) => setTimeout(r, n));
      active -= 1;
      return n * 10;
    });
    expect(out).toEqual([50, 10, 30, 20, 40]);
    expect(peak).toBe(2);
  });

  it("xpub genérica: detecta el tipo de script usado y suma recepción + cambio", async () => {
    const xpub = accountXpub("m/84'/0'/0'"); // cuenta segwit nativa exportada con prefijo xpub (como Ledger Live)
    const d = createXpubDeriver(xpub);
    const funded = new Map([
      [d.address("p2wpkh", 0, 0), 120_000],
      [d.address("p2wpkh", 0, 3), 30_000],
      [d.address("p2wpkh", 1, 0), 5_000],
    ]);
    const seen: string[] = [];
    const result = await scanXpubBalance(xpub, {
      stats: async (a) => {
        seen.push(a);
        return funded.has(a) ? { txCount: 2, balance: funded.get(a)! } : { txCount: 0, balance: 0 };
      },
    });
    expect(result.scripts).toEqual(["p2wpkh"]);
    expect(result.sats).toBe(155_000);
    // Solo se sondean 2 direcciones de los tipos no usados.
    expect(seen.filter((a) => a.startsWith("1")).length).toBe(2);
  });

  it("xpub sin actividad en ningún tipo → 0 sin escaneo completo", async () => {
    let calls = 0;
    const result = await scanXpubBalance(accountXpub("m/44'/0'/0'"), {
      stats: async () => {
        calls += 1;
        return { txCount: 0, balance: 0 };
      },
    });
    expect(result).toEqual({ sats: 0, scripts: [] });
    expect(calls).toBe(8);
  });

  it("QA: si se agota el tiempo, falla en vez de devolver un saldo parcial", async () => {
    // Cuenta enorme: todas las direcciones con actividad. Cada petición "tarda" 1 s; el plazo es de 30 s.
    let clock = 1_000_000;
    const spy = vi.spyOn(Date, "now").mockImplementation(() => clock);
    let calls = 0;
    try {
      await expect(
        scanXpubBalance(accountXpub("m/84'/0'/0'"), {
          deadline: clock + 30_000,
          stats: async () => {
            calls += 1;
            clock += 1000;
            return { txCount: 1, balance: 1 };
          },
        }),
      ).rejects.toThrow(XPUB_TIMEOUT_MESSAGE);
    } finally {
      spy.mockRestore();
    }
    expect(calls).toBeLessThan(40);
  });

  it("QA: mapLimit deja de lanzar peticiones tras el primer fallo", async () => {
    let started = 0;
    await expect(
      mapLimit(Array.from({ length: 50 }, (_, i) => i), 3, async (i) => {
        started += 1;
        await new Promise((r) => setTimeout(r, 1));
        if (i === 0) throw new Error("caído");
        return i;
      }),
    ).rejects.toThrow("caído");
    expect(started).toBeLessThan(10);
  });
});
