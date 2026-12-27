import { accountKind, computeBalances } from "@/features/accounts/calc";
import { membersOf, partOf } from "@/features/accounts/access";
import { permissionOf, permissionText } from "@/features/accounts/permissions";
import { FULL_SHARE, OWNER, formatShare, sharesOf } from "@/features/accounts/shares";
import { paymentMethodName } from "@/lib/categories";
import type { MoneyAccountKind, Transaction, TransactionKind } from "@/lib/db/schema";
import { date, instant, money, percent, text, time, yes } from "../cells";
import { defineSheet, type BookContext, type Column } from "../sheet";

/** Movimientos, cuentas y traspasos. */

/** Los gastos van en negativo para que sumar la columna dé el balance. */
export const signed = (cents: number, kind: TransactionKind): number => (kind === "income" ? cents : -cents);

/** Las doce primeras son las del CSV: con ellas, esta hoja se puede volver a importar. */
const MOVEMENT_COLUMNS: readonly Column<Transaction>[] = [
  { title: { es: "Fecha", en: "Date" }, cell: (tx) => date(tx.date) },
  { title: { es: "Tipo", en: "Type" }, cell: (tx, { i18n: { t } }) => text(tx.kind === "income" ? t("Ingreso", "Income") : t("Gasto", "Expense")) },
  { title: { es: "Importe", en: "Amount" }, cell: (tx) => money(signed(tx.amountCents, tx.kind), tx.currency) },
  { title: { es: "Moneda", en: "Currency" }, cell: (tx) => text(tx.currency) },
  { title: { es: "Categoría", en: "Category" }, cell: (tx, ctx) => ctx.category(tx.categoryId, tx.kind) },
  { title: { es: "Comercio", en: "Merchant" }, cell: (tx) => text(tx.merchant) },
  { title: { es: "Nota", en: "Note" }, cell: (tx) => text(tx.note) },
  { title: { es: "Método de pago", en: "Payment method" }, cell: (tx, { i18n }) => text(tx.paymentMethod && paymentMethodName(tx.paymentMethod, i18n.lang)) },
  { title: { es: "IVA", en: "VAT" }, cell: (tx) => money(tx.taxCents, tx.currency) },
  { title: { es: "Cuenta", en: "Account" }, cell: (tx, ctx) => ctx.account(tx.accountId) },
  { title: { es: "Hora", en: "Time" }, cell: (tx) => time(tx.time) },
  {
    title: { es: "Etiquetas", en: "Tags" },
    cell: (tx, { data }) => (tx.tagIds?.length ? text(data.tags.filter((tag) => tx.tagIds?.includes(tag.id)).map((tag) => tag.name).join(", ")) : null),
  },
  { title: { es: "Apuntado por", en: "Added by" }, optional: true, cell: (tx, ctx) => (tx.createdBy ? text(ctx.person(tx.createdBy)) : null) },
];

export const movements = defineSheet<Transaction>({
  id: "movements",
  name: { es: "Movimientos", en: "Transactions" },
  tables: ["transactions"],
  rows: ({ data }) => data.transactions,
  date: (tx) => tx.date,
  columns: MOVEMENT_COLUMNS,
});

interface AccountRow {
  name: string;
  kind: MoneyAccountKind;
  currency: string;
  /** null en las de otra persona: solo las ve su titular. */
  openingCents: number | null;
  balanceCents: number;
  upcomingCents: number;
  isDefault: boolean;
  owner: string | null;
  /** Lo suyo del saldo si la cuenta se reparte con porcentajes. */
  shareBps: number | null;
  partCents: number | null;
  sharedWith: string | null;
  createdAt: number | null;
}

function accountRows({ data, today, i18n: { t, lang, locale } }: BookContext): AccountRow[] {
  const balances = computeBalances(data.accounts, data.transactions, data.transfers, today);
  const own = data.accounts.map((account): AccountRow => {
    const { balanceCents, upcomingCents } = balances.get(account.id) ?? { balanceCents: account.openingCents, upcomingCents: 0 };
    const members = membersOf(data.members, account.id);
    const shares = sharesOf(members);
    const { name, kind, currency, openingCents, isDefault, createdAt } = account;
    return {
      name,
      kind,
      currency,
      openingCents,
      balanceCents,
      upcomingCents,
      isDefault,
      owner: members.length > 0 ? t("Tú", "You") : null,
      shareBps: shares?.find((s) => s.id === OWNER)?.bps ?? null,
      partCents: shares && partOf(balanceCents, shares, OWNER),
      sharedWith: members.map((m) => [m.name, m.shareBps ? formatShare(m.shareBps, locale) : null, permissionText(permissionOf(m)).label[lang].toLowerCase()].filter(Boolean).join(" · ")).join("; "),
      createdAt,
    };
  });
  const joined = data.sharedAccounts.map((account): AccountRow => {
    const { name, kind, currency, balanceCents, upcomingCents, ownerName, shareBps, partCents } = account;
    return { name, kind, currency, openingCents: null, balanceCents, upcomingCents, isDefault: false, owner: ownerName || t("Otra persona", "Someone else"), shareBps, partCents, sharedWith: null, createdAt: null };
  });
  return [...own, ...joined];
}

