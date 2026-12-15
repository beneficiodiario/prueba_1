import "server-only";
import { currentLang } from "@/server/i18n";
import { jsonRpc, withFallback } from "./http";
import { NATIVE_COINGECKO, SOLANA_TOKENS } from "./tokens";
import { validateSolanaAddress } from "./validate";
import { ChainReadError, UNLISTED_SPL_NAME, type ChainAdapter, type TokenBalance } from "./types";

/** getBalance funciona en ambos; getTokenAccountsByOwner solo en el RPC público oficial (verificado 2026-12-02). */
const BALANCE_RPCS = ["https://api.mainnet-beta.solana.com", "https://solana-rpc.publicnode.com"];
const TOKEN_RPCS = ["https://api.mainnet-beta.solana.com"];
const TOKEN_PROGRAMS = ["TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb"];

/** Respuesta de getBalance → SOL. */
export function parseSolBalance(result: unknown): number {
  const value = (result as { value?: unknown } | null)?.value;
  if (typeof value !== "number") throw new Error("Respuesta no válida");
  return value / 1e9;
}

interface ParsedTokenAccount {
  account?: { data?: { parsed?: { info?: { mint?: string; tokenAmount?: { amount?: string; decimals?: number; uiAmountString?: string } } } } };
}

/** Suma por mint los saldos de getTokenAccountsByOwner (jsonParsed). */
export function parseSplTokenAccounts(result: unknown): Map<string, { amount: number; decimals: number }> {
  const list = (result as { value?: unknown } | null)?.value;
  if (!Array.isArray(list)) throw new Error("Respuesta no válida");
  const out = new Map<string, { amount: number; decimals: number }>();
  for (const acc of list as ParsedTokenAccount[]) {
    const info = acc.account?.data?.parsed?.info;
    const mint = info?.mint;
    const ui = Number(info?.tokenAmount?.uiAmountString);
    if (!mint || !Number.isFinite(ui) || ui <= 0) continue;
    const prev = out.get(mint);
    out.set(mint, { amount: (prev?.amount ?? 0) + ui, decimals: info?.tokenAmount?.decimals ?? 0 });
  }
  return out;
}

/** Saldos SPL → TokenBalance; los mints no catalogados quedan sin precio (ocultos por defecto). */
export function splToBalances(byMint: Map<string, { amount: number; decimals: number }>): TokenBalance[] {
  const known = new Map(SOLANA_TOKENS.map((t) => [t.contract, t]));
  const out: TokenBalance[] = [];
  for (const [mint, { amount }] of byMint) {
    const k = known.get(mint);
    out.push({
      symbol: k?.symbol ?? `${mint.slice(0, 4)}…${mint.slice(-4)}`,
      name: k?.name ?? UNLISTED_SPL_NAME,
      amount,
      coingeckoId: k?.coingeckoId ?? null,
      contract: mint,
      logoUrl: null,
      usdPrice: null,
    });
  }
  out.sort((a, b) => Number(b.coingeckoId !== null) - Number(a.coingeckoId !== null));
  return out.slice(0, 150);
}

export const solanaAdapter: ChainAdapter = {
  id: "solana",
  name: "Solana",
  nativeSymbol: "SOL",
  validate: validateSolanaAddress,
  async fetchBalances(address) {
    const v = validateSolanaAddress(address, currentLang());
    if (!v.ok) throw new ChainReadError(v.reason);
    const owner = v.normalized;
    const sol = await withFallback(
      BALANCE_RPCS.map((url) => ({
        name: new URL(url).host,
        key: url,
        run: async () => parseSolBalance(await jsonRpc(url, "getBalance", [owner, { commitment: "confirmed" }])),
      })),
    );
    const byMint = new Map<string, { amount: number; decimals: number }>();
    for (const programId of TOKEN_PROGRAMS) {
      const accounts = await withFallback(
        TOKEN_RPCS.map((url) => ({
          name: "Solana RPC",
          run: async () =>
            parseSplTokenAccounts(
              await jsonRpc(url, "getTokenAccountsByOwner", [owner, { programId }, { encoding: "jsonParsed", commitment: "confirmed" }], 20_000),
            ),
        })),
      );
      for (const [mint, entry] of accounts) {
        const prev = byMint.get(mint);
        byMint.set(mint, { amount: (prev?.amount ?? 0) + entry.amount, decimals: entry.decimals });
      }
    }
    return [
      { symbol: "SOL", name: "Solana", amount: sol, coingeckoId: NATIVE_COINGECKO.solana, contract: null, logoUrl: null, usdPrice: null },
      ...splToBalances(byMint),
    ];
  },
};
