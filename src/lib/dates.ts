/**
 * Fechas: en base de datos se guardan como texto ISO "YYYY-MM-DD" (fecha civil,
 * sin zona horaria) para que un gasto del día 3 siga siendo del día 3 en cualquier huso.
 */

import { langFromLocale, translator, type Lang } from "./i18n";
import { DEFAULT_LOCALE } from "./money";

export type ISODate = string; // "YYYY-MM-DD"

const pad = (n: number) => String(n).padStart(2, "0");

/** Fecha local del dispositivo/servidor en formato ISO corto. */
export function toISODate(d: Date): ISODate {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function isTimeZone(tz: string | undefined): tz is string {
  if (!tz) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/**
 * Huso horario de la app para decidir qué día es "hoy". Es el mismo en servidor y cliente
 * (evita desajustes de hidratación y que un servidor en UTC dé "ayer" a las 00:30 en España).
 * Configurable con `NEXT_PUBLIC_APP_TIME_ZONE` (nombre IANA); por defecto, Europe/Madrid.
 */
export const APP_TIME_ZONE: string = (() => {
  const configured = typeof process !== "undefined" ? process.env.NEXT_PUBLIC_APP_TIME_ZONE?.trim() : undefined;
  return isTimeZone(configured) ? configured : "Europe/Madrid";
})();

const zoneFormatters = new Map<string, Intl.DateTimeFormat>();

/** Fecha civil "YYYY-MM-DD" de un instante en un huso horario IANA. */
export function dateInTimeZone(d: Date, timeZone: string = APP_TIME_ZONE): ISODate {
  let fmt = zoneFormatters.get(timeZone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" });
    zoneFormatters.set(timeZone, fmt);
  }
  const parts = fmt.formatToParts(d);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year").padStart(4, "0")}-${get("month")}-${get("day")}`;
}

/** "Hoy" en el huso de la app (ver `APP_TIME_ZONE`), no en el del servidor. */
export function todayISO(timeZone: string = APP_TIME_ZONE): ISODate {
  return dateInTimeZone(new Date(), timeZone);
}

export type ClockTime = string; // "HH:MM"

export function isClockTime(value: unknown): value is ClockTime {
  return typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

/** Hora que marca el reloj del dispositivo si en él es el día `iso`; en cualquier otro día no se sabe (null). */
export function currentTimeOn(iso: ISODate, now: Date = new Date()): ClockTime | null {
  return toISODate(now) === iso ? `${pad(now.getHours())}:${pad(now.getMinutes())}` : null;
}

export function isISODate(value: unknown): value is ISODate {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

/** "2026-03-09" → Date a medianoche local. */
export function parseISODate(iso: ISODate): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(iso: ISODate, days: number): ISODate {
  const d = parseISODate(iso);
  d.setDate(d.getDate() + days);
  return toISODate(d);
}

export function addMonths(iso: ISODate, months: number): ISODate {
  const d = parseISODate(iso);
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + months);
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, last));
  return toISODate(d);
}

export function startOfMonth(iso: ISODate): ISODate {
  return `${iso.slice(0, 7)}-01`;
}

export function endOfMonth(iso: ISODate): ISODate {
  const [y, m] = iso.split("-").map(Number);
  return `${iso.slice(0, 7)}-${pad(new Date(y, m, 0).getDate())}`;
}

/** "2026-03-09" → "2026-03" */
export function monthKey(iso: ISODate): string {
  return iso.slice(0, 7);
}

export function daysBetween(fromISO: ISODate, toISO: ISODate): number {
  return Math.round((parseISODate(toISO).getTime() - parseISODate(fromISO).getTime()) / 86_400_000);
}

export type PeriodKey = "this-month" | "last-month" | "last-30" | "last-90" | "this-year" | "last-12" | "all";

export const PERIOD_LABELS: Record<PeriodKey, string> = {
  "this-month": "Este mes",
  "last-month": "Mes pasado",
  "last-30": "Últimos 30 días",
  "last-90": "Últimos 90 días",
  "this-year": "Este año",
  "last-12": "Últimos 12 meses",
  all: "Todo",
};

const PERIOD_LABELS_EN: Record<PeriodKey, string> = {
  "this-month": "This month",
  "last-month": "Last month",
  "last-30": "Last 30 days",
  "last-90": "Last 90 days",
  "this-year": "This year",
  "last-12": "Last 12 months",
  all: "All time",
};

export function periodLabels(lang: Lang): Record<PeriodKey, string> {
  return lang === "en" ? PERIOD_LABELS_EN : PERIOD_LABELS;
}

/** Rango [from, to] inclusivo para un periodo predefinido. */
export function periodRange(period: PeriodKey, today: ISODate = todayISO()): { from: ISODate; to: ISODate } {
  switch (period) {
    case "this-month":
      return { from: startOfMonth(today), to: endOfMonth(today) };
    case "last-month": {
      const prev = addMonths(startOfMonth(today), -1);
      return { from: prev, to: endOfMonth(prev) };
    }
    case "last-30":
      return { from: addDays(today, -29), to: today };
    case "last-90":
      return { from: addDays(today, -89), to: today };
    case "this-year":
      return { from: `${today.slice(0, 4)}-01-01`, to: `${today.slice(0, 4)}-12-31` };
    case "last-12":
      return { from: startOfMonth(addMonths(today, -11)), to: endOfMonth(today) };
    case "all":
      return { from: "1970-01-01", to: "2999-12-31" };
  }
}

type DateStyle = "short" | "medium" | "long" | "day-month" | "month-year" | "weekday";

/** Formatea una fecha ISO: medium → "9 mar 2026"; day-month → "9 mar"; long → "lunes, 9 de marzo de 2026". */
export function formatDate(iso: ISODate, style: DateStyle = "medium", locale: string = DEFAULT_LOCALE): string {
  if (!isISODate(iso)) return iso;
  const d = parseISODate(iso);
  const options: Record<DateStyle, Intl.DateTimeFormatOptions> = {
    short: { day: "2-digit", month: "2-digit", year: "numeric" },
    medium: { day: "numeric", month: "short", year: "numeric" },
    long: { weekday: "long", day: "numeric", month: "long", year: "numeric" },
    "day-month": { day: "numeric", month: "short" },
    "month-year": { month: "long", year: "numeric" },
    weekday: { weekday: "short", day: "numeric" },
  };
  return new Intl.DateTimeFormat(locale, options[style]).format(d);
}

/** "Hoy", "Ayer" o fecha corta: para agrupar listas de movimientos. */
export function formatRelativeDay(iso: ISODate, today: ISODate = todayISO(), locale: string = DEFAULT_LOCALE): string {
  const diff = daysBetween(iso, today);
  const t = translator(langFromLocale(locale));
  if (diff === 0) return t("Hoy", "Today");
  if (diff === 1) return t("Ayer", "Yesterday");
  if (diff === -1) return t("Mañana", "Tomorrow");
  const sameYear = iso.slice(0, 4) === today.slice(0, 4);
  const d = parseISODate(iso);
  return new Intl.DateTimeFormat(locale, {
    weekday: "long",
    day: "numeric",
    month: "long",
    ...(sameYear ? {} : { year: "numeric" }),
  }).format(d);
}

/** Marca temporal (ms) → "hace 5 min". */
export function formatTimeAgo(timestampMs: number, now: number = Date.now(), locale: string = DEFAULT_LOCALE): string {
  const seconds = Math.round((timestampMs - now) / 1000);
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  const abs = Math.abs(seconds);
  if (abs < 45) return translator(langFromLocale(locale))("ahora mismo", "just now");
  if (abs < 3600) return rtf.format(Math.round(seconds / 60), "minute");
  if (abs < 86_400) return rtf.format(Math.round(seconds / 3600), "hour");
  if (abs < 2_592_000) return rtf.format(Math.round(seconds / 86_400), "day");
  if (abs < 31_536_000) return rtf.format(Math.round(seconds / 2_592_000), "month");
  return rtf.format(Math.round(seconds / 31_536_000), "year");
}
