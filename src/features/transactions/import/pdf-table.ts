import { foldText } from "@/lib/fold";
import type { FileRecord } from "./csv";
import { columnsFromTitles, isHeader, type ColumnRole } from "./detect";
import { DATE_ORDERS, parseDate } from "./values";

/**
 * Reconstruye las tablas de un PDF por la posición de sus palabras: un PDF no guarda filas ni columnas,
 * solo texto suelto en unas coordenadas. Las columnas salen de dónde caen las fechas y los importes, y
 * los títulos dicen qué es cada una. Lo que no encaja se deja como fila con error, no se adivina. Módulo puro.
 */

export interface PdfWord {
  text: string;
  /** Principio y final en horizontal, y línea base contada desde arriba. */
  x1: number;
  x2: number;
  y: number;
  /** Alto de la letra: con él se miden los huecos. */
  size: number;
}

interface Token extends Omit<PdfWord, "y"> {
  kind: "date" | "amount" | "text";
  /** Fecha sin año ("02/12", "2 DIC"). */
  short?: boolean;
}

interface Line {
  page: number;
  y: number;
  size: number;
  words: PdfWord[];
  tokens: Token[];
}

/** Fechas sin año y ningún periodo en el documento que diga cuál es. */
export class MissingYearError extends Error {}

// ───────────────────────── Palabras → líneas ─────────────────────────

const NUMERIC_DATE = /^(\d{1,2}[/.-]\d{1,2}[/.-](\d{4}|\d{2})|\d{4}-\d{2}-\d{2})$/;
const NAMED_DATE = /^\d{1,2}( de)? \p{L}{3,10}\.?( de)? \d{4}$/u;
const SHORT_DATE = /^\d{1,2}([/-]\d{1,2}| \p{L}{3}\.?)$/u;
/** Siempre con dos decimales: un entero puede ser una referencia, una oficina o parte del concepto. */
const AMOUNT = /^[(+\-−–]?[€$£]?[+\-−–]?(\d{1,3}([.,]\d{3})+|\d+)[.,]\d{2}[€$£]?[)+\-−–]?$/;
const AMOUNT_BEFORE = /^([+\-−–]|[€$£]|[+\-−–][€$£])$/;
const AMOUNT_AFTER = /^([+\-−–]|[€$£]|EUR|USD|GBP)$/;

const isRealDate = (text: string) => DATE_ORDERS.some((order) => parseDate(text, order) !== null);
/** 2024 es bisiesto: el 29 de febrero también vale mientras no se sepa el año. */
const isShortDate = (text: string) => SHORT_DATE.test(text) && parseDate(addYear(text, 2024), "dmy") !== null;

function addYear(text: string, year: number): string {
  const separator = /[/-]/.exec(text)?.[0] ?? " ";
  return `${text}${separator}${year}`;
}

const join = (words: readonly { text: string }[]) => words.map((w) => w.text).join(" ");
/** ¿Van seguidas, sin un hueco de columna entre medias? */
const isTight = (words: readonly PdfWord[]) => words.every((w, i) => i === 0 || w.x1 - words[i - 1].x2 < w.size * 0.8);

function dateAt(words: readonly PdfWord[], at: number): { length: number; short: boolean } | null {
  for (const length of [5, 3, 2, 1]) {
    const part = words.slice(at, at + length);
    if (part.length < length || !isTight(part)) continue;
    const text = foldText(join(part));
    if ((length === 1 ? NUMERIC_DATE : NAMED_DATE).test(text) && isRealDate(text)) return { length, short: false };
    if (length <= 2 && isShortDate(text)) return { length, short: true };
  }
  return null;
}

function amountAt(words: readonly PdfWord[], at: number): number {
  const lead = AMOUNT_BEFORE.test(words[at].text) ? 1 : 0;
  const number = words[at + lead];
  if (!number || !AMOUNT.test(number.text) || !isTight(words.slice(at, at + lead + 1))) return 0;
  const after = words[at + lead + 1];
  return lead + (after && AMOUNT_AFTER.test(after.text) && isTight([number, after]) ? 2 : 1);
}

function tokenize(words: readonly PdfWord[]): Token[] {
  const tokens: Token[] = [];
  for (let i = 0; i < words.length; ) {
    const date = dateAt(words, i);
    const amount = date ? 0 : amountAt(words, i);
    const kind = date ? "date" : amount ? "amount" : "text";
    const length = date?.length ?? (amount || 1);
    const part = words.slice(i, i + length);
    const text = kind === "amount" ? join(part).replace(/[–−]/g, "-") : join(part);
    tokens.push({ kind, text, x1: part[0].x1, x2: part[length - 1].x2, size: part[0].size, ...(date?.short && { short: true }) });
    i += length;
  }
  return tokens;
}

