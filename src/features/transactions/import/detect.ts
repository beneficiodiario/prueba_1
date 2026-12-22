import { foldText } from "@/lib/fold";
import { SEPARATORS, parseCsv, takeSeparatorHint, type CsvRecord } from "./csv";
import { DATE_ORDERS, parseDate, parseKind, parseSignedCents, type DateOrder, type DecimalMark } from "./values";

/** Propone qué es cada columna de un CSV y cómo se leen sus fechas e importes. Módulo puro. */

export type ColumnRole =
  | "date"
  | "concept"
  | "amount"
  | "debit"
  | "credit"
  | "balance"
  | "note"
  | "kind"
  | "category"
  | "method"
  | "tax"
  | "currency"
  | "account";

export type ColumnMap = Partial<Record<ColumnRole, number>>;

export interface ImportFormat {
  columns: ColumnMap;
  dateOrder: DateOrder;
  decimal: DecimalMark;
  /** Sin signo ni columna de tipo (extractos de tarjeta): lo positivo es gasto y lo negativo, devolución. */
  positiveIsExpense: boolean;
}

export interface CsvTable {
  /** Título de cada columna; null si el archivo no trae cabecera. */
  header: string[] | null;
  columnCount: number;
  rows: CsvRecord[];
}

/** Filas que se miran para reconocer el formato: las primeras bastan y un extracto largo no se nota. */
const SAMPLE = 300;
/** Los bancos ponen antes de la tabla el titular, la cuenta, las fechas… */
const MAX_PREAMBLE = 40;

/**
 * Títulos habituales, de más a menos preciso. Se comparan sin tildes ni signos y en este orden de
 * columnas: "Importe cargo" es un cargo antes que un importe y "Fecha valor" solo vale si no hay otra.
 */
const TITLES: readonly (readonly [ColumnRole, readonly RegExp[]])[] = [
  [
    "date",
    [
      /^(fecha|f|data) (de )?(la )?(oper|mov|transac|compra)/,
      /^(transaction|booking|operation|completed|posting) date/,
      /^(fecha|date|data|dia)$/,
      /^(fecha|f|data) (de )?(contab|asiento|apunte|registro)/,
      /^((fecha|f|data) (de )?valor|value date)/,
      /^(fecha|date|started date)\b/,
    ],
  ],
  ["kind", [/^(d h|debe haber|cargo abono|signo)$/, /^(tipo|type)\b/]],
  ["debit", [/^(importe (de )?)?(cargos?|debe|debit|gastos?|salidas?|retiradas?|adeudos?)$/, /^(money out|paid out|withdrawals?)$/]],
  ["credit", [/^(importe (de )?)?(abonos?|haber|credit|ingresos?|entradas?)$/, /^(money in|paid in|deposits?)$/]],
  ["amount", [/^(importe|import|amount|cantidad|monto)\b/, /^(euros?|eur)$/]],
  ["balance", [/^(saldo|balance|disponible)\b/]],
  ["concept", [/^(concepto|concept|concepte|descripcion|description|descripcio)$/, /^(comercio|merchant|establecimiento|payee|beneficiario)\b/, /^(concepto|descripcion|description)\b/, /^(movimiento|moviment|operacion|detalle|details?)\b/]],
  ["note", [/^(notas?|notes?|comentarios?|observaciones|memo)$/, /^(mas datos|informacion adicional|detalle|details?|movimiento|referencia|reference)\b/]],
  ["category", [/^(categoria|category)$/]],
  ["method", [/^(metodo de pago|forma de pago|payment method)$/]],
  ["tax", [/^(iva|vat)$/]],
  ["currency", [/^(moneda|divisa|currency)\b/]],
  ["account", [/^(cuenta|account)$/]],
];

const title = (cell: string) => foldText(cell).replace(/[^\p{L}\p{N}]+/gu, " ").trim();

function columnsFromTitles(cells: readonly string[]): ColumnMap {
  const titles = cells.map(title);
  const taken = new Set<number>();
  const columns: ColumnMap = {};
  for (const [role, patterns] of TITLES) {
    for (const pattern of patterns) {
      const index = titles.findIndex((text, i) => !taken.has(i) && pattern.test(text));
      if (index === -1) continue;
      columns[role] = index;
      taken.add(index);
      break;
    }
  }
  return columns;
}

