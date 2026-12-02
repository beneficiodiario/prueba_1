import type { PricePoint } from "./types";

/** Segundos UNIX → "YYYY-MM-DD" en UTC. */
export function utcDateFromSeconds(seconds: number): string {
  return new Date(seconds * 1000).toISOString().slice(0, 10);
}

/** Suma días a una fecha ISO usando aritmética UTC (sin efectos de horario de verano). */
export function addDaysISO(iso: string, days: number): string {
  const t = Date.parse(`${iso}T00:00:00Z`) + days * 86_400_000;
  return new Date(t).toISOString().slice(0, 10);
}

/** Días entre dos fechas ISO (b − a). */
export function diffDaysISO(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

/** Último punto con fecha ≤ `date` en una serie ordenada ascendente. */
export function lastOnOrBefore(points: PricePoint[], date: string): PricePoint | null {
  let lo = 0;
  let hi = points.length - 1;
  let found: PricePoint | null = null;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (points[mid].date <= date) {
      found = points[mid];
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return found;
}

/** "2024-03-12" → "12-03-2024" (formato de CoinGecko). */
export function toDMY(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${d}-${m}-${y}`;
}