function toLines(words: readonly PdfWord[], page: number): Line[] {
  const lines: Line[] = [];
  for (const word of [...words].sort((a, b) => a.y - b.y)) {
    const last = lines.at(-1);
    if (last && word.y - last.y <= Math.min(last.size, word.size) * 0.4) last.words.push(word);
    else lines.push({ page, y: word.y, size: word.size, words: [word], tokens: [] });
  }
  for (const line of lines) {
    line.words.sort((a, b) => a.x1 - b.x1);
    line.tokens = tokenize(line.words);
  }
  return lines;
}

// ───────────────────────── Año de las fechas cortas ─────────────────────────

const DAY_MS = 86_400_000;
const timeOf = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
/** Una fecha de valor puede salirse unos días del periodo del extracto. */
const PERIOD_MARGIN_DAYS = 45;
const MAX_PERIOD_DAYS = 400;

/** "Del 01/12/2026 al 31/12/2026": las primeras dos fechas completas unidas así. */
function findPeriod(lines: readonly Line[]): [number, number] | null {
  for (const { tokens } of lines) {
    for (const [i, { kind, short }] of tokens.entries()) {
      const link = tokens.slice(i + 1, i + 4);
      const end = link.findIndex((t) => t.kind === "date" && !t.short);
      if (kind !== "date" || short || end < 1 || !/^([-–—]|al?|hasta( el)?|y( el)?|to|until)$/i.test(join(link.slice(0, end)))) continue;
      const [from, to] = [tokens[i], link[end]].map(({ text }) => timeOf(DATE_ORDERS.map((order) => parseDate(text, order)).find(Boolean) ?? ""));
      if (to >= from && to - from <= MAX_PERIOD_DAYS * DAY_MS) return [from, to];
    }
  }
  return null;
}

/** Completa las fechas cortas con el año del periodo. Las que no caen cerca se quedan como están. */
function completeYears(lines: readonly Line[], [from, to]: [number, number]): void {
  const years = [new Date(from).getUTCFullYear(), new Date(to).getUTCFullYear()];
  for (const token of lines.flatMap((line) => line.tokens)) {
    if (!token.short) continue;
    const options = years.flatMap((year) => {
      const text = addYear(token.text, year);
      const iso = parseDate(text, "dmy");
      if (!iso) return [];
      const time = timeOf(iso);
      return [{ text, days: Math.max(from - time, time - to, 0) / DAY_MS }];
    });
    const best = options.sort((a, b) => a.days - b.days)[0];
    if (best && best.days <= PERIOD_MARGIN_DAYS) Object.assign(token, { text: best.text, short: false });
  }
}

// ───────────────────────── Cabeceras ─────────────────────────

type Segment = Pick<PdfWord, "text" | "x1" | "x2" | "size">;

const overlap = (a: Pick<Segment, "x1" | "x2">, b: Pick<Segment, "x1" | "x2">) => Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1);

/** Palabras de una línea separadas por huecos de columna: cada trozo es un título. */
function segments({ words }: Line): Segment[] {
  const result: Segment[] = [];
  for (const { text, x1, x2, size } of words) {
    const last = result.at(-1);
    // En letra de ancho fijo un espacio ya mide 0,6 veces el alto.
    const space = Math.max(size * 0.6, ((x2 - x1) / text.length) * 1.6);
    if (last && x1 - last.x2 < space) Object.assign(last, { text: `${last.text} ${text}`, x2 });
    else result.push({ text, x1, x2, size });
  }
  return result;
}

/** Une los títulos escritos en varias líneas ("Fecha" sobre "operación"). */
function stack(above: Segment[], below: Segment[]): Segment[] {
  const result = above.map((s) => ({ ...s }));
  for (const segment of below) {
    const over = result.find((s) => overlap(s, segment) > 0);
    if (over) Object.assign(over, { text: `${over.text} ${segment.text}`, x1: Math.min(over.x1, segment.x1), x2: Math.max(over.x2, segment.x2) });
    else result.push({ ...segment });
  }
  return result.sort((a, b) => a.x1 - b.x1);
}

const roleOf = (title: string) => Object.keys(columnsFromTitles([title]))[0] as ColumnRole | undefined;
const rolesIn = (titles: readonly Segment[]) => Object.keys(columnsFromTitles(titles.map((s) => s.text))).length;

