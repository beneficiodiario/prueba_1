import { describe, expect, it } from "vitest";
import { EVM_CHAIN_IDS, getAdapter } from "./index";

/**
 * Comprobación contra las fuentes públicas reales (no se ejecuta por defecto):
 *   LIVE=1 npx vitest run src/server/chains/live.test.ts
 */
const CASES: { chain: string; address: string; note: string }[] = [
  { chain: "bitcoin", address: "1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa", note: "génesis de Satoshi" },
  { chain: "bitcoin", address: "bc1qgdjqv0av3q56jvd82tkdjpy7gdp9ut8tlqmgrpmv24sq90ecnvqqjwvw97", note: "bech32 P2WSH (Bitfinex cold)" },
  { chain: "bitcoin", address: "zpub6rFR7y4Q2AijBEqTUquhVz398htDFrtymD9xYYfG1m4wAcvPhXNfE3EfH1r1ADqtfSdVCToUG868RvUUkgDKf31mGDtKsAYz2oz2AGutZYs", note: "zpub del vector BIP-84" },
  { chain: "ethereum", address: "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045", note: "vitalik.eth" },
  { chain: "arbitrum", address: "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045", note: "vitalik.eth" },
  { chain: "optimism", address: "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045", note: "vitalik.eth" },
  { chain: "base", address: "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045", note: "vitalik.eth" },
  { chain: "polygon", address: "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045", note: "vitalik.eth" },
  { chain: "bsc", address: "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045", note: "vitalik.eth" },
  ...EVM_CHAIN_IDS.slice(6).map((chain) => ({ chain, address: "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045", note: "vitalik.eth" })),
  { chain: "hedera", address: "0.0.7290960", note: "vitalik.eth por id de cuenta" },
  { chain: "solana", address: "86xCnPeV69n6t3DnyGvkKobf9FdN2H9oiVDdaMpo2MMY", note: "toly.sol" },
  { chain: "litecoin", address: "LQTpS3VaYTjCr4s9Y1t5zbeY26zevf7Fb3", note: "dirección pública conocida" },
  { chain: "dogecoin", address: "DH5yaieqoZN36fDVciNyRueRGvGLR3mr7L", note: "dirección pública conocida" },
  { chain: "xrp", address: "rEb8TK3gBgk5auZkwc6sHnwrGVJH8DuaLh", note: "dirección pública conocida" },
  { chain: "tron", address: "TNaRAoLUyYEV2uF7GUrzSjRQTU8v5ZJ5VR", note: "dirección pública conocida" },
];

describe.skipIf(!process.env.LIVE)("lectura real de cadenas públicas", () => {
  for (const c of CASES) {
    it(`${c.chain}: ${c.note}`, { timeout: 120_000 }, async () => {
      const adapter = getAdapter(c.chain);
      expect(adapter).toBeDefined();
      const started = Date.now();
      const balances = await adapter!.fetchBalances(c.address);
      const native = balances[0];
      const priced = balances.filter((b) => b.coingeckoId || b.usdPrice).slice(0, 6);
      console.log(
        `[live] ${c.chain} ${c.note}: ${native.amount} ${native.symbol} · ${balances.length - 1} tokens · ${Date.now() - started} ms · ` +
          priced.map((b) => `${b.symbol}=${b.amount.toPrecision(6)}${b.usdPrice ? ` ($${b.usdPrice})` : ""}`).join(", "),
      );
      expect(native.amount).toBeGreaterThanOrEqual(0);
      expect(Number.isFinite(native.amount)).toBe(true);
    });
  }
});
