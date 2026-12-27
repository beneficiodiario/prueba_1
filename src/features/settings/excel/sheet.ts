import type { SharedAccountSummary } from "@/features/accounts/sharing";
import type { PropertyView } from "@/features/property/calc";
import { FALLBACK_CATEGORY, categoryName, findCategory, mergeCategories, type Category } from "@/lib/categories";
import type { tables } from "@/lib/db";
import type {
  AccountMember,
  AccountSplit,
  Asset,
  Budget,
  CollectionCard,
  CustomCategory,
  DividendPayment,
  InvestmentOp,
  MoneyAccount,
  MoneyTransfer,
  PriceAlert,
  RecurringExpense,
  SavingsGoal,
  SplitExpense,
  Tag,
  Transaction,
  TransactionKind,
  TransactionRule,
  Wallet,
  WalletBalance,
} from "@/lib/db/schema";
import type { ISODate } from "@/lib/dates";
import type { I18n, Lang } from "@/lib/i18n";
import { text, type Cell } from "./cells";
import type { SheetData } from "./workbook";

/** Cómo se declara una hoja del Excel y qué datos recibe. Módulo puro. */

export type TableName = keyof typeof tables;
type Text = Record<Lang, string>;

/** Los dos días van incluidos. */
export interface Period {
  from: ISODate;
  to: ISODate;
}

/** Operación en acciones de hoy, como en su pantalla: con los splits de después ya aplicados. */
export type OperationRow = Pick<InvestmentOp, "id" | "assetId" | "side" | "closing" | "date" | "units" | "unitPrice" | "amountCents" | "currency" | "fxRate" | "feeCents" | "premiumCents" | "note">;

/** Lo que se tiene hoy de un activo. Los importes, en la moneda base; null si no se pueden calcular. */
export interface Holding {
  asset: Asset;
  units: number | null;
  avgPrice: number | null;
  investedCents: number | null;
  realizedCents: number | null;
  firstDate: ISODate | null;
}

/** Los datos de la persona: sus filas y lo que la app calcula con ellas. Nada de esto lleva claves ni ids de otras personas. */
export interface BookData {
  baseCurrency: string;
  transactions: readonly Transaction[];
  categories: readonly CustomCategory[];
  budgets: readonly Budget[];
  tags: readonly Tag[];
  rules: readonly TransactionRule[];
  accounts: readonly MoneyAccount[];
  transfers: readonly MoneyTransfer[];
  /** Personas con acceso a sus cuentas y lo que se han devuelto entre ellas. */
  members: readonly AccountMember[];
  accountSplits: readonly AccountSplit[];
  /** Cuentas de otras personas, con lo mismo que enseña la pantalla de Cuentas. Sus movimientos son de su titular. */
  sharedAccounts: readonly SharedAccountSummary[];
  recurring: readonly RecurringExpense[];
  goals: readonly SavingsGoal[];
  properties: readonly PropertyView[];
  holdings: readonly Holding[];
  operations: readonly OperationRow[];
  dividends: readonly DividendPayment[];
  priceAlerts: readonly PriceAlert[];
  wallets: readonly Wallet[];
  walletBalances: readonly WalletBalance[];
  splits: readonly SplitExpense[];
  cards: readonly CollectionCard[];
}

export interface BookContext {
  data: BookData;
  i18n: I18n;
  today: ISODate;
  period: Period | null;
  /** Predefinidas y propias. */
  categories: readonly Category[];
  /** Nombre de la categoría de algo ya apuntado: si se borró, la genérica de su tipo. */
  category: (id: string | null | undefined, kind?: TransactionKind) => Cell;
  /** Nombre de una cuenta propia. Vacío si no tiene o se borró. */
  account: (id: string | null | undefined) => Cell;
  /** Una persona de sus cuentas compartidas: null = la titular, «Tú». */
  person: (memberId: string | null) => string;
}

export function bookContext(data: BookData, { i18n, today, period }: Pick<BookContext, "i18n" | "today" | "period">): BookContext {
  const categories = mergeCategories([...data.categories]);
  const accounts = new Map(data.accounts.map((a) => [a.id, a.name]));
  const people = new Map(data.members.map((m) => [m.id, m.name]));
  return {
    data,
    i18n,
    today,
    period,
    categories,
    category: (id, kind = "expense") => text(categoryName(findCategory(id ?? FALLBACK_CATEGORY[kind], categories, kind), i18n.lang)),
    account: (id) => (id ? text(accounts.get(id)) : null),
    person: (id) => (id === null ? i18n.t("Tú", "You") : (people.get(id) ?? i18n.t("Alguien que ya no está", "Someone who left"))),
  };
}

export interface Column<Row> {
  title: Text;
  cell: (row: Row, ctx: BookContext) => Cell;
  /** Sin nada en ninguna fila, la columna no sale. */
  optional?: true;
}

interface SheetSpec<Row> {
  id: string;
  /** 31 caracteres como mucho y sin : \ / ? * [ ] */
  name: Text;
  /** Tablas de la persona que se cuentan en esta hoja. Todas tienen que estar en alguna o en `EXCLUDED_TABLES`. */
  tables: readonly TableName[];
  rows: (ctx: BookContext) => readonly Row[];
  /** Fecha con la que se decide si una fila entra en el periodo. Sin ella, la hoja sale siempre entera. */
  date?: (row: Row) => ISODate;
  columns: readonly Column<Row>[];
}

export interface SheetDef extends Pick<SheetSpec<never>, "id" | "name" | "tables"> {
  /** El periodo elegido la recorta. */
  dated: boolean;
  /** null si no hay nada que contar. */
  build: (ctx: BookContext) => SheetData | null;
}

export function defineSheet<Row>({ date, rows, columns, ...spec }: SheetSpec<Row>): SheetDef {
  return {
    ...spec,
    dated: date !== undefined,
    build: (ctx) => {
      const { period } = ctx;
      const all = rows(ctx);
      const wanted = date && period ? all.filter((row) => date(row) >= period.from && date(row) <= period.to) : all;
      if (wanted.length === 0) return null;
      const { lang } = ctx.i18n;
      const body = wanted.map((row) => columns.map((column) => column.cell(row, ctx)));
      const shown = columns.flatMap((column, i) => (column.optional && body.every((cells) => cells[i] === null) ? [] : [i]));
      return {
        name: spec.name[lang],
        table: true,
        bold: [0],
        rows: [shown.map((i) => text(columns[i].title[lang])), ...body.map((cells) => shown.map((i) => cells[i]))],
      };
    },
  };
}
