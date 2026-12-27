import type { CellObject } from "@e965/xlsx";
import { APP_TIME_ZONE, isISODate, type ClockTime, type ISODate } from "@/lib/dates";
import type { Translate } from "@/lib/i18n";
import { fromCents, minorUnitDigits } from "@/lib/money";
import { FORMULA_START } from "../export";

/** Celdas del Excel: cada dato con su tipo y su formato, para que se pueda sumar, ordenar y filtrar. Módulo puro. */

/** null = celda vacía. */
export type Cell = CellObject | null;

/** Lo que cabe en una celda de Excel. */
const MAX_TEXT = 32_767;
const DAY_MS = 86_400_000;
/** Día 0 de Excel. Él cuenta además un 29 de febrero de 1900 que no existió: sus números solo cuadran desde el 1 de marzo. */
const EPOCH_MS = Date.UTC(1899, 11, 30);
const FIRST_DATE = "1900-03-01";
/** Más cifras no las guarda ni las enseña. */
const MAX_DIGITS = 15;

export const FORMATS = { text: "@", date: "dd/mm/yyyy", instant: "dd/mm/yyyy hh:mm", time: "hh:mm", integer: "0", percent: "0.00%" } as const;

const number = (v: number, z: string): Cell => ({ t: "n", v: v || 0, z });

/** Un texto nunca se guarda como fórmula. Si lo parece, va además con formato de texto: así tampoco lo es al editar la celda. */
export function text(value: string | null | undefined): Cell {
  if (!value) return null;
  const v = value.slice(0, MAX_TEXT);
  return FORMULA_START.test(v) ? { t: "s", v, z: FORMATS.text } : { t: "s", v };
}

/** Fecha civil. Va como número de días, sin pasar por `Date`: el huso del servidor no puede moverla de día. */
export function date(iso: ISODate | null | undefined): Cell {
  if (!iso) return null;
  if (!isISODate(iso) || iso < FIRST_DATE) return text(iso);
  const [y, m, d] = iso.split("-").map(Number);
  return number((Date.UTC(y, m - 1, d) - EPOCH_MS) / DAY_MS, FORMATS.date);
}

const wallClock = new Intl.DateTimeFormat("en-GB", {
  timeZone: APP_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** Momento (ms) → fecha y hora que marcaba el reloj en el huso de la app. */
export function instant(ms: number | null | undefined): Cell {
  if (!ms) return null;
  const parts = wallClock.formatToParts(new Date(ms));
  const get = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((p) => p.type === type)?.value);
  return number((Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute")) - EPOCH_MS) / DAY_MS, FORMATS.instant);
}

export function time(clock: ClockTime | null | undefined): Cell {
  if (!clock) return null;
  const [h, m] = clock.split(":").map(Number);
  return number((h * 60 + m) / 1440, FORMATS.time);
}

/** Importe en unidades de su moneda, que va siempre en otra columna. */
export function money(cents: number | null | undefined, currency: string): Cell {
  if (cents === null || cents === undefined) return null;
  return number(fromCents(cents, currency), minorUnitDigits(currency) === 0 ? "#,##0" : "#,##0.00");
}

function decimalsOf(value: number): number {
  const [mantissa, exponent = "0"] = String(Number(value.toPrecision(MAX_DIGITS))).split("e");
  return Math.max(0, (mantissa.split(".")[1]?.length ?? 0) - Number(exponent));
}

/** Cantidad o precio con todos sus decimales a la vista: 0,00000001 BTC no puede leerse como 0. */
export function quantity(value: number | null | undefined): Cell {
  if (value === null || value === undefined || !Number.isFinite(value)) return null;
  const decimals = Math.min(decimalsOf(value), 30);
  return number(value, decimals === 0 ? "#,##0" : `#,##0.${"0".repeat(decimals)}`);
}

/** Tanto por uno: 0,025 se ve como 2,50 %. */
export const percent = (ratio: number | null | undefined): Cell => (ratio === null || ratio === undefined ? null : number(ratio, FORMATS.percent));

export const integer = (value: number): Cell => number(value, FORMATS.integer);

export const yesNo = (value: boolean, t: Translate): Cell => text(value ? t("Sí", "Yes") : t("No", "No"));

/** Solo se marca lo que es que sí: la celda vacía ya dice que no. */
export const yes = (value: boolean, t: Translate): Cell => (value ? yesNo(true, t) : null);

/** Caracteres que ocupa a la vista. */
export function cellWidth(cell: Cell | undefined): number {
  if (!cell || cell.v === undefined) return 0;
  if (typeof cell.v !== "number") return String(cell.v).length;
  if (cell.z === FORMATS.date || cell.z === FORMATS.instant) return cell.z.length;
  const decimals = typeof cell.z === "string" ? (cell.z.split(".")[1]?.length ?? 0) : 0;
  const whole = String(Math.trunc(Math.abs(cell.v))).length;
  return whole + Math.floor((whole - 1) / 3) + (decimals > 0 ? decimals + 1 : 0) + (cell.v < 0 ? 1 : 0);
}
