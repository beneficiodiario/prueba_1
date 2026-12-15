import { z } from "zod";
import { handleApi, parseOrThrow } from "@/server/api";
import { tr } from "@/server/i18n";
import { searchAssets, type AssetSearchResult } from "@/server/market";
import { getPopularAssets } from "@/server/market/popular";
import { assertRateLimit } from "@/server/rate-limit";
import { requireApiUser } from "@/server/session";

const querySchema = z.object({
  q: z.string().trim().max(64, { error: () => tr("Búsqueda demasiado larga.", "That search is too long.") }).default(""),
  /** "funds" agrupa ETF y fondos (pestaña "ETF y fondos"). */
  kind: z.enum(["crypto", "stock", "etf", "fund", "commodity", "funds", "all"]).default("all"),
});

/** Búsqueda en dos proveedores con reintentos: holgura sobre el límite por defecto. */
export const maxDuration = 30;

/** GET /api/market/search?q=&kind= → AssetSearchResult[] (sin `q`: sugerencias populares). Sin coste en Redis. */
export const GET = handleApi(async (req) => {
  const user = await requireApiUser();
  await assertRateLimit(`market-search:${user.id}`, { limit: 60, windowMs: 60_000, shared: false });
  const url = new URL(req.url);
  const { q, kind } = parseOrThrow(querySchema, {
    q: url.searchParams.get("q") ?? undefined,
    kind: url.searchParams.get("kind") || undefined,
  });

  if (q.length === 0) {
    if (kind === "crypto") return getPopularAssets("crypto");
    if (kind === "stock") return getPopularAssets("stock");
    if (kind === "funds" || kind === "etf" || kind === "fund") return getPopularAssets("funds");
    return [] satisfies AssetSearchResult[];
  }
  if (kind === "funds") {
    const [etf, fund] = await Promise.all([searchAssets(q, "etf"), searchAssets(q, "fund")]);
    return [...etf, ...fund];
  }
  return searchAssets(q, kind === "all" ? undefined : kind);
});
