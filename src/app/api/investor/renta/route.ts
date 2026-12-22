import { z } from "zod";
import { canSeeTaxReport } from "@/features/investor/access";
import { getTaxReport } from "@/features/investor/server";
import { buildTaxCsv } from "@/features/investor/tax-csv";
import { getPlanAccess } from "@/features/plans/access";
import { FIRST_TAX_YEAR } from "@/features/plans/server";
import { exportFilename } from "@/features/settings/export";
import { todayISO } from "@/lib/dates";
import { site } from "@/lib/site";
import { ApiError, handleApi, parseOrThrow } from "@/server/api";
import { currentLang, tr } from "@/server/i18n";
import { assertRateLimit } from "@/server/rate-limit";
import { requireApiUser } from "@/server/session";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const querySchema = z.object({ ejercicio: z.coerce.number().int().min(FIRST_TAX_YEAR).max(2100) });

/** GET /api/investor/renta?ejercicio=2026 → informe de la renta de ese año, en CSV. Basta con haberlo comprado: no hace falta seguir en Investor. */
export const GET = handleApi(async (request: Request) => {
  const user = await requireApiUser();
  const { ejercicio } = parseOrThrow(querySchema, { ejercicio: new URL(request.url).searchParams.get("ejercicio") });
  if (!canSeeTaxReport(await getPlanAccess(user), ejercicio)) throw new ApiError(403, tr("No has comprado el informe de ese ejercicio.", "You haven’t bought the report for that tax year."));
  await assertRateLimit(`investor-renta:${user.id}`, { limit: 20, windowMs: 10 * 60_000 });

  const csv = buildTaxCsv(await getTaxReport(user.id, ejercicio), currentLang());
  return new Response(csv, {
    headers: {
      "Cache-Control": "no-store, private",
      "X-Content-Type-Options": "nosniff",
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${exportFilename(site.name, `renta-${ejercicio}`, todayISO(), "csv")}"`,
    },
  });
});