const isDate = (cell: string) => DATE_ORDERS.some((order) => parseDate(cell, order) !== null);
const isNumber = (cell: string) => !isDate(cell) && ([",", "."] as const).some((mark) => parseSignedCents(cell, mark, "EUR") !== null);
/** Un número con decimales o signo: descarta códigos de oficina, referencias y números de tarjeta. */
const isAmount = (cell: string) => isNumber(cell) && /[.,]\d{1,2}(?!\d)|^\(?[-−+]|[-−+]$/.test(cell.replace(/[\s\p{L}\p{Sc}]/gu, ""));

/** Fila de títulos: al menos dos conocidos, uno de ellos la fecha o el importe, y ninguna fecha escrita. */
function isHeader(cells: readonly string[]): boolean {
  if (cells.some(isDate)) return false;
  const { date, amount, debit, credit, ...others } = columnsFromTitles(cells);
  const main = [date, amount, debit, credit].filter((c) => c !== undefined).length;
  return main > 0 && main + Object.keys(others).length >= 2;
}

function toTable(records: readonly CsvRecord[]): CsvTable {
  const lead = records.slice(0, MAX_PREAMBLE);
  const headerAt = lead.findIndex((r) => isHeader(r.cells));
  const firstRow = headerAt === -1 ? lead.findIndex((r) => r.cells.some(isDate) && r.cells.some(isNumber)) : headerAt + 1;
  const rows = firstRow === -1 ? [] : records.slice(firstRow);
  const header = headerAt === -1 ? null : records[headerAt].cells;
  const columnCount = rows.slice(0, SAMPLE).reduce((max, r) => Math.max(max, r.cells.length), header?.length ?? 0);
  return { header, columnCount, rows };
}

/** Proporción de celdas escritas de una columna que cumplen `test` (0 si está vacía). */
function share(rows: readonly CsvRecord[], column: number, test: (cell: string) => boolean): number {
  const filled = rows.map((r) => r.cells[column] ?? "").filter(Boolean);
  return filled.length === 0 ? 0 : filled.filter(test).length / filled.length;
}

const mostly = (value: number) => value >= 0.6;

/** Columnas por su título y, si falta alguna o su contenido no cuadra, por lo que llevan dentro. */
function detectColumns(table: CsvTable, sample: readonly CsvRecord[]): ColumnMap {
  const columns = table.header ? columnsFromTitles(table.header) : {};
  const drop = (role: ColumnRole, test: (cell: string) => boolean) => {
    const column = columns[role];
    if (column !== undefined && !mostly(share(sample, column, test))) delete columns[role];
  };
  drop("date", isDate);
  drop("amount", isNumber);
  drop("debit", isNumber);
  drop("credit", isNumber);
  drop("tax", isNumber);
  // "Tipo" suele decir "Compra" o "Recibo": solo sirve si distingue gastos de ingresos.
  drop("kind", (cell) => parseKind(cell) !== null);
  if (columns.amount !== undefined) {
    delete columns.debit;
    delete columns.credit;
  }

  const free = () => {
    const used = new Set(Object.values(columns));
    return Array.from({ length: table.columnCount }, (_, i) => i).filter((i) => !used.has(i));
  };
  columns.date ??= free().find((i) => mostly(share(sample, i, isDate)));
  if (columns.amount === undefined && columns.debit === undefined && columns.credit === undefined) {
    // La primera columna de importes es el movimiento; la última suele ser el saldo.
    columns.amount = free().find((i) => mostly(share(sample, i, isAmount))) ?? free().find((i) => mostly(share(sample, i, isNumber)));
  }
  if (columns.concept === undefined) {
    const length = (i: number) => sample.reduce((sum, r) => sum + (r.cells[i]?.length ?? 0), 0);
    const texts = free().filter((i) => mostly(share(sample, i, (cell) => !isDate(cell) && !isNumber(cell))));
    columns.concept = texts.sort((a, b) => length(b) - length(a))[0];
  }
  return columns;
}

/** El valor de `options` con el que se leen más celdas; en caso de empate, el primero. */
function bestBy<T>(options: readonly T[], cells: readonly string[], reads: (cell: string, option: T) => boolean): T {
  const hits = options.map((option) => cells.filter((cell) => reads(cell, option)).length);
  return options[hits.indexOf(Math.max(...hits))];
}

const cellsOf = (rows: readonly CsvRecord[], columns: ColumnMap, roles: readonly ColumnRole[]) =>
  roles.flatMap((role) => {
    const column = columns[role];
    return column === undefined ? [] : rows.map((r) => r.cells[column] ?? "").filter(Boolean);
  });

/** Formato de fechas e importes de las columnas elegidas (también al cambiarlas a mano). */
export function detectValues(table: CsvTable, columns: ColumnMap, separator: string): Omit<ImportFormat, "columns"> {
  const dates = cellsOf(table.rows, columns, ["date"]);
  const amounts = cellsOf(table.rows, columns, ["amount", "debit", "credit"]);
  const marks: readonly DecimalMark[] = separator === "," ? [".", ","] : [",", "."];
  const decimal = bestBy(marks, [...amounts, ...cellsOf(table.rows, columns, ["balance"])], (cell, mark) => parseSignedCents(cell, mark, "EUR") !== null);
  const signed = columns.kind !== undefined || columns.amount === undefined;
  return {
    dateOrder: bestBy(DATE_ORDERS, dates, (cell, order) => parseDate(cell, order) !== null),
    decimal,
    positiveIsExpense: !signed && amounts.length > 0 && !amounts.some((cell) => (parseSignedCents(cell, decimal, "EUR") ?? 0) < 0),
  };
}

export interface ReadCsv {
  table: CsvTable;
  separator: string;
  format: ImportFormat;
}

/** ¿Están las columnas imprescindibles? */
export function isComplete({ date, amount, debit, credit }: ColumnMap): boolean {
  return date !== undefined && (amount !== undefined || debit !== undefined || credit !== undefined);
}

/**
 * Lee el texto con cada separador posible y se queda con el que da una tabla con sentido: primero
 * que haya fecha e importe y, a igualdad, más columnas. Devuelve null si con ninguno hay filas.
 */
export function readCsv(source: string): ReadCsv | null {
  const { text, separator: hint } = takeSeparatorHint(source);
  let best: { read: ReadCsv; score: number } | null = null;
  for (const separator of hint ? [hint] : SEPARATORS) {
    const table = toTable(parseCsv(text, separator));
    if (table.rows.length === 0 || table.columnCount < 2) continue;
    const columns = detectColumns(table, table.rows.slice(0, SAMPLE));
    const score = (isComplete(columns) ? 1_000 : 0) + table.columnCount;
    if (!best || score > best.score) best = { read: { table, separator, format: { columns, ...detectValues(table, columns, separator) } }, score };
  }
  return best?.read ?? null;
}
