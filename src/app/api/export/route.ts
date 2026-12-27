import { z } from "zod";
import { currentLang, tr } from "@/server/i18n";
import { buildExportJson, buildTransactionsCsv, exportFilename } from "@/features/settings/export";
import { collectUserData } from "@/features/settings/export-data";
import { assertCsvAllowed } from "@/features/plans/limits";
import { todayISO } from "@/lib/dates";
import { site } from "@/lib/site";
import { handleApi, parseOrThrow } from "@/server/api";
import { assertRateLimit } from "@/server/rate-limit";
import { requireApiUser } from "@/server/session";

export const dynamic = "force-dynamic";
/** Cuentas grandes: leer y serializar todo puede tardar más que el límite por defecto de Vercel. */
export const maxDuration = 60;

const querySchema = z.object({
  format: z.enum(["json", "csv"], { error: () => tr("Formato no válido: usa json o csv.", "Invalid format: use json or csv.") }).default("json"),
});

/**
 * Descarga de los datos del usuario (RGPD: acceso y portabilidad).
 *   GET /api/export?format=json → todo, en JSON
 *   GET /api/export?format=csv  → movimientos, en CSV para Excel en español (Investor, cuando los planes estén a la venta)
 */
export const GET = handleApi(async (request: Request) => {
  const user = await requireApiUser();
  const { format } = parseOrThrow(querySchema, {
    format: new URL(request.url).searchParams.get("format") ?? undefined,
  });
  await assertRateLimit(`export:${user.id}`, { limit: 10, windowMs: 10 * 60_000 });

  if (format === "csv") await assertCsvAllowed(user.id);

  const data = await collectUserData(user.id);
  const today = todayISO();
  const headers: Record<string, string> = {
    "Cache-Control": "no-store, private",
    "X-Content-Type-Options": "nosniff",
  };

  if (format === "csv") {
    const csv = buildTransactionsCsv(data.transactions, data.categories, data.moneyAccounts, currentLang(), data.tags);
    return new Response(csv, {
      headers: {
        ...headers,
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${exportFilename(site.name, "movimientos", today, "csv")}"`,
      },
    });
  }

  const json = buildExportJson(data, { generatedAt: new Date(), baseUrl: site.url, appName: site.name, lang: currentLang() });
  return new Response(JSON.stringify(json, null, 2), {
    headers: {
      ...headers,
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="${exportFilename(site.name, "datos", today, "json")}"`,
    },
  });
});
