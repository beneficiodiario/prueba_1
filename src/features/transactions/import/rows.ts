import { MAX_TAGS_PER_TRANSACTION } from "@/features/rules/limits";
import type { TagOption } from "@/features/rules/types";
import { categoryName, type Category } from "@/lib/categories";
import type { PaymentMethod, TransactionKind } from "@/lib/db/schema";
import { foldText } from "@/lib/fold";
import { LANGS } from "@/lib/i18n";
import { directionSource, type ColumnMap, type ColumnRole, type FileTable, type ImportFormat } from "./detect";
import { currencyOfAmount, currencyOfTitle, isUnsettled, parseCurrency, parseDate, parseKind, parseMethod, parseSignedCents, parseTime, plainText } from "./values";

/** Convierte las filas de un archivo en movimientos, con el formato elegido. Módulo puro. */

const MAX_CENTS = 1_000_000_000_00;
const MAX_MERCHANT = 120;
const MAX_NOTE = 500;
const MAX_TAG_NAME = 30;

export interface ImportRow {
  /** Posición en el archivo: identifica la fila en la pantalla. */
  index: number;
  date: string;
  time: string | null;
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
  /** Etiquetas escritas en el archivo que ya tiene la persona. */
  tagIds: string[];
  /** Todas sus celdas, saldo incluido, son iguales a las de una fila anterior. */
  repeated: boolean;
}

export type RowProblem = "date" | "total" | "amount" | "zero" | "both" | "currency" | "kind" | "status" | "cells";

export interface RowIssue {
  /** Línea del CSV, fila de la hoja o página del PDF. */
  line: number;
  problem: RowProblem;
  text: string;
}

export interface BuiltRows {
  rows: ImportRow[];
  issues: RowIssue[];
  /** Etiquetas del archivo que la persona no tiene: no se crean solas. */
  missingTags: string[];
}

type Amount = { kind: TransactionKind; amountCents: number } | { problem: RowProblem };

type Cell = (role: ColumnRole) => string;

