/**
 * Lectura de un archivo CSV en el navegador: codificación, separador y celdas.
 * Módulo puro: el archivo nunca sale del dispositivo, solo los movimientos que se confirman.
 */

export type CsvEncoding = "utf-8" | "utf-16" | "windows-1252";

/** Una fila de un archivo, venga de un CSV, de una hoja de cálculo o de un PDF. */
export interface FileRecord {
  /** Línea del CSV, fila de la hoja o página del PDF (desde 1), para señalar los errores. */
  line: number;
  cells: string[];
}

const startsWith = (bytes: Uint8Array, signature: readonly number[]) => signature.every((byte, i) => bytes[i] === byte);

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
function split(text: string, separator: string, quotes: boolean, max: number): FileRecord[] | null {
  const records: FileRecord[] = [];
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
export function parseCsv(text: string, separator: string, max = Infinity): FileRecord[] {
  return split(text, separator, true, max) ?? split(text, separator, false, max) ?? [];
}

export const SEPARATORS = [";", "\t", ",", "|"] as const;

/** Primera línea "sep=;" que añade Excel: dice el separador y no es una fila. */
export function takeSeparatorHint(text: string): { text: string; separator: string | null } {
  const hint = /^\s*"?sep=(.)"?\s*(?:\r\n|\n|\r)/i.exec(text);
  return hint ? { text: text.slice(hint[0].length), separator: hint[1] } : { text, separator: null };
}
