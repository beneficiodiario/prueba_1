import { z } from "zod";
import { currentLang, tr } from "@/server/i18n";
import { buildExportJson, buildTransactionsCsv, exportFilename } from "@/features/settings/export";
import { collectUserData } from "@/features/settings/export-data";
import { assertCsvAllowed } from "@/features/plans/limits";
import { readMovementsParams } from "@/features/transactions/filters";
import { isISODate, todayISO } from "@/lib/dates";
import { i18nFor } from "@/lib/i18n";
import { site } from "@/lib/site";
import { handleApi, parseOrThrow } from "@/server/api";
import { assertRateLimit } from "@/server/rate-limit";
import { requireApiUser } from "@/server/session";

export const dynamic = "force-dynamic";
/** Cuentas grandes: leer y serializar todo puede tardar más que el límite por defecto de Vercel. */
export const maxDuration = 60;

const daySchema = z.string().refine(isISODate, { error: () => tr("La fecha no es válida.", "That date isn't valid.") }).optional();

const querySchema = z
  .object({
    format: z.enum(["json", "csv", "xlsx"], { error: () => tr("Formato no válido: usa json, csv o xlsx.", "Invalid format: use json, csv or xlsx.") }).default("json"),
    scope: z.enum(["all", "movements"], { error: () => tr("No sabemos qué quieres exportar.", "We don't know what you want to export.") }).default("all"),
    from: daySchema,
    to: daySchema,
  })
  .refine(({ from, to }) => (from === undefined) === (to === undefined) && (!from || !to || from <= to), {
    error: () => tr("Las fechas no son válidas: la primera tiene que ser anterior a la segunda.", "Those dates aren't valid: the first one has to come before the second."),
    path: ["to"],
  });

const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/**
 * Descarga de los datos del usuario (RGPD: acceso y portabilidad).
 *   GET /api/export?format=json → todo, en JSON
 *   GET /api/export?format=csv  → movimientos, en CSV para Excel en español (Investor, cuando los planes estén a la venta)
 *   GET /api/export?format=xlsx → todo en hojas de Excel, con `from` y `to` si se acota (Investor también). Con
 *     `scope=movements`, solo los movimientos que cumplen los filtros de su pantalla, con sus mismos parámetros.
 */
export const GET = handleApi(async (request: Request) => {
  const user = await requireApiUser();
  const params = new URL(request.url).searchParams;
  const { format, scope, from, to } = parseOrThrow(querySchema, {
    format: params.get("format") ?? undefined,
    scope: params.get("scope") ?? undefined,
    from: params.get("from") ?? undefined,
    to: params.get("to") ?? undefined,
  });
  await assertRateLimit(`export:${user.id}`, { limit: 10, windowMs: 10 * 60_000 });

  if (format !== "json") await assertCsvAllowed(user.id);

  const today = todayISO();
  const headers: Record<string, string> = {
    "Cache-Control": "no-store, private",
    "X-Content-Type-Options": "nosniff",
  };

  if (format === "xlsx") {
    const { buildFullWorkbook, buildMovementsWorkbook } = await import("@/features/settings/excel/build");
    const i18n = i18nFor(currentLang());
    const file =
      scope === "movements"
        ? await buildMovementsWorkbook(user.id, readMovementsParams((name) => params.get(name), today, i18n.lang), { i18n })
        : await buildFullWorkbook(user.id, from && to ? { from, to } : null, { i18n });
    return new Response(file, {
      headers: {
        ...headers,
        "Content-Type": XLSX_TYPE,
        "Content-Disposition": `attachment; filename="${exportFilename(site.name, scope === "movements" ? "movimientos" : "datos", today, "xlsx")}"`,
      },
    });
  }

  const data = await collectUserData(user.id);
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
