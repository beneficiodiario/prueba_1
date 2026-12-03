/**
 * Periodo de la pantalla de movimientos a partir de la URL (`?periodo=` / `?mes=`).
 * Módulo puro: se usa en servidor (para cargar datos) y en cliente (para los controles).
 */

import { addMonths, isISODate, monthKey, periodRange, todayISO, type ISODate, type PeriodKey } from "@/lib/dates";

export type PeriodSlug = "este-mes" | "mes-pasado" | "90-dias" | "este-ano" | "todo";

export const PERIOD_PILLS: readonly { slug: PeriodSlug; label: string; key: PeriodKey }[] = [
  { slug: "este-mes", label: "Este mes", key: "this-month" },
  { slug: "mes-pasado", label: "Mes pasado", key: "last-month" },
  { slug: "90-dias", label: "90 días", key: "last-90" },
  { slug: "este-ano", label: "Este año", key: "this-year" },
  { slug: "todo", label: "Todo", key: "all" },
];

export const DEFAULT_PERIOD: PeriodSlug = "este-mes";

export interface ResolvedPeriod {
  /** Inclusivo, "YYYY-MM-DD". */
  from: ISODate;
  /** Inclusivo, "YYYY-MM-DD". */
  to: ISODate;
  /** Píldora activa (null si se eligió un mes concreto que no es este ni el pasado). */
  slug: PeriodSlug | null;
  /** Mes mostrado en el selector "‹ noviembre 2026 ›" (YYYY-MM). */
  month: string;
  /** true si el periodo es exactamente un mes natural. */
  isMonth: boolean;
  /** Texto corto del periodo ("noviembre 2026", "Últimos 90 días"…). */
  label: string;
}

export function isMonthKey(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}$/.test(value) && isISODate(`${value}-01`);
}

/** "2026-11" → "noviembre 2026" */
export function formatMonthLabel(month: string, locale = "es-ES"): string {
  const [y, m] = month.split("-").map(Number);
  const name = new Intl.DateTimeFormat(locale, { month: "long" }).format(new Date(y, m - 1, 1));
  return `${name} ${y}`;
}

/** ¿La fecha ("YYYY-MM-DD") cae en un mes distinto del de hoy? (false si está vacía o incompleta). */
export function isOtherMonth(date: string, today: ISODate): boolean {
  return isISODate(date) && date.slice(0, 7) !== today.slice(0, 7);
}

export function shiftMonth(month: string, delta: number): string {
  return monthKey(addMonths(`${month}-01`, delta));
}

export function monthRange(month: string): { from: ISODate; to: ISODate } {
  const [y, m] = month.split("-").map(Number);
  const last = new Date(y, m, 0).getDate();
  return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, "0")}` };
}

export function resolvePeriod(
  params: { periodo?: string | null; mes?: string | null },
  today: ISODate = todayISO(),
): ResolvedPeriod {
  const current = monthKey(today);
  const previous = shiftMonth(current, -1);

  if (isMonthKey(params.mes)) {
    const month = params.mes;
    const slug: PeriodSlug | null = month === current ? "este-mes" : month === previous ? "mes-pasado" : null;
    return { ...monthRange(month), slug, month, isMonth: true, label: formatMonthLabel(month) };
  }

  const pill = PERIOD_PILLS.find((p) => p.slug === params.periodo) ?? PERIOD_PILLS[0];
  const range = periodRange(pill.key, today);
  if (pill.slug === "este-mes") return { ...range, slug: pill.slug, month: current, isMonth: true, label: formatMonthLabel(current) };
  if (pill.slug === "mes-pasado") return { ...range, slug: pill.slug, month: previous, isMonth: true, label: formatMonthLabel(previous) };
  const label = pill.slug === "90-dias" ? "Últimos 90 días" : pill.slug === "este-ano" ? `Año ${today.slice(0, 4)}` : "Todo el historial";
  return { ...range, slug: pill.slug, month: current, isMonth: false, label };
}

/** Lee el primer valor de un parámetro de búsqueda de Next (`string | string[] | undefined`). */
export function firstParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/** "noviembre 2026" → "Noviembre 2026" */
export function capitalize(s: string): string {
  return s.charAt(0).toLocaleUpperCase("es") + s.slice(1);
}
