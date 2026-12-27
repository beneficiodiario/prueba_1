import { netCentsOf } from "@/features/investments/dividends/calc";
import { isLoan, type LoanDetails, type MetalDetails, type OptionDetails } from "@/features/investments/products";
import { loanStatusLabel, operationLabel, payoutLabel, typeLabel } from "@/features/investments/product-text";
import { kindLabel } from "@/features/investments/types";
import { getSource } from "@/features/wallets/sources";
import type { Asset, AssetDetails, DividendPayment, Wallet, WalletBalance } from "@/lib/db/schema";
import { getChainMeta } from "@/server/chains/catalog";
import { date, instant, integer, money, percent, quantity, text } from "../cells";
import { defineSheet, type BookContext, type Column, type Holding, type OperationRow } from "../sheet";

/** Inversiones y carteras. Sin precios de mercado: solo lo que la persona ha apuntado y lo que sale de ello. */

const loanOf = ({ asset: { details } }: Holding): LoanDetails | null => (isLoan(details) ? details : null);
const optionOf = ({ asset: { details } }: Holding): OptionDetails | null => (details?.kind === "option" ? details : null);
const metalOf = ({ asset: { details } }: Holding): MetalDetails | null => (details?.kind === "metal" ? details : null);

/** En un plan sin valor liquidativo, las unidades son un reparto interno que la app no enseña. */
const hasUnits = (details: AssetDetails | null | undefined): boolean => !(details?.kind === "pension" && !details.byUnits);

export const assets = defineSheet<Holding>({
  id: "assets",
  name: { es: "Activos", en: "Assets" },
  tables: ["assets"],
  rows: ({ data }) => data.holdings,
  columns: [
    { title: { es: "Activo", en: "Asset" }, cell: ({ asset }) => text(asset.name) },
    { title: { es: "Símbolo", en: "Symbol" }, cell: ({ asset }) => text(asset.symbol) },
    { title: { es: "Tipo", en: "Type" }, cell: ({ asset }, { i18n }) => text(kindLabel(asset.kind, i18n.lang)) },
    { title: { es: "Detalle", en: "Detail" }, optional: true, cell: ({ asset }, { i18n }) => (asset.details && asset.details.kind !== "pension" ? text(typeLabel(asset.details, i18n.t)) : null) },
    { title: { es: "Unidades", en: "Units" }, cell: ({ asset, units }) => (hasUnits(asset.details) ? quantity(units) : null) },
    { title: { es: "Precio medio", en: "Average price" }, cell: ({ asset, avgPrice }) => (hasUnits(asset.details) ? quantity(avgPrice) : null) },
    { title: { es: "Precio puesto a mano", en: "Price set by hand" }, optional: true, cell: ({ asset }) => (hasUnits(asset.details) ? quantity(asset.manualPrice) : null) },
    { title: { es: "Moneda del precio", en: "Price currency" }, cell: ({ asset }) => text(asset.quoteCurrency) },
    { title: { es: "Invertido", en: "Invested" }, cell: ({ investedCents }, { data }) => money(investedCents, data.baseCurrency) },
    { title: { es: "Ganado en ventas", en: "Gained on sales" }, cell: ({ realizedCents }, { data }) => money(realizedCents, data.baseCurrency) },
    { title: { es: "Moneda", en: "Currency" }, cell: (_, { data }) => text(data.baseCurrency) },
    { title: { es: "Desde", en: "Since" }, cell: ({ firstDate }) => date(firstDate) },
    { title: { es: "Plataforma", en: "Platform" }, optional: true, cell: ({ asset: { details } }) => text(details?.kind === "crowdfunding" ? details.platform : null) },
    { title: { es: "Estado", en: "Status" }, optional: true, cell: ({ asset: { details } }, { i18n }) => text(details?.kind === "crowdfunding" ? loanStatusLabel(details.status, i18n.t) : null) },
    { title: { es: "Interés anual", en: "Annual interest" }, optional: true, cell: (h) => percent(loanOf(h)?.annualRate) },
    { title: { es: "Paga intereses", en: "Pays interest" }, optional: true, cell: (h, { i18n }) => text(loanOf(h) && payoutLabel(loanOf(h)!.payout, i18n.t)) },
    { title: { es: "Vence", en: "Due" }, optional: true, cell: (h) => date(loanOf(h)?.maturityDate ?? optionOf(h)?.expiry) },
    { title: { es: "Subyacente", en: "Underlying" }, optional: true, cell: (h) => text(optionOf(h)?.underlying) },
    { title: { es: "Precio de ejercicio", en: "Strike price" }, optional: true, cell: (h) => quantity(optionOf(h)?.strike) },
    { title: { es: "Unidades por contrato", en: "Units per contract" }, optional: true, cell: (h) => quantity(optionOf(h)?.multiplier) },
    { title: { es: "Pureza", en: "Purity" }, optional: true, cell: (h) => percent(metalOf(h)?.purity) },
  ],
});

