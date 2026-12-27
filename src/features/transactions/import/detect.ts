import { bankFormatOf } from "./banks";
import { SEPARATORS, parseCsv, takeSeparatorHint, type FileRecord } from "./csv";
import { MAX_COLUMNS, MAX_FILE_ROWS } from "./limits";
import { DATE_ORDERS, parseDate, parseKind, parseSignedCents, titleText, type DateOrder, type DecimalMark } from "./values";

/** Propone qué es cada columna de una tabla y cómo se leen sus fechas e importes. Módulo puro. */

export type ColumnRole =
  | "date"
  | "time"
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
  | "account"
  | "tags"
  /** Si se completó o se quedó pendiente, rechazado o anulado. */
  | "status";

export type ColumnMap = Partial<Record<ColumnRole, number>>;

export interface ImportFormat {
  columns: ColumnMap;
  dateOrder: DateOrder;
  decimal: DecimalMark;
  /** Extractos de tarjeta: lo positivo es gasto y lo negativo, devolución o pago. */
  positiveIsExpense: boolean;
}

export interface FileTable {
  /** Título de cada columna; null si el archivo no trae cabecera. */
  header: string[] | null;
  /** Celdas que debe tener una fila. Si trae más, un separador se ha colado dentro de una celda. */
  width: number;
  /** Columnas que se pueden elegir. */
  columnCount: number;
  rows: FileRecord[];
  /** El archivo trae más filas: `rows` son solo las primeras. */
  truncated: boolean;
}

/** Filas que se miran para reconocer el formato: las primeras bastan y un extracto largo no se nota. */
const SAMPLE = 300;
/** Los bancos ponen antes de la tabla el titular, la cuenta, las fechas… */
export const MAX_PREAMBLE = 40;
/** Filas, lo de antes de la tabla y una más, para saber que el archivo sigue. */
const MAX_RECORDS = MAX_FILE_ROWS + MAX_PREAMBLE + 1;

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
  ["concept", [/^(concepto|concept|concepte|descripcion|description|descripcio)$/, /^((partner|counterparty|payee) name|comercio|merchant|establecimiento|payee|beneficiario)\b/, /^(concepto|descripcion|description)\b/, /^(movimiento|moviment|operacion|detalle|details?)\b/]],
  ["note", [/^(notas?|notes?|comentarios?|observaciones|memo)$/, /^(mas datos|informacion adicional|detalle|details?|movimiento|referencia|(payment )?reference)\b/]],
  ["category", [/^(categoria|category)$/]],
  ["method", [/^(metodo de pago|forma de pago|payment method)$/]],
  ["tax", [/^(iva|vat)$/]],
  ["currency", [/^(moneda|divisa|currency)\b/]],
  ["account", [/^(cuenta|account)$/]],
  ["time", [/^(hora|time)$/]],
  ["tags", [/^(etiquetas|tags)$/]],
  ["status", [/^(estado|state|status)$/]],
];

/** Un número de cuenta no es el concepto, ni la cuenta por su nombre. */
const ACCOUNT_NUMBER_TITLE = /\b(iban|bic|swift)\b/;
const isIban = (cell: string) => cell.length <= 42 && /^[a-z]{2}\d{2}[a-z\d*]{11,30}$/i.test(cell.replaceAll(" ", ""));

