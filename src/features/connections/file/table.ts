import type { FileRecord } from "@/features/transactions/import/csv";
import type { Reading } from "../model";

/** Lo común a los archivos de todos los brókers: encontrar la cabecera y leer celdas por el nombre de su columna. Puro. */

export const FILE_BROKERS = ["ibkr", "trading212", "bitvavo", "degiro", "traderepublic"] as const;
export type FileBroker = (typeof FILE_BROKERS)[number];

export interface BrokerFile {
  broker: FileBroker;
  /** Va en los ids: el de la conexión si el archivo trae los mismos identificadores. */
  source: string;
  reading: Reading;
  /** El archivo solo trae una parte y la otra está en otro. */
  part?: "trades" | "income";
}

export type FileReader = (records: readonly FileRecord[]) => BrokerFile | null;

/** "Costes de transacción  y/o externos EUR" → "costes de transaccion y/o externos eur". */
export const title = (text: string): string =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

export interface Table {
  titles: string[];
  rows: FileRecord[];
}

const MAX_PREAMBLE = 20;

/** La tabla cuya cabecera lleva todas esas columnas, dando igual el orden y las que sobren. */
export function tableWith(records: readonly FileRecord[], signature: readonly string[]): Table | null {
  for (const [i, { cells }] of records.slice(0, MAX_PREAMBLE).entries()) {
    const titles = cells.map(title);
    if (signature.every((name) => titles.includes(name))) return { titles, rows: records.slice(i + 1) };
  }
  return null;
}

/** Posición de la primera columna que se llame de alguna de esas formas; -1 si no está. */
export const column = ({ titles }: Table, ...names: (string | RegExp)[]): number => {
  for (const name of names) {
    const index = titles.findIndex((t) => (typeof name === "string" ? t === name : name.test(t)));
    if (index >= 0) return index;
  }
  return -1;
};

export const cell = ({ cells }: FileRecord, index: number): string => (index >= 0 ? (cells[index] ?? "") : "");

/** Un número con punto decimal, sin separador de miles o con comas de miles. Admite "1e-05". */
export function decimal(text: string): number | null {
  const plain = text.replace(/[,\s]/g, "");
  const value = /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(plain) ? Number(plain) : NaN;
  return Number.isFinite(value) ? value : null;
}

/** "2026-03-10 14:30:03.613", con o sin zona → el momento, dando por hecho UTC si no la dice. */
export function utc(text: string): Date | null {
  const [, day, time, zone] = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)\s*(Z|[+-]\d{2}:?\d{2})?$/.exec(text.trim()) ?? [];
  const date = day ? new Date(`${day}T${time.replace(/(\.\d{3})\d+$/, "$1")}${zone ?? "Z"}`) : null;
  return date && Number.isFinite(date.getTime()) ? date : null;
}

/** Referencias para archivos que no dan id: las filas iguales se numeran, y en otro archivo que las repita salen las mismas. */
export function numbered(): (ref: string) => string {
  const times = new Map<string, number>();
  return (ref) => {
    const count = (times.get(ref) ?? 0) + 1;
    times.set(ref, count);
    return count === 1 ? ref : `${ref}#${count}`;
  };
}
