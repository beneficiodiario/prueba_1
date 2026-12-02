import { z } from "zod";
import { getValueSeries } from "@/features/investments/service";
import { handleApi, parseOrThrow } from "@/server/api";
import { assertRateLimit } from "@/server/rate-limit";
import { requireApiUser } from "@/server/session";
import { getUserSettings } from "@/server/settings";

const querySchema = z.object({
  range: z.enum(["1M", "3M", "6M", "1Y", "MAX"]).default("3M"),
  assetId: z.string().min(1).max(64).optional(),
});

/** Varias series en frío (precios y cambios) pueden tardar más que el límite por defecto. */
export const maxDuration = 30;

/** GET /api/investments/series?range=&assetId= → valor de la cartera (o de un activo) en el tiempo. */
export const GET = handleApi(async (req) => {
  const user = await requireApiUser();
  await assertRateLimit(`investments-series:${user.id}`, { limit: 40, windowMs: 60_000, shared: false });
  const sp = new URL(req.url).searchParams;
  const { range, assetId } = parseOrThrow(querySchema, {
    range: sp.get("range") || undefined,
    assetId: sp.get("assetId") || undefined,
  });
  const { baseCurrency } = await getUserSettings(user.id);
  return getValueSeries(user.id, baseCurrency, range, assetId);
});