/** Gasto o ingreso, según haya una columna con signo, una de tipo o dos de cargo y abono. */
function readAmount(cell: Cell, { decimal, positiveIsExpense }: ImportFormat, direction: ReturnType<typeof directionSource>, currency: string): Amount {
  const cents = (role: ColumnRole) => (cell(role) ? parseSignedCents(cell(role), decimal, currency) : 0);
  if (direction !== "split") {
    const value = cents("amount");
    if (value === null || !cell("amount") || Math.abs(value) > MAX_CENTS) return { problem: "amount" };
    if (value === 0) return { problem: "zero" };
    const kind = direction === "kind" ? parseKind(cell("kind")) : value > 0 !== positiveIsExpense ? "income" : "expense";
    return kind ? { kind, amountCents: Math.abs(value) } : { problem: "kind" };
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

const AMOUNT_ROLES = ["amount", "debit", "credit"] as const;

/** Moneda de una fila: la de su columna, la escrita junto al importe o la del título. Null si no se conoce o se contradicen. */
function readCurrency(cell: Cell, fallback: string): string | null {
  const column = cell("currency") ? parseCurrency(cell("currency"), fallback) : undefined;
  const written = AMOUNT_ROLES.map((role) => currencyOfAmount(cell(role), column ?? fallback)).filter((c) => c !== undefined);
  const found = new Set([...(column === undefined ? [] : [column]), ...written]);
  if (found.size > 1) return null;
  return found.size === 0 ? fallback : [...found][0];
}

/** Moneda del título de las columnas de importe ("Importe (USD)"), si dice alguna. */
function titleCurrency({ header }: FileTable, columns: ColumnMap, preferred: string): string | null {
  for (const role of AMOUNT_ROLES) {
    const column = columns[role];
    const currency = column === undefined ? null : currencyOfTitle(header?.[column] ?? "", preferred);
    if (currency) return currency;
  }
  return null;
}

/** Cuentas que nombra el archivo, en el orden en que salen ("" si alguna fila no la trae). */
export function fileAccounts(table: FileTable, columns: ColumnMap): string[] {
  const { account } = columns;
  return account === undefined ? [] : [...new Set(table.rows.map((r) => plainText(r.cells[account] ?? "")))];
}

/** Categorías por nombre, en los dos idiomas: el archivo pudo exportarse en cualquiera. */
function categoryFinder(categories: readonly Category[]) {
  const byName = new Map<string, string>();
  for (const category of categories) {
    for (const lang of LANGS) byName.set(`${category.kind}:${foldText(categoryName(category, lang)).trim()}`, category.id);
  }
  return (name: string, kind: TransactionKind) => byName.get(`${kind}:${foldText(name).trim()}`) ?? null;
}

/** Etiquetas por nombre, en una celda como la que escribe la exportación: «Casa, Viaje». Un nombre puede llevar comas. */
function tagReader(tags: readonly TagOption[], missing: Set<string>) {
  const key = (name: string) => foldText(name).trim();
  const byName = new Map(tags.map((tag) => [key(tag.name), tag.id]));
  return (cell: string): string[] => {
    const parts = cell.split(",");
    const found = new Set<string>();
    for (let at = 0; at < parts.length; ) {
      // Primero el nombre más largo: «Casa, jardín» antes que «Casa».
      let end = Math.min(parts.length, at + MAX_TAG_NAME);
      while (end > at && !byName.has(key(parts.slice(at, end).join(",")))) end -= 1;
      const id = byName.get(key(parts.slice(at, end).join(",")));
      if (id) found.add(id);
      else if (parts[at].trim()) missing.add(parts[at].trim());
      at = Math.max(end, at + 1);
    }
    return [...found].slice(0, MAX_TAGS_PER_TRANSACTION);
  };
}

/** Los totales y saldos que algunos extractos ponen al final de la tabla. */
const isTotal = (cells: readonly string[]) => /^(sub)?(total|totales|saldo|suma|balance)\b/.test(foldText(cells.find(Boolean) ?? "").trim());

const clip = (text: string, max: number) => plainText(text).slice(0, max).trim() || null;

export function buildRows(
  table: FileTable,
  format: ImportFormat,
  { currency: defaultCurrency, categories, tags = [] }: { currency: string; categories: readonly Category[]; tags?: readonly TagOption[] },
): BuiltRows {
  const { columns, dateOrder, decimal } = format;
  const direction = directionSource(table, format);
  const usualCurrency = titleCurrency(table, columns, defaultCurrency) ?? defaultCurrency;
  const findCategory = categoryFinder(categories);
  const missingTags = new Set<string>();
  const readTags = tagReader(tags, missingTags);
  const seen = new Set<string>();
  const rows: ImportRow[] = [];
  const issues: RowIssue[] = [];

  table.rows.forEach((record, index) => {
    const cell = (role: ColumnRole) => {
      const column = columns[role];
      return column === undefined ? "" : (record.cells[column] ?? "");
    };
    const fail = (problem: RowProblem) => issues.push({ line: record.line, problem, text: record.cells.filter(Boolean).join(" · ") });

    // Un separador sin comillas dentro de una celda descoloca las siguientes: "-4,50" se leería "-4".
    if (record.cells.findLastIndex(Boolean) >= table.width) return void fail("cells");
    if (isUnsettled(cell("status"))) return void fail("status");
    const date = parseDate(cell("date"), dateOrder);
    if (!date) return void fail(isTotal(record.cells) ? "total" : "date");
    const currency = readCurrency(cell, usualCurrency);
    const amount = readAmount(cell, format, direction, currency ?? usualCurrency);
    if ("problem" in amount) return void fail(amount.problem);
    if (!currency) return void fail("currency");

    const raw = record.cells.join("\u0000");
    const concept = plainText(cell("concept"));
    const taxCents = cell("tax") ? parseSignedCents(cell("tax"), decimal, currency) : null;
    rows.push({
      index,
      date,
      time: parseTime(cell("time")),
      ...amount,
      currency,
      merchant: clip(concept, MAX_MERCHANT),
      // Un concepto que no cabe en el comercio se conserva entero en la nota.
      note: clip(cell("note") || (concept.length > MAX_MERCHANT ? concept : ""), MAX_NOTE),
      categoryId: cell("category") ? findCategory(plainText(cell("category")), amount.kind) : null,
      paymentMethod: cell("method") ? parseMethod(cell("method")) : null,
      taxCents: taxCents !== null && taxCents >= 0 && taxCents <= amount.amountCents ? taxCents : null,
      account: plainText(cell("account")),
      tagIds: cell("tags") ? readTags(plainText(cell("tags"))) : [],
      // Sin columna de saldo, dos filas iguales pueden ser dos compras de verdad.
      repeated: columns.balance !== undefined && seen.has(raw),
    });
    seen.add(raw);
  });
  return { rows, issues, missingTags: [...missingTags] };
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

/**
 * Lo que cambia el saldo de hoy si los movimientos hasta `includedUntil` ya estaban en él: esos se
 * compensan en el saldo inicial de la cuenta y solo cuentan los demás. Con null cuentan todos.
 */
export function balanceEffect(
  rows: readonly Pick<ImportRow, "date" | "kind" | "amountCents">[],
  includedUntil: string | null,
  today: string,
): { openingDeltaCents: number; changeCents: number } {
  const cut = includedUntil !== null && includedUntil > today ? today : includedUntil;
  const openingDeltaCents = cut === null ? 0 : -netUntil(rows, cut) || 0;
  return { openingDeltaCents, changeCents: netUntil(rows, today) + openingDeltaCents };
}

/** Qué movimientos de los importados ya estaban en el saldo de la cuenta: ninguno, hasta un día o todos. */
export type Coverage = "none" | "until" | "all";

/** Propuesta según el día en que se puso el saldo de la cuenta: lo de ese día o anterior ya estaba dentro. */
export function coverageOf(rows: readonly Pick<ImportRow, "date">[], createdOn: string): Coverage {
  const before = rows.filter((r) => r.date <= createdOn).length;
  if (before === 0) return "none";
  return before === rows.length ? "all" : "until";
}