/** Cabecera que empieza en una línea, de hasta tres líneas, y cuántas ocupa. */
function headerAt(lines: readonly Line[], at: number): { titles: Segment[]; length: number } | null {
  let titles: Segment[] = [];
  let best: { titles: Segment[]; length: number } | null = null;
  for (let length = 1; length <= 3; length++) {
    const line = lines[at + length - 1];
    if (!line || line.page !== lines[at].page || line.tokens.some((t) => t.kind !== "text")) break;
    if (length > 1 && line.y - lines[at + length - 2].y > line.size * 1.8) break;
    const parts = segments(line);
    // Una segunda línea es de la cabecera si aporta columnas o si toda ella cuelga de los títulos de arriba.
    const hangs = parts.every((part) => titles.some((s) => overlap(s, part) > 0));
    titles = stack(titles, parts);
    const gained = rolesIn(titles) - (best ? rolesIn(best.titles) : 0);
    if (isHeader(titles.map((s) => s.text)) && (gained > 0 || (hangs && gained === 0))) best = { titles, length };
  }
  return best;
}

interface Section {
  titles: Segment[] | null;
  lines: Line[];
}

/** Parte el documento por sus cabeceras. La que se repite en cada página sigue siendo la misma tabla. */
function toSections(lines: readonly Line[]): Section[] {
  const bySignature = new Map<string, Section>();
  const sectionFor = (titles: Segment[] | null) => {
    const signature = foldText((titles ?? []).map((s) => s.text).join("|"));
    const section = bySignature.get(signature) ?? { titles, lines: [] };
    bySignature.set(signature, section);
    return section;
  };
  let current = sectionFor(null);
  for (let i = 0; i < lines.length; ) {
    const header = headerAt(lines, i);
    if (header) {
      current = sectionFor(header.titles);
      i += header.length;
    } else {
      current.lines.push(lines[i]);
      i += 1;
    }
  }
  return [...bySignature.values()];
}

// ───────────────────────── Columnas ─────────────────────────

interface Column {
  kind: Token["kind"];
  title: string;
  /** Lo que dice su título. */
  role?: ColumnRole;
  x1: number;
  x2: number;
}

const NUMERIC_ROLES: readonly (ColumnRole | undefined)[] = ["amount", "debit", "credit", "balance", "tax"];
const center = ({ x1, x2 }: Pick<Column, "x1" | "x2">) => (x1 + x2) / 2;

interface Band extends Column {
  count: number;
}

/** Franjas que ocupan las fechas o los importes: en una tabla, las de dos columnas no se pisan. */
function bands(tokens: readonly Token[], kind: Token["kind"]): Band[] {
  const result: Band[] = [];
  for (const { x1, x2 } of tokens.filter((t) => t.kind === kind).sort((a, b) => a.x1 - b.x1)) {
    const last = result.at(-1);
    if (last && x1 < last.x2) Object.assign(last, { x2: Math.max(last.x2, x2), count: last.count + 1 });
    else result.push({ kind, title: "", x1, x2, count: 1 });
  }
  return result;
}

const matches = (kind: Column["kind"], role: ColumnRole | undefined) => (kind === "date" ? role === "date" : NUMERIC_ROLES.includes(role));

function toColumns({ titles, lines }: Section): Column[] {
  const tokens = lines.flatMap((line) => line.tokens);
  const has = (line: Line, kind: Token["kind"]) => line.tokens.some((t) => t.kind === kind);
  const usual = Math.max(1, lines.filter((l) => has(l, "date") && has(l, "amount")).length) / 2;
  const heads = (titles ?? []).map((s) => ({ ...s, role: roleOf(s.text) }));
  // Una fecha o un importe sueltos dentro del concepto no hacen columna: o se repiten o llevan su título encima.
  const hard: Column[] = [...bands(tokens, "date"), ...bands(tokens, "amount")]
    .filter((band) => band.count >= usual || heads.some((h) => matches(band.kind, h.role) && overlap(h, band) > 0))
    .map(({ kind, title, x1, x2 }) => ({ kind, title, x1, x2 }));

  // Cada título, a la franja que tiene debajo; si no la pisa (importes a la derecha), a la más cercana de su tipo.
  const free = new Set(heads);
  const claim = (reach: (size: number) => number) => {
    for (const head of free) {
      const column = hard
        .filter((c) => !c.title && (matches(c.kind, head.role) || (!head.role && overlap(head, c) > 0)) && overlap(head, c) > -reach(head.size))
        .sort((a, b) => overlap(head, b) - overlap(head, a))[0];
      if (!column) continue;
      Object.assign(column, { title: head.text, role: head.role });
      free.delete(head);
    }
  };
  claim(() => 0);
  claim((size) => size * 4);

  const text: Column[] = [...free].map(({ text: title, role, x1, x2 }) => ({ kind: "text", title, role, x1, x2 }));
  const columns = [...hard, ...text];
  // Un hueco con texto y sin título también es una columna.
  for (const { kind, x1, x2 } of tokens) {
    if (kind === "text" && textColumns(columns, x1, x2).length === 0) columns.push({ kind: "text", title: "", x1, x2 });
  }
  return columns.sort((a, b) => center(a) - center(b));
}

