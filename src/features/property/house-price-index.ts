import "server-only";
import { readCacheMany, writeCacheMany, type CacheEntry } from "@/server/market/cache";
import { ProviderError, fetchJson, isRecord, num } from "@/server/market/http";
import type { IndexPoint } from "./calc";
import { findRegion, type RegionId } from "./regions";

/**
 * Índice de Precios de Vivienda (IPV) del INE por comunidad autónoma, por su API pública y sin clave.
 * Es trimestral, empieza en 2007 y se publica unos dos meses después de acabar cada trimestre.
 * Licencia CC BY 4.0: hay que citar la fuente con la fórmula de su aviso legal (ver `ValueCard`).
 * Solo se envía el código de la serie: nada del inmueble ni de la persona.
 */

const API = "https://servicios.ine.es/wstempus/js/ES/DATOS_SERIE";
const TTL_MS = 24 * 60 * 60_000;
const TIMEOUT_MS = 5_000;
/** Si el INE no responde, no se le vuelve a preguntar (ni se hace esperar a nadie) en este rato. */
const RETRY_AFTER_MS = 5 * 60_000;

/** `FK_Periodo` del INE: 19 = primer trimestre … 22 = cuarto. */
const FIRST_QUARTER = 19;

export interface HousePriceIndex {
  /** Por trimestre, del más antiguo al más reciente. */
  points: IndexPoint[];
  fetchedAt: number;
}

const retryAt = new Map<string, number>();

/** Serie del INE → puntos ordenados. null si no es la serie pedida o no trae ningún dato útil. */
export function parseSeries(json: unknown, series: string): IndexPoint[] | null {
  if (!isRecord(json) || json.COD !== series || !Array.isArray(json.Data)) return null;
  const points = json.Data.flatMap((row): IndexPoint[] => {
    if (!isRecord(row) || row.Secreto === true) return [];
    const [year, period, value] = [num(row.Anyo), num(row.FK_Periodo), num(row.Valor)];
    if (year === null || period === null || value === null || value <= 0) return [];
    const quarter = period - FIRST_QUARTER + 1;
    return quarter >= 1 && quarter <= 4 ? [{ quarter: `${year}Q${quarter}`, value }] : [];
  });
  return points.length > 0 ? points.sort((a, b) => a.quarter.localeCompare(b.quarter)) : null;
}

const cacheKey = (series: string) => `ine:${series}`;

function decode(entry: CacheEntry | null): HousePriceIndex | null {
  const points = entry?.meta?.points;
  if (!entry || !Array.isArray(points) || points.length === 0) return null;
  return { points: points as IndexPoint[], fetchedAt: entry.fetchedAt };
}

async function fetchSeries(series: string): Promise<IndexPoint[]> {
  const json = await fetchJson(`${API}/${series}?nult=200`, { provider: "ine", timeoutMs: TIMEOUT_MS, retries: 0 });
  const points = parseSeries(json, series);
  if (!points) throw new ProviderError("ine", null, "ine devolvió una serie que no se entiende");
  return points;
}

/**
 * Índice de cada comunidad pedida. Nunca lanza: si el INE falla sirve el último guardado (se
 * conserva 400 días) y, si no hay ninguno, la comunidad no aparece en el resultado.
 */
export async function getHousePriceIndexes(regions: Iterable<RegionId>, now = Date.now()): Promise<Map<RegionId, HousePriceIndex>> {
  const wanted = [...new Set(regions)].flatMap((id) => findRegion(id) ?? []);
  const out = new Map<RegionId, HousePriceIndex>();
  if (wanted.length === 0) return out;
  const hits = await readCacheMany(wanted.map((r) => ({ key: cacheKey(r.series), ttlMs: TTL_MS })), now);
  await Promise.all(
    wanted.map(async ({ id, series }, i) => {
      const saved = decode(hits[i]);
      if (saved) out.set(id, saved);
      if (saved && now - saved.fetchedAt < TTL_MS) return;
      if ((retryAt.get(series) ?? 0) > now) return;
      try {
        const points = await fetchSeries(series);
        out.set(id, { points, fetchedAt: now });
        await writeCacheMany([{ key: cacheKey(series), entry: { price: points[points.length - 1].value, currency: "EUR", meta: { points }, fetchedAt: now } }]);
      } catch {
        retryAt.set(series, now + RETRY_AFTER_MS);
      }
    }),
  );
  return out;
}

/** Olvida los fallos recientes (tests). */
export function resetHousePriceRetries(): void {
  retryAt.clear();
}