const assetOf = (id: string, { data }: BookContext): Asset | undefined => data.holdings.find(({ asset }) => asset.id === id)?.asset;
const assetName = <Row extends { assetId: string }>(): Column<Row>[] => [
  { title: { es: "Activo", en: "Asset" }, cell: (row, ctx) => text(assetOf(row.assetId, ctx)?.name) },
  { title: { es: "Símbolo", en: "Symbol" }, cell: (row, ctx) => text(assetOf(row.assetId, ctx)?.symbol) },
];

export const operations = defineSheet<OperationRow>({
  id: "operations",
  name: { es: "Operaciones", en: "Trades" },
  tables: ["investmentOps"],
  rows: ({ data }) => data.operations,
  date: (op) => op.date,
  columns: [
    { title: { es: "Fecha", en: "Date" }, cell: (op) => date(op.date) },
    ...assetName<OperationRow>(),
    { title: { es: "Operación", en: "Trade" }, cell: (op, ctx) => text(operationLabel({ side: op.side, closing: op.closing ?? null }, assetOf(op.assetId, ctx)?.details ?? null, ctx.i18n.t)) },
    { title: { es: "Unidades", en: "Units" }, cell: (op, ctx) => (hasUnits(assetOf(op.assetId, ctx)?.details) ? quantity(op.units) : null) },
    { title: { es: "Precio", en: "Price" }, cell: (op, ctx) => (hasUnits(assetOf(op.assetId, ctx)?.details) ? quantity(op.unitPrice) : null) },
    { title: { es: "Moneda del precio", en: "Price currency" }, cell: (op, ctx) => text(assetOf(op.assetId, ctx)?.quoteCurrency) },
    { title: { es: "Importe", en: "Amount" }, cell: (op) => money(op.amountCents, op.currency) },
    { title: { es: "Comisión", en: "Fee" }, cell: (op) => money(op.feeCents, op.currency) },
    { title: { es: "Sobre el metal", en: "Over the metal" }, optional: true, cell: (op) => money(op.premiumCents, op.currency) },
    { title: { es: "Moneda", en: "Currency" }, cell: (op) => text(op.currency) },
    { title: { es: "Cambio", en: "Exchange rate" }, cell: (op) => quantity(op.fxRate) },
    { title: { es: "Nota", en: "Note" }, optional: true, cell: (op) => text(op.note) },
  ],
});

const accountCurrency = (id: string | null, { data }: BookContext) => data.accounts.find((a) => a.id === id)?.currency;

export const dividends = defineSheet<DividendPayment>({
  id: "dividends",
  name: { es: "Dividendos", en: "Dividends" },
  tables: ["dividends"],
  rows: ({ data }) => data.dividends,
  date: (row) => row.date,
  columns: [
    { title: { es: "Fecha", en: "Date" }, cell: (row) => date(row.date) },
    ...assetName<DividendPayment>(),
    { title: { es: "Tipo", en: "Type" }, cell: (row, { i18n: { t } }) => text(row.type === "interest" ? t("Interés", "Interest") : t("Dividendo", "Dividend")) },
    { title: { es: "Bruto", en: "Gross" }, cell: (row) => money(row.grossCents, row.currency) },
    { title: { es: "Retenido en origen", en: "Withheld at source" }, cell: (row) => money(row.originTaxCents, row.currency) },
    { title: { es: "Retenido en España", en: "Withheld in Spain" }, cell: (row) => money(row.spainTaxCents, row.currency) },
    { title: { es: "Neto", en: "Net" }, cell: (row) => money(netCentsOf(row), row.currency) },
    { title: { es: "Moneda", en: "Currency" }, cell: (row) => text(row.currency) },
    { title: { es: "Cuenta", en: "Account" }, optional: true, cell: (row, ctx) => ctx.account(row.accountId) },
    { title: { es: "Llegó a la cuenta", en: "Reached the account" }, optional: true, cell: (row, ctx) => money(row.receivedCents, accountCurrency(row.accountId, ctx) ?? row.currency) },
    { title: { es: "Moneda de la cuenta", en: "Account currency" }, optional: true, cell: (row, ctx) => text(accountCurrency(row.accountId, ctx)) },
    { title: { es: "Nota", en: "Note" }, optional: true, cell: (row) => text(row.note) },
  ],
});

