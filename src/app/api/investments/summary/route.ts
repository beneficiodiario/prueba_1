import { getPortfolioSafe } from "@/features/investments/service";
import { handleApi } from "@/server/api";
import { assertRateLimit } from "@/server/rate-limit";
import { requireApiUser } from "@/server/session";
import { getUserSettings } from "@/server/settings";

/** Una cotización en frío puede encadenar respaldos de varios proveedores. */
export const maxDuration = 30;

/**
 * GET /api/investments/summary → cartera completa con cotizaciones en vivo (la consulta
 * el cliente cada 2 minutos con la pestaña visible). Coste en Redis por consulta:
 * sesión + ajustes (1) + activos y operaciones (2) + 1 MGET de mercado (+ 1 MULTI/EXEC
 * solo si se renovó algo en la caché). El límite de uso es en memoria (sin coste).
 */
export const GET = handleApi(async () => {
  const user = await requireApiUser();
  await assertRateLimit(`investments-summary:${user.id}`, { limit: 30, windowMs: 60_000, shared: false });
  const { baseCurrency } = await getUserSettings(user.id);
  return getPortfolioSafe(user.id, baseCurrency);
});
