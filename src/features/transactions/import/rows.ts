import { categoryName, type Category } from "@/lib/categories";
import type { PaymentMethod, TransactionKind } from "@/lib/db/schema";
import { foldText } from "@/lib/fold";
import { LANGS } from "@/lib/i18n";
import type { ColumnRole, CsvTable, ImportFormat } from "./detect";
import { parseCurrency, parseDate, parseKind, parseMethod, parseSignedCents, plainText } from "./values";

/** Convierte las filas de un CSV en movimientos, con el formato elegido. Módulo puro. */

const MAX_CENTS = 1_000_000_000_00;
const MAX_MERCHANT = 120;
const MAX_NOTE = 500;

export interface ImportRow {
  /** Posición en el archivo: identifica la fila en la pantalla. */
  index: number;
  date: string;
  kind: TransactionKind;
  amountCents: number;
  currency: string;
  merchant: string | null;
  note: string | null;
  /** Categoría escrita en el archivo, si coincide con una de la persona. */
  categoryId: string | null;
  paymentMethod: PaymentMethod | null;
  taxCents: number | null;
  /** Cuenta escrita en el archivo ("" si no la trae). */
  account: string;
  /** Todas sus celdas, saldo incluido, son iguales a las de una fila anterior. */
  repeated: boolean;
}

export type RowProblem = "date" | "amount" | "zero" | "both" | "currency";

export interface RowIssue {
  /** Línea del archivo. */
  line: number;
  problem: RowProblem;
  text: string;
}

export interface BuiltRows {
  rows: ImportRow[];
  issues: RowIssue[];
}

type Amount = { kind: TransactionKind; amountCents: number } | { problem: RowProblem };

/** Gasto o ingreso, según haya una columna con signo, una de tipo o dos de cargo y abono. */
function readAmount(cell: (role: ColumnRole) => string, { columns, decimal, positiveIsExpense }: ImportFormat, currency: string): Amount {
  const cents = (role: ColumnRole) => (cell(role) ? parseSignedCents(cell(role), decimal, currency) : 0);
  if (columns.amount !== undefined) {
    const value = cents("amount");
    if (value === null || !cell("amount") || Math.abs(value) > MAX_CENTS) return { problem: "amount" };
    if (value === 0) return { problem: "zero" };
    const bySign = value > 0 !== positiveIsExpense ? "income" : "expense";
    return { kind: parseKind(cell("kind")) ?? bySign, amountCents: Math.abs(value) };
  }
  const debit = cents("debit");
  const credit = cents("credit");
  if (debit === null || credit === null || (!cell("debit") && !cell("credit"))) return { problem: "amount" };
  if (debit !== 0 && credit !== 0) return { problem: "both" };
  const amountCents = Math.abs(debit || credit);
  if (amountCents === 0) return { problem: "zero" };
  if (amountCents > MAX_CENTS) return { problem: "amount" };
  return { kind: debit !== 0 ? "expense" : "income", amountCents };
}

/** Categorías por nombre, en los dos idiomas: el archivo pudo exportarse en cualquiera. */
function categoryFinder(categories: readonly Category[]) {
  const byName = new Map<string, string>();
  for (const category of categories) {
    for (const lang of LANGS) byName.set(`${category.kind}:${foldText(categoryName(category, lang)).trim()}`, category.id);
  }
  return (name: string, kind: TransactionKind) => byName.get(`${kind}:${foldText(name).trim()}`) ?? null;
}

const clip = (text: string, max: number) => plainText(text).slice(0, max).trim() || null;

export function buildRows(
  table: CsvTable,
  format: ImportFormat,
  { currency: defaultCurrency, categories }: { currency: string; categories: readonly Category[] },
): BuiltRows {
  const { columns, dateOrder, decimal } = format;
  const findCategory = categoryFinder(categories);
  const seen = new Set<string>();
  const rows: ImportRow[] = [];
  const issues: RowIssue[] = [];

  table.rows.forEach((record, index) => {
    const cell = (role: ColumnRole) => {
      const column = columns[role];
      return column === undefined ? "" : (record.cells[column] ?? "");
    };
    const fail = (problem: RowProblem) => issues.push({ line: record.line, problem, text: record.cells.filter(Boolean).join(" · ") });

    const date = parseDate(cell("date"), dateOrder);
    if (!date) return void fail("date");
    const currency = cell("currency") ? parseCurrency(cell("currency")) : defaultCurrency;
    if (!currency) return void fail("currency");
    const amount = readAmount(cell, format, currency);
    if ("problem" in amount) return void fail(amount.problem);

    const raw = record.cells.join("\u0000");
    const concept = plainText(cell("concept"));
    const taxCents = cell("tax") ? parseSignedCents(cell("tax"), decimal, currency) : null;
    rows.push({
      index,
      date,
      ...amount,
      currency,
      merchant: clip(concept, MAX_MERCHANT),
      // Un concepto que no cabe en el comercio se conserva entero en la nota.
      note: clip(cell("note") || (concept.length > MAX_MERCHANT ? concept : ""), MAX_NOTE),
      categoryId: cell("category") ? findCategory(plainText(cell("category")), amount.kind) : null,
      paymentMethod: cell("method") ? parseMethod(cell("method")) : null,
      taxCents: taxCents !== null && taxCents >= 0 && taxCents <= amount.amountCents ? taxCents : null,
      account: plainText(cell("account")),
      // Sin columna de saldo, dos filas iguales pueden ser dos compras de verdad.
      repeated: columns.balance !== undefined && seen.has(raw),
    });
    seen.add(raw);
  });
  return { rows, issues };
}

/** Lo que suman unas filas en una moneda. */
export interface RowTotals {
  currency: string;
  incomeCents: number;
  expenseCents: number;
}

export function totalsByCurrency(rows: readonly Pick<ImportRow, "currency" | "kind" | "amountCents">[]): RowTotals[] {
  const totals = new Map<string, RowTotals>();
  for (const { currency, kind, amountCents } of rows) {
    const total = totals.get(currency) ?? { currency, incomeCents: 0, expenseCents: 0 };
    if (kind === "income") total.incomeCents += amountCents;
    else total.expenseCents += amountCents;
    totals.set(currency, total);
  }
  return [...totals.values()];
}

/** Ingresos menos gastos hasta hoy: lo que cambia el saldo de la cuenta. Lo de fecha futura aún no cuenta. */
export function netUntil(rows: readonly Pick<ImportRow, "date" | "kind" | "amountCents">[], today: string): number {
  return rows.reduce((net, row) => (row.date > today ? net : net + (row.kind === "income" ? row.amountCents : -row.amountCents)), 0);
}
