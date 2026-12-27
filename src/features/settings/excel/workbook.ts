import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { utils, write, type CellObject, type WorkSheet } from "@e965/xlsx";
import { cellWidth, type Cell } from "./cells";

/**
 * Escribe el libro. La edición libre de SheetJS guarda tipos, formatos de número, anchos y filtros,
 * pero ni inmoviliza filas ni pone negritas: eso se añade después en el XML que genera.
 * Módulo puro. Solo se carga al exportar.
 */

export interface SheetData {
  name: string;
  /** Filas de celdas. En una tabla, la primera es la cabecera. */
  rows: readonly (readonly Cell[])[];
  /** Tabla: cabecera fija y con filtro. */
  table: boolean;
  /** Filas en negrita, desde 0. */
  bold: readonly number[];
  /** Filas que no cuentan para el ancho: los avisos largos, que se leen por encima de las celdas de al lado. */
  loose?: readonly number[];
}

export interface BookProps {
  title: string;
  author: string;
  createdAt: Date;
}

const MIN_WIDTH = 9;
const MAX_WIDTH = 52;
/** El botón del filtro tapa el final del título. */
const FILTER_BUTTON = 3;

function columnWidths({ rows, table, loose = [] }: SheetData): { wch: number }[] {
  const widths: number[] = [];
  rows.forEach((row, r) => {
    if (loose.includes(r)) return;
    row.forEach((cell, c) => {
      const width = cellWidth(cell) + (table && r === 0 ? FILTER_BUTTON : 1);
      if (width > (widths[c] ?? 0)) widths[c] = width;
    });
  });
  return Array.from(widths, (width = 0) => ({ wch: Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, width)) }));
}

function toWorkSheet(sheet: SheetData): WorkSheet {
  const { rows, table } = sheet;
  const columns = rows.reduce((max, row) => Math.max(max, row.length), 1);
  const ref = utils.encode_range({ s: { r: 0, c: 0 }, e: { r: rows.length - 1, c: columns - 1 } });
  const data: (CellObject | undefined)[][] = rows.map((row) => row.map((cell) => cell ?? undefined));
  return { "!type": "sheet", "!data": data as CellObject[][], "!ref": ref, "!cols": columnWidths(sheet), ...(table ? { "!autofilter": { ref } } : {}) };
}

/** Añade un estilo en negrita al final de los que haya. null si el XML no es como se espera: sin negrita se lee igual. */
function addBold(styles: string): { xml: string; id: number } | null {
  const font = /<fonts count="1">(<font>)([\s\S]*?<\/font>)<\/fonts>/.exec(styles);
  const formats = /<cellXfs count="(\d+)">/.exec(styles);
  if (!font || !formats) return null;
  const id = Number(formats[1]);
  const xml = styles
    .replace(font[0], `<fonts count="2">${font[1]}${font[2]}${font[1]}<b/>${font[2]}</fonts>`)
    .replace(formats[0], `<cellXfs count="${id + 1}">`)
    .replace("</cellXfs>", `<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs>`);
  return { xml, id };
}

const boldRow = (xml: string, row: number, style: number): string =>
  xml.replace(new RegExp(`<row r="${row + 1}"[^>]*>[\\s\\S]*?</row>`), (cells) => cells.replace(/<c r="([A-Z]+\d+)"(?: s="\d+")?/g, `<c r="$1" s="${style}"`));

const FROZEN_HEADER = '<sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft"/></sheetView>';

function finish(bytes: Uint8Array, sheets: readonly SheetData[]): Uint8Array<ArrayBuffer> {
  const files = unzipSync(bytes);
  const edit = (path: string, change: (xml: string) => string) => {
    if (files[path]) files[path] = strToU8(change(strFromU8(files[path])));
  };
  const bold = files["xl/styles.xml"] ? addBold(strFromU8(files["xl/styles.xml"])) : null;
  if (bold) edit("xl/styles.xml", () => bold.xml);
  sheets.forEach((sheet, i) =>
    edit(`xl/worksheets/sheet${i + 1}.xml`, (xml) => {
      const frozen = sheet.table ? xml.replace('<sheetView workbookViewId="0"/>', FROZEN_HEADER) : xml;
      return bold ? sheet.bold.reduce((out, row) => boldRow(out, row, bold.id), frozen) : frozen;
    }),
  );
  return zipSync(files, { level: 6 });
}

export function writeWorkbook(sheets: readonly SheetData[], { title, author, createdAt }: BookProps): Uint8Array<ArrayBuffer> {
  const book = utils.book_new();
  book.Props = { Title: title, Author: author, CreatedDate: createdAt };
  for (const sheet of sheets) utils.book_append_sheet(book, toWorkSheet(sheet), sheet.name);
  // Sin comprimir: se vuelve a empaquetar en `finish`.
  const bytes = write(book, { type: "array", bookType: "xlsx", bookSST: true, compression: false }) as ArrayBuffer;
  return finish(new Uint8Array(bytes), sheets);
}