/** Columnas de texto entre las mismas dos columnas de fechas o importes que un trozo de texto. */
function textColumns(columns: readonly Column[], x1: number, x2: number): Column[] {
  const zone = (at: number) => columns.filter((c) => c.kind !== "text" && center(c) < at).length;
  const here = zone((x1 + x2) / 2);
  return columns.filter((c) => c.kind === "text" && !NUMERIC_ROLES.includes(c.role) && zone(center(c)) === here);
}

function columnFor(columns: readonly Column[], token: Token): Column | undefined {
  const own = token.kind === "text" ? undefined : columns.filter((c) => c.kind === token.kind && overlap(c, token) > 0).sort((a, b) => overlap(b, token) - overlap(a, token))[0];
  if (own) return own;
  const options = textColumns(columns, token.x1, token.x2).sort((a, b) => a.x1 - b.x1);
  return options.findLast((c) => c.x1 <= token.x1 + token.size / 2) ?? options[0];
}

// ───────────────────────── Filas ─────────────────────────

interface Row {
  page: number;
  cells: string[];
  hasAmount: boolean;
}

/** Un renglón más del mismo párrafo. Más lejos ya es otra cosa: un pie de página, un aviso legal… */
const NEAR = 1.9;

function toRecords({ lines, titles }: Section, columns: readonly Column[]): FileRecord[] {
  const rows: Row[] = [];
  let open: Row | null = null;
  /** Concepto escrito por encima de la línea de su fecha. */
  let lead: string[][] = [];

  const add = (row: Row, cells: readonly string[]) => {
    row.cells = row.cells.map((cell, i) => [cell, cells[i]].filter(Boolean).join(" "));
  };
  const gapTo = (line: Line, other: Line | undefined) => (other?.page === line.page ? Math.abs(other.y - line.y) / Math.min(line.size, other.size) : Infinity);

  lines.forEach((line, i) => {
    const cells = columns.map(() => [] as string[]);
    const kinds = new Set<Token["kind"]>();
    for (const token of line.tokens) {
      const column = columnFor(columns, token);
      if (!column) continue;
      cells[columns.indexOf(column)].push(token.text);
      if (column.kind === token.kind) kinds.add(token.kind);
    }
    const texts = cells.map((parts) => parts.join(" "));
    const hasAmount = kinds.has("amount");
    const before = gapTo(line, lines[i - 1]);
    const near = before <= NEAR;

    if (kinds.has("date") || (hasAmount && !(open && near && !open.hasAmount))) {
      open = { page: line.page, cells: columns.map(() => ""), hasAmount };
      for (const part of lead) add(open, part);
      add(open, texts);
      lead = [];
      rows.push(open);
      return;
    }
    const next = lines[i + 1];
    const after = gapTo(line, next);
    if (!hasAmount && next?.tokens.some((t) => t.kind === "date") && after <= NEAR && after < before * 0.75) {
      lead = [texts];
      open = null;
      return;
    }
    lead = [];
    if (open && near) {
      add(open, texts);
      open.hasAmount ||= hasAmount;
    } else open = null;
  });

  // Fuera las columnas sin título en las que no ha quedado nada (un pie de página, por ejemplo).
  const kept = columns.flatMap((c, i) => (c.title || rows.some((row) => row.cells[i]) ? [i] : []));
  const records = rows.map(({ page, cells }) => ({ line: page, cells: kept.map((i) => cells[i]) }));
  return titles && rows.length > 0 ? [{ line: rows[0].page, cells: kept.map((i) => columns[i].title) }, ...records] : records;
}

/** Las tablas de un PDF, cada una con su cabecera si la tiene. `line` es la página de cada fila. */
export function pdfTables(pages: readonly (readonly PdfWord[])[]): FileRecord[][] {
  const lines = pages.flatMap((words, i) => toLines(words, i + 1));
  const period = findPeriod(lines);
  if (period) completeYears(lines, period);
  // Movimientos que se quedarían sin fecha: mejor decirlo que enseñar una lista de errores.
  const movements = lines.filter(({ tokens }) => tokens.some((t) => t.kind === "date") && tokens.some((t) => t.kind === "amount"));
  if (movements.filter((l) => l.tokens.some((t) => t.short)).length > movements.length / 2) throw new MissingYearError();

  const tables = toSections(lines).flatMap((section) => {
    const columns = toColumns(section);
    const complete = columns.some((c) => c.kind === "date") && columns.some((c) => c.kind === "amount");
    const records = complete ? toRecords(section, columns) : [];
    return records.length > 0 ? [{ titled: section.titles !== null, records }] : [];
  });
  // Lo que hay fuera de las tablas con cabecera es el resumen de la cuenta, no movimientos.
  const titled = tables.filter((t) => t.titled);
  return (titled.length > 0 ? titled : tables).map((t) => t.records);
}
