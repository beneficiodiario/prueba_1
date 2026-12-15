import { z } from "zod";
import { handleApi, parseOrThrow } from "@/server/api";
import { tr } from "@/server/i18n";
import { getPriceSeriesWithCurrency, isValidProviderId } from "@/server/market";
import { assertRateLimit } from "@/server/rate-limit";
import { requireApiUser } from "@/server/session";

const querySchema = z
  .object({
    provider: z.enum(["coingecko", "yahoo"], { error: () => tr("Proveedor no válido.", "Invalid provider.") }),
    id: z.string().trim().min(1).max(80),
    range: z.enum(["1M", "3M", "6M", "1Y", "5Y", "MAX"]).default("1Y"),
  })
  .refine((v) => isValidProviderId(v.provider, v.id), { error: () => tr("Activo no válido.", "Invalid asset."), path: ["id"] });

/** Una serie larga en frío puede tardar más que el límite por defecto. */
export const maxDuration = 30;

/** GET /api/market/series?provider=&id=&range= → { currency, points, stale } */
export const GET = handleApi(async (req) => {
  const user = await requireApiUser();
  await assertRateLimit(`market-series:${user.id}`, { limit: 60, windowMs: 60_000, shared: false });
  const sp = new URL(req.url).searchParams;
  const { provider, id, range } = parseOrThrow(querySchema, {
    provider: sp.get("provider"),
    id: sp.get("id"),
    range: sp.get("range") || undefined,
  });
  const series = await getPriceSeriesWithCurrency({ provider, providerId: id }, range);
  return series ?? { currency: null, points: [], stale: true };
});
