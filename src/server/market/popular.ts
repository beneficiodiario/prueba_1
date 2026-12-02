import "server-only";
import { searchAssets } from "./index";
import type { AssetSearchKind, AssetSearchResult } from "./types";

/**
 * Sugerencias antes de escribir. Se resuelven con la búsqueda real (cacheada)
 * para que los ids sean válidos en el proveedor.
 */

export type PopularGroup = "crypto" | "stock" | "funds";

const POPULAR: Record<PopularGroup, Array<{ query: string; kind: AssetSearchKind; match: (r: AssetSearchResult) => boolean }>> = {
  crypto: [
    { query: "bitcoin", kind: "crypto", match: (r) => r.providerId === "bitcoin" || r.symbol === "BTC-USD" },
    { query: "ethereum", kind: "crypto", match: (r) => r.providerId === "ethereum" || r.symbol === "ETH-USD" },
    { query: "solana", kind: "crypto", match: (r) => r.providerId === "solana" || r.symbol === "SOL-USD" },
  ],
  stock: [
    { query: "AAPL", kind: "stock", match: (r) => r.symbol === "AAPL" },
    { query: "NVDA", kind: "stock", match: (r) => r.symbol === "NVDA" },
    { query: "MSFT", kind: "stock", match: (r) => r.symbol === "MSFT" },
    { query: "SAN.MC", kind: "stock", match: (r) => r.symbol === "SAN.MC" },
  ],
  funds: [
    { query: "VWCE", kind: "etf", match: (r) => r.symbol === "VWCE.DE" },
    { query: "iShares Core MSCI World", kind: "etf", match: (r) => r.symbol === "IWDA.AS" || r.symbol === "EUNL.DE" },
    { query: "CSPX", kind: "etf", match: (r) => r.symbol === "SXR8.DE" || r.symbol === "CSPX.AS" || r.symbol === "CSPX.L" },
  ],
};

export async function getPopularAssets(group: PopularGroup): Promise<AssetSearchResult[]> {
  const found = await Promise.all(
    POPULAR[group].map(async (p) => {
      const results = await searchAssets(p.query, p.kind);
      return results.find(p.match) ?? null;
    }),
  );
  return found.filter((r): r is AssetSearchResult => r !== null);
}
