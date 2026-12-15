import { z } from "zod";
import { searchCards } from "@/features/collection/tcgdex";
import { COLLECTION_ENABLED } from "@/lib/site";
import { ApiError, handleApi, parseOrThrow } from "@/server/api";
import { tr } from "@/server/i18n";
import { assertRateLimit } from "@/server/rate-limit";
import { requireApiUser } from "@/server/session";

const querySchema = z.object({ q: z.string().trim().min(2, { error: () => tr("Escribe al menos 2 letras.", "Enter at least 2 letters.") }).max(60) });

export const maxDuration = 20;

/** GET /api/collection/search?q= → cartas de Pokémon TCG que casan con el nombre (TCGdex). */
export const GET = handleApi(async (req) => {
  if (!COLLECTION_ENABLED) throw new ApiError(404, tr("No encontrado.", "Not found."));
  const user = await requireApiUser();
  await assertRateLimit(`tcg-search:${user.id}`, { limit: 40, windowMs: 60_000, shared: false });
  const { q } = parseOrThrow(querySchema, { q: new URL(req.url).searchParams.get("q") ?? "" });
  return searchCards(q);
});
