import { allocation, averagePrice, buildValueSeries, portfolioTotals, replayPosition, sampleDates, valuePosition, type CalcOp, type SeriesAssetInput } from "@/features/investments/calc";
import { kindLabel, type ChartRange, type OperationView, type Portfolio, type PositionView, type SeriesResponse } from "@/features/investments/types";
import type { WalletView, WalletsOverview } from "@/features/wallets/types";
import { addDays, type ISODate } from "@/lib/dates";
import type { Asset, InvestmentOp } from "@/lib/db/schema";
import type { Lang } from "@/lib/i18n";
import { toCents } from "@/lib/money";
import { getChainMeta } from "@/server/chains/catalog";
import { SAMPLE_CURRENCY, samplePriceOn, type SampleBook, type SamplePrice } from "./sample-book";

/** Las inversiones y las wallets de ejemplo, valoradas con sus precios inventados: ninguno sale del mercado. */

const RANGE_DAYS: Record<Exclude<ChartRange, "MAX">, number> = { "1M": 30, "3M": 91, "6M": 182, "1Y": 365 };
const SPARKLINE_DAYS = 30;

type Holdings = Pick<SampleBook, "assets" | "ops" | "prices">;

const lastPrice = (prices: readonly SamplePrice[]): number => prices[prices.length - 1].price;

const calcOp = (op: InvestmentOp): CalcOp => ({ ...op, baseAmountCents: op.baseAmountCents ?? op.amountCents });

const opsOf = ({ ops }: Holdings, assetId: string): InvestmentOp[] => ops.filter((op) => op.assetId === assetId).sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt);

const days = (from: ISODate, count: number): ISODate[] => Array.from({ length: count }, (_, i) => addDays(from, i));

function positionOf(book: Holdings, asset: Asset, today: ISODate): PositionView {
  const ops = opsOf(book, asset.id);
  const state = replayPosition(ops.map(calcOp), false);
  // Sin cotización, lo que se puso a mano, como en la aplicación.
  const prices = asset.manualPrice === null ? book.prices[asset.id] : null;
  const price = prices ? lastPrice(prices) : asset.manualPrice;
  const change24h = prices ? lastPrice(prices) / samplePriceOn(prices, addDays(today, -1)) - 1 : null;
  const value = valuePosition(state, { price, fxToBase: 1, change24h }, SAMPLE_CURRENCY);
  return {
    assetId: asset.id,
    name: asset.name,
    symbol: asset.symbol,
    kind: asset.kind,
    provider: asset.provider,
    providerId: asset.providerId,
    logoUrl: null,
    quoteCurrency: asset.quoteCurrency,
    details: asset.details ?? null,
    units: state.units,
    avgPrice: averagePrice(state),
    price,
    change24h,
    investedCents: state.costBaseCents,
    openedCents: state.contributedCents,
    valueCents: value.valueCents,
    pnlCents: value.pnlCents,
    pnlRatio: value.pnlRatio,
    realizedCents: state.realizedCents,
    dayChangeCents: value.dayChangeCents,
    weight: 0,
    stale: false,
    priceAsOf: null,
    opsCount: ops.length,
    firstDate: state.firstDate,
    sparkline: prices ? days(addDays(today, 1 - SPARKLINE_DAYS), SPARKLINE_DAYS).map((date) => samplePriceOn(prices, date)) : [],
  };
}

export function samplePortfolio(book: Holdings, today: ISODate, lang: Lang): Portfolio {
  const built = book.assets.map((asset) => positionOf(book, asset, today));
  const totals = portfolioTotals(built.map((p) => ({ valueCents: p.valueCents, costBaseCents: p.investedCents, realizedCents: p.realizedCents, dayChangeCents: p.dayChangeCents })));
  const positions = built.map((p) => ({ ...p, weight: totals.valueCents > 0 ? p.valueCents / totals.valueCents : 0 })).sort((a, b) => b.valueCents - a.valueCents);
  return {
    baseCurrency: SAMPLE_CURRENCY,
    positions,
    totals,
    byAsset: allocation(positions, (p) => p.assetId, (p) => p.name, (p) => p.valueCents),
    byKind: allocation(positions, (p) => p.kind, (p) => kindLabel(p.kind, lang), (p) => p.valueCents),
    asOf: Date.parse(`${today}T10:00:00Z`),
    stale: false,
  };
}

/** Operaciones de un activo, de la más reciente a la más antigua. */
export const sampleOperations = (book: Holdings, assetId: string): OperationView[] =>
  opsOf(book, assetId)
    .reverse()
    .map(({ id, side, date, amountCents, currency, units, unitPrice, fxRate, feeCents, note, closing, premiumCents }) => ({
      id, side, date, amountCents, currency, units, unitPrice, fxRate, feeCents, note, closing: closing ?? null, premiumCents: premiumCents ?? null,
    }));

/** La serie de las gráficas: de toda la cartera o de un activo. */
export function sampleSeries(book: Holdings, today: ISODate, range: ChartRange, assetId?: string): SeriesResponse {
  const assets = book.assets.filter((a) => !assetId || a.id === assetId);
  const ops = book.ops.filter((op) => assets.some((a) => a.id === op.assetId));
  if (ops.length === 0) return { baseCurrency: SAMPLE_CURRENCY, points: [], stale: false };
  const first = ops.reduce((min, op) => (op.date < min ? op.date : min), ops[0].date);
  const start = range === "MAX" ? first : addDays(today, -RANGE_DAYS[range]);
  // En la ficha de un activo se ve el rango entero; en la cartera, desde la primera aportación.
  const dates = sampleDates(assetId || start > first ? start : first, today);
  const pricesOf = (asset: Asset) => {
    const own = book.prices[asset.id];
    return own ? dates.map((date) => ({ date, price: samplePriceOn(own, date) })) : [{ date: first, price: asset.manualPrice ?? 0 }];
  };
  const inputs = assets.map((asset): SeriesAssetInput => ({ ops: opsOf(book, asset.id).map(calcOp), prices: pricesOf(asset), fx: null, fxNow: 1, baseCurrency: SAMPLE_CURRENCY }));
  return {
    baseCurrency: SAMPLE_CURRENCY,
    points: buildValueSeries(inputs, dates),
    ...(assetId ? { prices: inputs[0].prices, priceCurrency: SAMPLE_CURRENCY } : {}),
    stale: false,
  };
}

/** `now`: cuándo se leyeron los saldos. */
export function sampleWallets({ wallets, prices, assets }: Pick<SampleBook, "wallets" | "prices" | "assets">, now: number): WalletsOverview {
  const views = wallets.map(({ id, chain, label, source, address, assetId, symbol, amount }): WalletView => {
    const unitPrice = lastPrice(prices[assetId]);
    const valueCents = toCents(amount * unitPrice, SAMPLE_CURRENCY);
    return {
      id,
      chain,
      chainName: getChainMeta(chain)?.name ?? chain,
      nativeSymbol: symbol,
      address,
      kind: "address",
      label,
      source,
      lastSyncedAt: now,
      lastError: null,
      createdAt: 0,
      valueCents,
      balances: [{ id: `${id}-${symbol}`, symbol, name: assets.find((a) => a.id === assetId)?.name ?? symbol, amount, contract: null, logoUrl: null, native: true, unitPrice, valueCents }],
      unpricedBalances: [],
      catalogOnly: false,
    };
  });
  return { currency: SAMPLE_CURRENCY, totalCents: views.reduce((sum, w) => sum + (w.valueCents ?? 0), 0), asOf: now, pricesAvailable: true, wallets: views };
}
