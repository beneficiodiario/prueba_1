import "server-only";
import { currentLang } from "@/server/i18n";
import { unitsToNumber } from "./encoding";
import { fetchJson, sleep, withFallback } from "./http";
import { NATIVE_COINGECKO, TRON_TOKENS } from "./tokens";
import { validateTronAddress, validateXrpAddress } from "./validate";
import { ChainReadError, type ChainAdapter, type TokenBalance } from "./types";

/* ------------------------------------------------------------------ */
/* XRP Ledger                                                          */
/* ------------------------------------------------------------------ */

const XRPL_RPCS = ["https://xrplcluster.com/", "https://s1.ripple.com:51234/", "https://s2.ripple.com:51234/"];

/** Respuesta de `account_info` → XRP. Una cuenta no activada (actNotFound) tiene saldo 0. */
export function parseXrpAccountInfo(json: unknown): number {
  const result = (json as { result?: { account_data?: { Balance?: unknown }; error?: string; status?: string } } | null)?.result;
  if (!result) throw new Error("Respuesta no válida");
  if (result.error === "actNotFound") return 0;
  if (result.error) throw new Error(`XRPL: ${result.error}`);
  const drops = result.account_data?.Balance;
  if (typeof drops !== "string" || !/^\d+$/.test(drops)) throw new Error("Respuesta no válida");
  return unitsToNumber(drops, 6);
}

export const xrpAdapter: ChainAdapter = {
  id: "xrp",
  name: "XRP Ledger",
  nativeSymbol: "XRP",
  validate: validateXrpAddress,
  async fetchBalances(address) {
    const v = validateXrpAddress(address, currentLang());
    if (!v.ok) throw new ChainReadError(v.reason);
    const xrp = await withFallback(
      XRPL_RPCS.map((url) => ({
        name: new URL(url).host,
        key: url,
        run: async () =>
          parseXrpAccountInfo(
            await fetchJson(url, { body: { method: "account_info", params: [{ account: v.normalized, ledger_index: "validated" }] } }),
          ),
      })),
    );
    return [{ symbol: "XRP", name: "XRP", amount: xrp, coingeckoId: NATIVE_COINGECKO.xrp, contract: null, logoUrl: null, usdPrice: null }];
  },
};

/* ------------------------------------------------------------------ */
/* Tron                                                                */
/* ------------------------------------------------------------------ */

/** Respuesta de TronGrid `GET /v1/accounts/:addr` → TRX + TRC-20 catalogados. */
export function parseTronAccount(json: unknown): TokenBalance[] {
  const j = json as { success?: boolean; data?: { balance?: unknown; trc20?: Record<string, string>[] }[] } | null;
  if (!j || !Array.isArray(j.data)) throw new Error("Respuesta no válida");
  const account = j.data[0];
  const trx = typeof account?.balance === "number" ? account.balance / 1e6 : 0;
  const out: TokenBalance[] = [
    { symbol: "TRX", name: "Tron", amount: trx, coingeckoId: NATIVE_COINGECKO.tron, contract: null, logoUrl: null, usdPrice: null },
  ];
  const known = new Map(TRON_TOKENS.map((t) => [t.contract, t]));
  for (const entry of account?.trc20 ?? []) {
    for (const [contract, raw] of Object.entries(entry ?? {})) {
      const tk = known.get(contract);
      if (!tk || typeof raw !== "string" || !/^\d+$/.test(raw)) continue;
      const amount = unitsToNumber(raw, tk.decimals);
      if (amount > 0) {
        out.push({ symbol: tk.symbol, name: tk.name, amount, coingeckoId: tk.coingeckoId, contract, logoUrl: null, usdPrice: null });
      }
    }
  }
  return out;
}

export const tronAdapter: ChainAdapter = {
  id: "tron",
  name: "Tron",
  nativeSymbol: "TRX",
  validate: validateTronAddress,
  async fetchBalances(address) {
    const v = validateTronAddress(address, currentLang());
    if (!v.ok) throw new ChainReadError(v.reason);
    const url = `https://api.trongrid.io/v1/accounts/${v.normalized}`;
    // TronGrid sin clave suspende unos segundos si hay picos: un reintento pausado.
    return withFallback([
      { name: "TronGrid", run: async () => parseTronAccount(await fetchJson(url)) },
      {
        name: "TronGrid",
        run: async () => {
          await sleep(1500);
          return parseTronAccount(await fetchJson(url));
        },
      },
    ]);
  },
};
