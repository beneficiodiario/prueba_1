import { MAX_COLUMNS, MAX_FILE_ROWS } from "./limits";

/** Tablas de un documento HTML, para los .xls que por dentro son una página web. Módulo puro. */

const ENTITIES: Record<string, string> = { nbsp: " ", amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", euro: "€", ordf: "ª", ordm: "º", middot: "·", iexcl: "¡", iquest: "¿", ndash: "–", mdash: "—", minus: "−" };
/** "&oacute;" es la letra y un acento combinable: no hace falta la lista entera. */
const ACCENTS: Record<string, string> = { acute: "\u0301", grave: "\u0300", circ: "\u0302", uml: "\u0308", tilde: "\u0303", cedil: "\u0327" };

function decodeEntities(text: string): string {
  return text.replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|([a-z])(acute|grave|circ|uml|tilde|cedil)|([a-z]{2,8}));/gi, (whole, decimal, hex, letter, accent, name) => {
    if (letter) return (letter + ACCENTS[accent.toLowerCase()]).normalize("NFC");
    if (name) return ENTITIES[name.toLowerCase()] ?? whole;
    const code = decimal ? Number(decimal) : parseInt(hex, 16);
    return code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });
}

interface Table {
  rows: string[][];
  /** Celdas que tapa otra de una fila anterior (rowspan). */
  covered: Set<string>;
  cell: string | null;
  column: number;
}

/** Un rowspan mayor solo puede ser un archivo hecho para atascar la lectura. */
const MAX_ROW_SPAN = 100;
const spanOf = (tag: string, name: string, max: number) => Math.min(Math.max(Number(new RegExp(`${name}\\s*=\\s*["']?(\\d+)`, "i").exec(tag)?.[1] ?? 1), 1), max);

export function htmlTables(html: string): string[][][] {
  const done: string[][][] = [];
  /** Las tablas pueden ir unas dentro de otras: el texto es de la celda abierta de la última. */
  const open: Table[] = [];

  const endCell = (table: Table) => {
    if (table.cell === null) return;
    table.rows.at(-1)![table.column] = decodeEntities(table.cell).replace(/\s+/g, " ").trim();
    table.cell = null;
  };
  const startCell = (table: Table, tag: string) => {
    if (table.rows.length === 0) table.rows.push([]);
    const row = table.rows.length - 1;
    const cells = table.rows[row];
    while (table.covered.has(`${row},${cells.length}`)) cells.push("");
    table.column = cells.length;
    table.cell = "";
    const width = spanOf(tag, "colspan", MAX_COLUMNS);
    const height = spanOf(tag, "rowspan", MAX_ROW_SPAN);
    for (let c = 0; c < width; c++) {
      cells.push("");
      for (let r = 1; r < height; r++) table.covered.add(`${row + r},${table.column + c}`);
    }
  };

  for (const part of html.replace(/<!--[\s\S]*?-->|<(style|script)\b[\s\S]*?<\/\1\s*>/gi, " ").split(/(<[^>]*>)/)) {
    const table = open.at(-1);
    const [, closing, name] = /^<(\/?)(table|tr|t[dh]|\w+)/i.exec(part.toLowerCase()) ?? [];
    if (!name) {
      if (table && table.cell !== null && !part.startsWith("<")) table.cell += part;
    } else if (name === "table") {
      if (!closing) open.push({ rows: [], covered: new Set(), cell: null, column: 0 });
      else if (table) {
        endCell(table);
        done.push(table.rows);
        open.pop();
      }
    } else if (table && (name === "tr" || name === "td" || name === "th")) {
      endCell(table);
      if (closing) continue;
      if (name !== "tr") startCell(table, part);
      else if (table.rows.push([]) > MAX_FILE_ROWS * 2) break;
    } else if (table && table.cell !== null) {
      // <br>, <p>… separan palabras; <b>, <span>… no las parten.
      if (/^(br|p|div|li)$/.test(name)) table.cell += " ";
    }
  }
  for (const table of open) {
    endCell(table);
    done.push(table.rows);
  }
  return done;
}