export function columnsFromTitles(cells: readonly string[]): ColumnMap {
  const titles = cells.slice(0, MAX_COLUMNS).map(titleText);
  const taken = new Set<number>();
  const columns: ColumnMap = {};
  for (const [role, patterns] of TITLES) {
    for (const pattern of patterns) {
      const index = titles.findIndex((text, i) => !taken.has(i) && !ACCOUNT_NUMBER_TITLE.test(text) && pattern.test(text));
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
export function isHeader(cells: readonly string[]): boolean {
  if (cells.some(isDate)) return false;
  const { date, amount, debit, credit, ...others } = columnsFromTitles(cells);
  const main = [date, amount, debit, credit].filter((c) => c !== undefined).length;
  return main > 0 && main + Object.keys(others).length >= 2;
}

function toTable(records: readonly FileRecord[], sheet: string | null): FileTable {
  const lead = records.slice(0, MAX_PREAMBLE).map((r) => ({ cells: r.cells.slice(0, MAX_COLUMNS) }));
  // Una cabecera comprobada manda sobre otra que vaya antes: Bankinter pone primero la tabla de los pendientes.
  const known = lead.findIndex((r) => bankFormatOf(r.cells, sheet));
  const headerAt = known === -1 ? lead.findIndex((r) => isHeader(r.cells)) : known;
  const firstRow = headerAt === -1 ? lead.findIndex((r) => r.cells.some(isDate) && r.cells.some(isNumber)) : headerAt + 1;
  const rows = firstRow === -1 ? [] : records.slice(firstRow);
  const header = headerAt === -1 ? null : records[headerAt].cells;
  const width = header?.length ?? usualWidth(rows.slice(0, SAMPLE));
  return { header, width, columnCount: Math.min(width, MAX_COLUMNS), rows: rows.slice(0, MAX_FILE_ROWS), truncated: rows.length > MAX_FILE_ROWS };
}

/** El número de celdas que más se repite. */
function usualWidth(rows: readonly FileRecord[]): number {
  const counts = new Map<number, number>();
  for (const { cells } of rows) counts.set(cells.length, (counts.get(cells.length) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]?.[0] ?? 0;
}

/** Proporción de celdas escritas de una columna que cumplen `test` (0 si está vacía). */
function share(rows: readonly FileRecord[], column: number, test: (cell: string) => boolean): number {
  const filled = rows.map((r) => r.cells[column] ?? "").filter(Boolean);
  return filled.length === 0 ? 0 : filled.filter(test).length / filled.length;
}

const mostly = (value: number) => value >= 0.6;

/** Columnas por su título y, si falta alguna o su contenido no cuadra, por lo que llevan dentro. */
function detectColumns(table: FileTable, sample: readonly FileRecord[]): ColumnMap {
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
  if (columns.concept !== undefined && mostly(share(sample, columns.concept, isIban))) delete columns.concept;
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
    const texts = free().filter((i) => mostly(share(sample, i, (cell) => !isDate(cell) && !isNumber(cell) && !isIban(cell))) && !ACCOUNT_NUMBER_TITLE.test(titleText(table.header?.[i] ?? "")));
    columns.concept = texts.sort((a, b) => length(b) - length(a))[0];
  }
  return columns;
}

/** El valor de `options` con el que se leen más celdas; en caso de empate, el primero. */
function bestBy<T>(options: readonly T[], cells: readonly string[], reads: (cell: string, option: T) => boolean): T {
  const hits = options.map((option) => cells.filter((cell) => reads(cell, option)).length);
  return options[hits.indexOf(Math.max(...hits))];
}

const cellsOf = (rows: readonly FileRecord[], columns: ColumnMap, roles: readonly ColumnRole[]) =>
  roles.flatMap((role) => {
    const column = columns[role];
    return column === undefined ? [] : rows.map((r) => r.cells[column] ?? "").filter(Boolean);
  });

/** Formato de fechas e importes de las columnas elegidas (también al cambiarlas a mano). `separator`: el del CSV, o null. */
export function detectValues(table: FileTable, columns: ColumnMap, separator: string | null): Omit<ImportFormat, "columns"> {
  const dates = cellsOf(table.rows, columns, ["date"]);
  const amounts = cellsOf(table.rows, columns, ["amount", "debit", "credit"]);
  const marks: readonly DecimalMark[] = separator === "," ? [".", ","] : [",", "."];
  const decimal = bestBy(marks, [...amounts, ...cellsOf(table.rows, columns, ["balance"])], (cell, mark) => parseSignedCents(cell, mark, "EUR") !== null);
  return {
    dateOrder: bestBy(DATE_ORDERS, dates, (cell, order) => parseDate(cell, order) !== null),
    decimal,
    // Solo sin ninguna otra pista. Con saldo es una cuenta, y lo positivo entra; con "+", también.
    positiveIsExpense:
      columns.amount !== undefined && columns.kind === undefined && columns.balance === undefined && amounts.length > 0 && !hasSigns(amounts, decimal),
  };
}

const isNegative = (cell: string, decimal: DecimalMark) => (parseSignedCents(cell, decimal, "EUR") ?? 0) < 0;
const hasSigns = (amounts: readonly string[], decimal: DecimalMark) => amounts.some((cell) => cell.includes("+") || isNegative(cell, decimal));

/**
 * De dónde sale si una fila es gasto o ingreso: de tener cargo y abono en dos columnas, de la columna
 * de tipo o del signo del importe. Si los importes llevan signo, manda sobre lo que diga el tipo.
 */
export function directionSource(table: FileTable, { columns, decimal }: Pick<ImportFormat, "columns" | "decimal">): "split" | "kind" | "sign" {
  if (columns.amount === undefined) return "split";
  return columns.kind === undefined || hasSigns(cellsOf(table.rows, columns, ["amount"]), decimal) ? "sign" : "kind";
}

/**
 * ¿Hay que preguntar si lo positivo entra o sale? Sí cuando la mitad o más es positivo y nada lo aclara:
 * ni un "+" ni una columna de saldo con importes de los dos signos, que solo lleva una cuenta.
 */
export function isDirectionUnclear(table: FileTable, format: Pick<ImportFormat, "columns" | "decimal">): boolean {
  if (directionSource(table, format) !== "sign") return false;
  const amounts = cellsOf(table.rows, format.columns, ["amount"]);
  if (amounts.some((cell) => cell.includes("+"))) return false;
  const signs = amounts.map((cell) => Math.sign(parseSignedCents(cell, format.decimal, "EUR") ?? 0));
  if (format.columns.balance !== undefined && signs.includes(-1)) return false;
  return signs.includes(1) && signs.reduce((sum, sign) => sum + sign, 0) >= 0;
}

export interface ReadTable {
  table: FileTable;
  /** Separador del CSV; null si el archivo es otra cosa. */
  separator: string | null;
  format: ImportFormat;
  /** Entidad de la que es el extracto, si su cabecera es una de las comprobadas. */
  bank: string | null;
}

/** ¿Están las columnas imprescindibles? */
export function isComplete({ date, amount, debit, credit }: ColumnMap): boolean {
  return date !== undefined && (amount !== undefined || debit !== undefined || credit !== undefined);
}

/** Primero que haya fecha e importe y, a igualdad, más columnas. */
const scoreOf = ({ table, format }: ReadTable) => (isComplete(format.columns) ? 1_000 : 0) + table.columnCount;

/** Busca la tabla de movimientos entre las filas de un CSV (con su separador) o de una hoja (con su nombre). Null si no hay ninguna. */
export function readRecords(records: readonly FileRecord[], { separator = null, sheet = null }: { separator?: string | null; sheet?: string | null }): ReadTable | null {
  const table = toTable(records, sheet);
  if (table.rows.length === 0 || table.columnCount < 2) return null;
  const known = table.header && bankFormatOf(table.header, sheet);
  const columns = known?.columns ?? detectColumns(table, table.rows.slice(0, SAMPLE));
  return { table, separator, format: { columns, ...detectValues(table, columns, separator) }, bank: known?.bank ?? null };
}

/** Lee el texto con cada separador posible y se queda con el que da una tabla con sentido. */
export function readCsv(source: string): ReadTable | null {
  const { text, separator: hint } = takeSeparatorHint(source);
  let best: ReadTable | null = null;
  for (const separator of hint ? [hint] : SEPARATORS) {
    const read = readRecords(parseCsv(text, separator, MAX_RECORDS), { separator });
    if (read && (!best || scoreOf(read) > scoreOf(best))) best = read;
  }
  return best;
}
