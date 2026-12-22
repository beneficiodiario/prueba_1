/**
 * Lectura de un archivo CSV en el navegador: codificación, separador y celdas.
 * Módulo puro: el archivo nunca sale del dispositivo, solo los movimientos que se confirman.
 */

/** Un extracto de varios años ronda 1 MB: por encima no es un CSV del banco. */
export const MAX_FILE_BYTES = 5 * 1024 * 1024;

export type CsvEncoding = "utf-8" | "utf-16" | "windows-1252";
export type FileProblem = "empty" | "too-big" | "spreadsheet" | "pdf" | "not-csv";

export interface CsvRecord {
  /** Línea del archivo en la que empieza (desde 1), para señalar los errores. */
  line: number;
  cells: string[];
}

const startsWith = (bytes: Uint8Array, signature: readonly number[]) => signature.every((byte, i) => bytes[i] === byte);

/** Reconoce lo que no es un CSV por sus primeros bytes, aunque el nombre diga otra cosa. */
export function fileProblem(bytes: Uint8Array): FileProblem | null {
  if (bytes.length === 0) return "empty";
  if (bytes.length > MAX_FILE_BYTES) return "too-big";
  if (startsWith(bytes, [0x25, 0x50, 0x44, 0x46])) return "pdf";
  // ZIP (.xlsx, .ods, .numbers) y el contenedor antiguo de Office (.xls).
  if (startsWith(bytes, [0x50, 0x4b, 0x03, 0x04]) || startsWith(bytes, [0xd0, 0xcf, 0x11, 0xe0])) return "spreadsheet";
  // Algunos bancos descargan una tabla HTML o XML con extensión .xls.
  const head = new TextDecoder("windows-1252").decode(bytes.subarray(0, 512)).trimStart().toLowerCase();
  if (/^(ï»¿)?\s*<(!doctype|html|table|\?xml|meta)/.test(head)) return "spreadsheet";
  return null;
}

/** UTF-8 (con o sin BOM), UTF-16 con BOM o, si el texto no es UTF-8 válido, Windows-1252. */
export function decodeCsv(bytes: Uint8Array): { text: string; encoding: CsvEncoding } {
  if (startsWith(bytes, [0xff, 0xfe])) return { text: new TextDecoder("utf-16le").decode(bytes), encoding: "utf-16" };
  if (startsWith(bytes, [0xfe, 0xff])) return { text: new TextDecoder("utf-16be").decode(bytes), encoding: "utf-16" };
  try {
    return { text: new TextDecoder("utf-8", { fatal: true }).decode(bytes), encoding: "utf-8" };
  } catch {
    return { text: new TextDecoder("windows-1252").decode(bytes), encoding: "windows-1252" };
  }
}

/** Trocea el texto en registros, hasta `max`. Devuelve null si unas comillas no llegan a cerrarse. */
function split(text: string, separator: string, quotes: boolean, max: number): CsvRecord[] | null {
  const records: CsvRecord[] = [];
  let cells: string[] = [];
  let cell = "";
  let quoted = false;
  let line = 1;
  let start = 1;

  const endCell = () => {
    cells.push(cell.replace(/\s+/g, " ").trim());
    cell = "";
  };
  const endRecord = () => {
    endCell();
    if (cells.some(Boolean)) records.push({ line: start, cells });
    cells = [];
  };

  for (let i = 0; i < text.length && records.length < max; i++) {
    const char = text[i];
    if (char === "\n" || (char === "\r" && text[i + 1] !== "\n")) line += 1;
    if (quoted) {
      if (char !== '"') cell += char;
      else if (text[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else quoted = false;
      continue;
    }
    if (quotes && char === '"' && cell.trim() === "") {
      quoted = true;
      cell = "";
    } else if (char === separator) endCell();
    else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[i + 1] === "\n") continue;
      endRecord();
      start = line;
    } else cell += char;
  }
  if (quoted) return null;
  if (records.length < max) endRecord();
  return records;
}

/** Registros con alguna celda escrita. Unas comillas sueltas (p. ej. 32" en un concepto) se leen como texto. */
export function parseCsv(text: string, separator: string, max = Infinity): CsvRecord[] {
  return split(text, separator, true, max) ?? split(text, separator, false, max) ?? [];
}

export const SEPARATORS = [";", "\t", ",", "|"] as const;

/** Primera línea "sep=;" que añade Excel: dice el separador y no es una fila. */
export function takeSeparatorHint(text: string): { text: string; separator: string | null } {
  const hint = /^\s*"?sep=(.)"?\s*(?:\r\n|\n|\r)/i.exec(text);
  return hint ? { text: text.slice(hint[0].length), separator: hint[1] } : { text, separator: null };
}