export const accounts = defineSheet<AccountRow>({
  id: "accounts",
  name: { es: "Cuentas", en: "Accounts" },
  tables: ["accounts", "accountMembers", "sharedWithMe"],
  rows: accountRows,
  columns: [
    { title: { es: "Cuenta", en: "Account" }, cell: (a) => text(a.name) },
    { title: { es: "Tipo", en: "Type" }, cell: (a, { i18n }) => text(accountKind(a.kind).label[i18n.lang]) },
    { title: { es: "Saldo hoy", en: "Balance today" }, cell: (a) => money(a.balanceCents, a.currency) },
    { title: { es: "Saldo inicial", en: "Opening balance" }, cell: (a) => money(a.openingCents, a.currency) },
    { title: { es: "Con fecha futura", en: "Dated in the future" }, optional: true, cell: (a) => (a.upcomingCents === 0 ? null : money(a.upcomingCents, a.currency)) },
    { title: { es: "Tu parte", en: "Your share" }, optional: true, cell: (a) => money(a.partCents, a.currency) },
    { title: { es: "Moneda", en: "Currency" }, cell: (a) => text(a.currency) },
    { title: { es: "Tu porcentaje", en: "Your percentage" }, optional: true, cell: (a) => percent(a.shareBps === null ? null : a.shareBps / FULL_SHARE) },
    { title: { es: "Principal", en: "Main" }, optional: true, cell: (a, { i18n }) => yes(a.isDefault, i18n.t) },
    { title: { es: "Titular", en: "Owner" }, optional: true, cell: (a) => text(a.owner) },
    { title: { es: "Compartida con", en: "Shared with" }, optional: true, cell: (a) => text(a.sharedWith) },
    { title: { es: "Creada", en: "Created" }, cell: (a) => instant(a.createdAt) },
  ],
});

const accountOrGone = (id: string | null, ctx: BookContext) => ctx.account(id) ?? text(ctx.i18n.t("Cuenta eliminada", "Deleted account"));

export const transfers = defineSheet({
  id: "transfers",
  name: { es: "Traspasos", en: "Transfers" },
  tables: ["transfers"],
  rows: ({ data }) => data.transfers,
  date: (row) => row.date,
  columns: [
    { title: { es: "Fecha", en: "Date" }, cell: (row) => date(row.date) },
    { title: { es: "Desde", en: "From" }, cell: (row, ctx) => accountOrGone(row.fromAccountId, ctx) },
    { title: { es: "A", en: "To" }, cell: (row, ctx) => accountOrGone(row.toAccountId, ctx) },
    { title: { es: "Sale", en: "Sent" }, cell: (row) => money(row.amountCents, row.currency) },
    { title: { es: "Moneda", en: "Currency" }, cell: (row) => text(row.currency) },
    { title: { es: "Llega", en: "Received" }, cell: (row) => money(row.receivedCents, row.receivedCurrency) },
    { title: { es: "Moneda al llegar", en: "Currency received" }, cell: (row) => text(row.receivedCurrency) },
    { title: { es: "Nota", en: "Note" }, optional: true, cell: (row) => text(row.note) },
  ],
});

export const settlements = defineSheet({
  id: "settlements",
  name: { es: "Pagos entre personas", en: "Settle-ups" },
  tables: ["accountSplits"],
  rows: ({ data }) =>
    data.accountSplits.flatMap((split) => {
      const currency = data.accounts.find((a) => a.id === split.id)?.currency;
      return currency ? split.settlements.map((s) => ({ ...s, accountId: split.id, currency })) : [];
    }),
  date: (row) => row.date,
  columns: [
    { title: { es: "Fecha", en: "Date" }, cell: (row) => date(row.date) },
    { title: { es: "Cuenta", en: "Account" }, cell: (row, ctx) => ctx.account(row.accountId) },
    { title: { es: "Paga", en: "Paid by" }, cell: (row, ctx) => text(ctx.person(row.fromId)) },
    { title: { es: "Recibe", en: "Paid to" }, cell: (row, ctx) => text(ctx.person(row.toId)) },
    { title: { es: "Importe", en: "Amount" }, cell: (row) => money(row.amountCents, row.currency) },
    { title: { es: "Moneda", en: "Currency" }, cell: (row) => text(row.currency) },
  ],
});