export const priceAlerts = defineSheet({
  id: "priceAlerts",
  name: { es: "Alertas de precio", en: "Price alerts" },
  tables: ["priceAlerts"],
  rows: ({ data }) => data.priceAlerts,
  columns: [
    { title: { es: "Activo", en: "Asset" }, cell: (row) => text(row.name) },
    { title: { es: "Símbolo", en: "Symbol" }, cell: (row) => text(row.symbol) },
    { title: { es: "Avisar si", en: "Notify me if" }, cell: (row, { i18n: { t } }) => text(row.direction === "above" ? t("Sube de", "It goes above") : t("Baja de", "It falls below")) },
    { title: { es: "Precio", en: "Price" }, cell: (row) => quantity(row.price) },
    { title: { es: "Moneda", en: "Currency" }, cell: (row) => text(row.currency) },
    { title: { es: "Avisada el", en: "Notified on" }, optional: true, cell: (row) => instant(row.triggeredAt) },
    { title: { es: "Creada", en: "Created" }, cell: (row) => instant(row.createdAt) },
  ],
});

interface WalletRow {
  wallet: Wallet;
  /** null en una cartera vacía o que aún no se ha leído. */
  balance: WalletBalance | null;
}

export const wallets = defineSheet<WalletRow>({
  id: "wallets",
  name: { es: "Carteras", en: "Wallets" },
  tables: ["wallets", "walletBalances"],
  rows: ({ data }) =>
    data.wallets.flatMap((wallet): WalletRow[] => {
      const balances = data.walletBalances.filter((b) => b.walletId === wallet.id);
      return balances.length > 0 ? balances.map((balance) => ({ wallet, balance })) : [{ wallet, balance: null }];
    }),
  columns: [
    { title: { es: "Cartera", en: "Wallet" }, cell: ({ wallet }) => text(wallet.label) },
    { title: { es: "Red", en: "Network" }, cell: ({ wallet }) => text(getChainMeta(wallet.chain)?.name ?? wallet.chain) },
    { title: { es: "Origen", en: "Source" }, cell: ({ wallet }, { i18n }) => text(getSource(wallet.source, i18n.lang).label) },
    { title: { es: "Moneda", en: "Coin" }, cell: ({ balance }) => text(balance?.symbol) },
    { title: { es: "Nombre", en: "Name" }, cell: ({ balance }) => text(balance?.name) },
    { title: { es: "Cantidad", en: "Amount" }, cell: ({ balance }) => quantity(balance?.amount) },
    { title: { es: "Leída el", en: "Read on" }, cell: ({ wallet }) => instant(wallet.lastSyncedAt) },
    { title: { es: "Dirección pública", en: "Public address" }, cell: ({ wallet }) => text(wallet.address) },
    { title: { es: "Contrato", en: "Contract" }, optional: true, cell: ({ balance }) => text(balance?.contract) },
  ],
});

export const cards = defineSheet({
  id: "cards",
  name: { es: "Colección", en: "Collection" },
  tables: ["cards"],
  rows: ({ data }) => data.cards,
  columns: [
    { title: { es: "Carta", en: "Card" }, cell: (card) => text(card.name) },
    { title: { es: "Colección", en: "Set" }, cell: (card) => text(card.setName) },
    { title: { es: "Número", en: "Number" }, cell: (card) => text(card.number) },
    { title: { es: "Rareza", en: "Rarity" }, optional: true, cell: (card) => text(card.rarity) },
    { title: { es: "Versión", en: "Finish" }, cell: (card, { i18n: { t } }) => text(card.finish === "holo" ? "Holo" : t("Normal", "Normal")) },
    { title: { es: "Cantidad", en: "Quantity" }, cell: (card) => integer(card.quantity) },
    { title: { es: "Pagado por unidad", en: "Paid per card" }, optional: true, cell: (card) => money(card.purchaseCents, "EUR") },
    { title: { es: "Moneda", en: "Currency" }, optional: true, cell: (card) => (card.purchaseCents === null ? null : text("EUR")) },
  ],
});
