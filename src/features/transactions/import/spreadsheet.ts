import { unzipSync, zipSync } from "fflate";
import { SSF, read, type CellObject, type WorkBook } from "@e965/xlsx";
import { decodeCsv, type FileRecord } from "./csv";
import { MAX_PREAMBLE } from "./detect";
import { FileError, type FileKind } from "./file-kind";
import { htmlTables } from "./html-table";
import { MAX_COLUMNS, MAX_FILE_ROWS, MAX_SHEETS, MAX_UNZIPPED_BYTES, MAX_ZIP_ENTRIES } from "./limits";
import { parseSignedCents, type DecimalMark } from "./values";

/**
 * Lee .xlsx, .xls, .ods y las tablas HTML o XML que algunos bancos descargan como .xls. Devuelve sus
 * hojas como filas de texto, igual que un CSV. Módulo puro, que solo se carga en `reader.worker.ts`.
 */

export interface Sheet {
  /** Null en las tablas de una página web, que no tienen nombre. */
  name: string | null;
  records: FileRecord[];
}

/**
 * Descomprime con topes de verdad y lo vuelve a empaquetar sin comprimir. El tamaño que declara un ZIP
 * puede ser mentira y SheetJS se fía de él. fflate no escribe más de lo declarado en lo comprimido; lo que va
 * sin comprimir lo copia tal cual, así que de cada archivo cuenta el mayor de los dos tamaños.
 */
function safeZip(bytes: Uint8Array): Uint8Array {
  let entries = 0;
  let total = 0;
  const files = unzipSync(bytes, {
    filter: ({ size, originalSize }) => {
      entries += 1;
      total += Math.max(size, originalSize);
      if (entries > MAX_ZIP_ENTRIES || total > MAX_UNZIPPED_BYTES) throw new FileError("too-heavy");
      return true;
    },
  });
  // Un .docx o un .zip cualquiera no son hojas de cálculo.
  if (!files["[Content_Types].xml"] && !files["content.xml"]) throw new FileError("no-movements");
  return zipSync(files, { level: 0 });
}

function openWorkbook(bytes: Uint8Array, kind: FileKind): WorkBook {
  const options = {
    dense: true,
    cellNF: true,
    cellText: false,
    cellHTML: false,
    sheetRows: MAX_FILE_ROWS + MAX_PREAMBLE + 1,
  } as const;
  try {
    return read(kind === "zip" ? safeZip(bytes) : bytes, { ...options, type: "array" });
  } catch (error) {
    if (error instanceof Error && /password|encrypt/i.test(error.message)) throw new FileError("protected");
    throw error;
  }
}

/** En una hoja cada celda está en su columna: que una fila sea más larga que la cabecera no es un error. */
function toRecords(rows: readonly (readonly string[])[]): FileRecord[] {
  const width = rows.reduce((max, row) => Math.max(max, row.findLastIndex(Boolean) + 1), 0);
  return rows.flatMap((row, i) => (row.some(Boolean) ? [{ line: i + 1, cells: Array.from({ length: width }, (_, c) => row[c] ?? "") }] : []));
}

const LATIN = new Map(Array.from(new TextDecoder("windows-1252").decode(Uint8Array.from({ length: 256 }, (_, i) => i)), (char, i) => [char, i]));

/** Algún banco escribe mal las tildes en su propio Excel: "DescripciÃ³n" es "Descripción" leída con otra codificación. */
function repair(text: string): string {
  if (!/[ÂÃâ]/.test(text)) return text;
  const bytes = Array.from(text, (char) => LATIN.get(char));
  if (bytes.includes(undefined)) return text;
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(bytes as number[]));
  } catch {
    return text;
  }
}

const clean = (text: string) => repair(text).replace(/\s+/g, " ").trim();
const pad = (n: number) => String(n).padStart(2, "0");

/** Una fecha guardada como número de días → "01/12/2026", con la hora si la lleva, o solo la hora. */
function serialText(serial: number, date1904: boolean): string {
  const code = SSF.parse_date_code(serial, { date1904 }) as { y: number; m: number; d: number; H: number; M: number; S: number } | null;
  if (!code) return "";
  const time = `${pad(code.H)}:${pad(code.M)}`;
  if (serial < 1) return time;
  const day = `${pad(code.d)}/${pad(code.m)}/${code.y}`;
  return Number.isInteger(serial) ? day : `${day} ${time}`;
}

/** Sin los restos del cálculo en coma flotante: -45.300000000000004 → "-45,3". */
function numberText(value: number, mark: DecimalMark): string {
  const text = String(Number(value.toFixed(6)));
  return mark === "," ? text.replace(".", ",") : text;
}

function cellText(cell: CellObject | undefined, mark: DecimalMark, date1904: boolean): string {
  if (cell?.v === undefined) return "";
  if (typeof cell.v === "number" && cell.t === "n") return cell.z && SSF.is_date(cell.z) ? serialText(cell.v, date1904) : numberText(cell.v, mark);
  return cell.t === "s" ? clean(String(cell.v)) : "";
}

/** Decimal de los importes escritos como texto, para que los guardados como número se lean igual. */
function textMark(rows: readonly (readonly (CellObject | undefined)[] | undefined)[]): DecimalMark {
  const count = { ",": 0, ".": 0 };
  for (const cell of rows.flatMap((row) => row ?? [])) {
    if (cell?.t !== "s") continue;
    const text = String(cell.v);
    for (const mark of [",", "."] as const) if (/[.,]\d{1,2}(?!\d)/.test(text) && parseSignedCents(text, mark, "EUR") !== null) count[mark] += 1;
  }
  return count["."] > count[","] ? "." : ",";
}

/** XML de Excel 2003: el resto de los que empiezan por una etiqueta son páginas web. */
const isExcelXml = (bytes: Uint8Array) => decodeCsv(bytes.subarray(0, 4096)).text.includes("urn:schemas-microsoft-com:office:spreadsheet");

export function readSheets(bytes: Uint8Array, kind: FileKind): Sheet[] {
  if (kind === "markup" && !isExcelXml(bytes)) {
    return htmlTables(decodeCsv(bytes).text)
      .slice(0, MAX_SHEETS)
      .map((rows) => ({ name: null, records: toRecords(rows.map((row) => row.slice(0, MAX_COLUMNS))) }));
  }
  const book = openWorkbook(bytes, kind);
  const date1904 = Boolean(book.Workbook?.WBProps?.date1904);
  const visible = book.SheetNames.filter((_, i) => !book.Workbook?.Sheets?.[i]?.Hidden);
  return visible.slice(0, MAX_SHEETS).map((name) => {
    const rows = (book.Sheets[name]?.["!data"] ?? []) as (CellObject | undefined)[][];
    const mark = textMark(rows);
    return { name, records: toRecords(Array.from(rows, (row) => Array.from((row ?? []).slice(0, MAX_COLUMNS), (cell) => cellText(cell, mark, date1904)))) };
  });
}
