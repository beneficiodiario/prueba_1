import "server-only";
import { currentLang } from "@/server/i18n";
import { unitsToNumber } from "./encoding";
import { HttpError, fetchJson, withFallback } from "./http";
import { HEDERA_TOKENS, NATIVE_COINGECKO } from "./tokens";
import { ChainReadError, type ChainAdapter, type TokenBalance } from "./types";
import { validateHederaAccount } from "./validate";

/**
 * Hedera se lee del Mirror Node público, no por RPC EVM: es la única fuente que entiende
 * tanto los ids de cuenta (0.0.x) como las direcciones 0x… y que da los tokens HTS.
 */
const MIRROR_NODE = "https://mainnet.mirrornode.hedera.com";
/** La cuenta trae como mucho estos tokens; si llega al tope, los del catálogo se piden uno a uno. */
const ACCOUNT_TOKENS_LIMIT = 100;

interface TokenRow {
  token_id?: unknown;
  balance?: unknown;
}

const units = (v: unknown): string => {
  if (typeof v !== "number" || !Number.isFinite(v) || v < 0) throw new Error("Respuesta no válida");
  return String(Math.trunc(v));
};

/** Respuesta de `GET /api/v1/accounts/:id` → HBAR (8 decimales) y tokens HTS catalogados. */
export function parseHederaAccount(json: unknown): { balances: TokenBalance[]; truncated: boolean } {
  const balance = (json as { balance?: { balance?: unknown; tokens?: TokenRow[] } } | null)?.balance;
  if (!balance) throw new Error("Respuesta no válida");
  const tokens = Array.isArray(balance.tokens) ? balance.tokens : [];
  return { balances: [hbar(unitsToNumber(units(balance.balance), 8)), ...parseHederaTokens(tokens)], truncated: tokens.length >= ACCOUNT_TOKENS_LIMIT };
}

function parseHederaTokens(rows: TokenRow[]): TokenBalance[] {
  const byId = new Map(rows.map((r) => [r.token_id, r.balance]));
  return HEDERA_TOKENS.flatMap((tk) => {
    const raw = byId.get(tk.contract);
    const amount = raw === undefined ? 0 : unitsToNumber(units(raw), tk.decimals);
    return amount > 0 ? [{ symbol: tk.symbol, name: tk.name, amount, coingeckoId: tk.coingeckoId, contract: tk.contract, logoUrl: null, usdPrice: null }] : [];
  });
}

function hbar(amount: number): TokenBalance {
  return { symbol: "HBAR", name: "Hedera", amount, coingeckoId: NATIVE_COINGECKO.hedera, contract: null, logoUrl: null, usdPrice: null };
}

async function readAccount(account: string): Promise<TokenBalance[]> {
  let json: unknown;
  try {
    json = await fetchJson(`${MIRROR_NODE}/api/v1/accounts/${account}?transactions=false`);
  } catch (error) {
    // Una dirección 0x… que nunca ha recibido nada en Hedera todavía no tiene cuenta: saldo 0.
    if (error instanceof HttpError && error.status === 404) return [hbar(0)];
    throw error;
  }
  const { balances, truncated } = parseHederaAccount(json);
  if (!truncated) return balances;
  const rows = await Promise.all(
    HEDERA_TOKENS.map((tk) => fetchJson<{ tokens?: TokenRow[] }>(`${MIRROR_NODE}/api/v1/accounts/${account}/tokens?token.id=${tk.contract}&limit=1`)),
  );
  return [balances[0], ...parseHederaTokens(rows.flatMap((r) => r.tokens ?? []))];
}

export const hederaAdapter: ChainAdapter = {
  id: "hedera",
  name: "Hedera",
  nativeSymbol: "HBAR",
  validate: validateHederaAccount,
  async fetchBalances(address) {
    const v = validateHederaAccount(address, currentLang());
    if (!v.ok) throw new ChainReadError(v.reason);
    return withFallback([{ name: "Hedera Mirror Node", run: () => readAccount(v.normalized) }]);
  },
};
