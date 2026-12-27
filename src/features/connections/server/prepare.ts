import "server-only";
import { createHash } from "node:crypto";
import { roundUnits, splitFactor } from "@/features/investments/calc";
import { paysIncome } from "@/features/investments/products";
import type { Asset, DividendPayment, InvestmentOp } from "@/lib/db/schema";
import { isISODate, todayISO } from "@/lib/dates";
import { toCents } from "@/lib/money";
import { tr } from "@/server/i18n";
import { fxKey, getMarketData, refKey, seriesKey, type AssetRef, type FxRequest, type PricePoint, type SplitEvent } from "@/server/market";
import { lastOnOrBefore } from "@/server/market/util";
import { normalizeCurrency } from "@/server/market/yahoo";
import type { Entry, Income, Instrument, Trade } from "../model";
import type { Rows } from "../plan";

/**
 * Convierte lo leído en filas de Inversiones: moneda, unidades en acciones de hoy, cambio del día e importe en la moneda
 * base. Los precios y los cambios se piden en series enteras: un historial de años son pocas peticiones. Es red: fuera del
 * cerrojo.
 */

/** Siempre el mismo para la misma operación: repetir una lectura no la duplica. */
export const rowId = (source: string, ref: string): string => `${source}-${createHash("sha256").update(`${source}\n${ref}`).digest("base64url").slice(0, 20)}`;

export interface Prepared extends Rows {
  /** Lo que no se puede apuntar: un cobro de algo que no paga, o unidades sin importe y sin precio de ese día. */
  skipped: number;
  /** Faltan cambios de divisa: hay que repetirlo. */
  incomplete: boolean;
}

export interface PrepareInput {
  userId: string;
  source: string;
  entries: readonly Entry[];
  instruments: readonly Instrument[];
  /** Activo de cada valor. */
  assets: ReadonlyMap<string, Asset>;
  /** Moneda base de la persona. */
  base: string;
}

const refOf = (asset: Asset): AssetRef | null => (asset.provider === "manual" ? null : { provider: asset.provider, providerId: asset.providerId });
const priceOn = (points: PricePoint[] | undefined, date: string): number | null => lastOnOrBefore(points ?? [], date)?.price ?? null;

type Rate = (from: string, to: string, date: string) => number | null;

/** Cambios sueltos que se piden de una vez. Si faltan más, lo que ha fallado son las series: se repite más tarde. */
const MAX_LOOSE_RATES = 300;

/** Unidades de cada moneda por dólar, día a día: una petición por moneda. Lo que falte se pide suelto, por día. */
async function loadRates(needed: readonly { from: string; to: string; date: string }[]): Promise<Rate> {
  const foreign = needed.filter((n) => n.from !== n.to);
  const refFor = (currency: string): AssetRef => ({ provider: "yahoo", providerId: `USD${currency}=X` });
  const currencies = [...new Set(foreign.flatMap((n) => [n.from, n.to]))].filter((c) => c !== "USD");
  const { series } = await getMarketData({ series: currencies.map((c) => ({ ref: refFor(c), range: "DAILY" })) });
  const perDollar = (currency: string, date: string) => (currency === "USD" ? 1 : priceOn(series[seriesKey(refFor(currency), "DAILY")]?.points, date));
  const fromSeries: Rate = (from, to, date) => {
    const [a, b] = [perDollar(from, date), perDollar(to, date)];
    return a && b ? b / a : null;
  };
  const missing = new Map(foreign.filter((n) => fromSeries(n.from, n.to, n.date) === null).map((n): [string, FxRequest] => [fxKey(n.from, n.to, n.date), n]));
  const { fx } = await getMarketData({ fx: missing.size > MAX_LOOSE_RATES ? [] : [...missing.values()] });
  return (from, to, date) => (from === to ? 1 : (fromSeries(from, to, date) ?? fx[fxKey(from, to, date)] ?? null));
}

/** Importe y moneda ya sin peniques ni céntimos sueltos. */
function moneyOf(amount: number, raw: string): { amount: number; currency: string } {
  const { currency, divisor } = normalizeCurrency(raw);
  return { amount: amount / divisor, currency };
}

/** Lo que se aparta el precio del bróker del que sale del importe y el cambio del día, sin que sea un error. */
const MAX_PRICE_GAP = 0.05;

/**
 * Precio y cambio de una operación. Manda el importe, que es lo que se movió: con el precio del bróker, el cambio es el que
 * aplicó de verdad; si no cuadran o no hay precio, salen los dos del cambio del día.
 */
function pricing({ units, gross, dayRate, price }: { units: number; gross: number; dayRate: number; price: number | null }): { unitPrice: number; fxRate: number } {
  const implied = (gross * dayRate) / units;
  if (price === null || !(gross > 0) || Math.abs(price / implied - 1) > MAX_PRICE_GAP) return { unitPrice: Math.max(implied, 0), fxRate: dayRate };
  return { unitPrice: price, fxRate: dayRate === 1 ? 1 : (units * price) / gross };
}

interface Valued {
  trade: Trade;
  asset: Asset;
  /** null: falta el precio de ese día. */
  amount: number | null;
  fee: number;
  currency: string;
}

/** Splits de cada activo (caché diaria). Los que no cotizan en bolsa no tienen. */
export async function splitsFor(assets: readonly Asset[]): Promise<Map<string, SplitEvent[]>> {
  const listed = assets.filter((a) => a.provider === "yahoo");
  const { splits } = await getMarketData({ splits: listed.map((a) => refOf(a)!) });
  return new Map(listed.map((a) => [a.id, splits[refKey(refOf(a)!)] ?? []]));
}

export async function prepareRows({ userId, source, entries, instruments, assets, base }: PrepareInput): Promise<Prepared> {
  const now = Date.now();
  const today = todayISO();
  const currencyOf = new Map(instruments.map((i) => [i.key, i.currency]));
  /** Lo que da el bróker por unidad, en la moneda en la que cotiza el valor allí. */
  const quoted = (t: Trade) => (t.price === null ? null : moneyOf(t.price, currencyOf.get(t.key) ?? t.currency));
  const usable = entries.filter((e) => assets.has(e.key) && isISODate(e.date) && e.date <= today);
  let skipped = entries.length - usable.length;
  const trades = usable.filter((e): e is Trade => e.type === "trade");
  const incomes = usable.filter((e): e is Income => e.type === "income");

  const traded = [...new Map(trades.map((t) => [t.key, assets.get(t.key)!])).values()];
  const unpriced = new Set(trades.filter((t) => t.amount === null).map((t) => assets.get(t.key)!));
  const [splits, { series }] = await Promise.all([
    splitsFor(traded),
    getMarketData({ series: [...unpriced].flatMap((a) => (refOf(a) ? [{ ref: refOf(a)!, range: "DAILY" as const, oneOff: true }] : [])) }),
  ]);

  /** Lo que valían ese día unas unidades que llegaron o salieron sin dinero, en la moneda en la que cotizan. */
  const marketValue = (t: Trade): { amount: number; currency: string } | null => {
    const ref = refOf(assets.get(t.key)!);
    const daily = ref && series[seriesKey(ref, "DAILY")];
    const price = daily ? priceOn(daily.points, t.date) : null;
    return daily && price ? { amount: price * t.units, currency: daily.currency } : null;
  };
  /** Las dos mitades de un cambio valen lo mismo: si de una no hay precio, sirve el de la otra. */
  const siblings = new Map(trades.map((t) => [t.ref, t]));
  const otherHalf = (t: Trade) => siblings.get(t.side === "buy" ? t.ref.replace(/:buy$/, ":sell") : t.ref.replace(/:sell$/, ":buy"));
  const valueOf = (t: Trade) => {
    const own = marketValue(t);
    const other = own ? undefined : otherHalf(t);
    return own ?? (other && other !== t ? marketValue(other) : null);
  };

  const valued = trades.map((trade): Valued => {
    const asset = assets.get(trade.key)!;
    if (trade.amount !== null) {
      const { amount, currency } = moneyOf(trade.amount, trade.currency);
      return { trade, asset, amount, fee: moneyOf(trade.fee, trade.currency).amount, currency };
    }
    const value = valueOf(trade);
    return { trade, asset, amount: value?.amount ?? null, fee: 0, currency: value?.currency ?? asset.quoteCurrency };
  });
  const paid = incomes.map((income) => ({ income, asset: assets.get(income.key)!, currency: normalizeCurrency(income.currency).currency }));

  const rate = await loadRates([
    ...valued.flatMap(({ trade, asset, currency }) =>
      [
        { from: currency, to: base },
        { from: currency, to: asset.quoteCurrency },
        { from: quoted(trade)?.currency ?? currency, to: asset.quoteCurrency },
      ].map((pair) => ({ ...pair, date: trade.date })),
    ),
    ...paid.map(({ income, currency }) => ({ from: currency, to: base, date: income.date })),
  ]);

  const inQuote = (price: ReturnType<typeof quoted>, quote: string, date: string): number | null => {
    const toQuote = price && rate(price.currency, quote, date);
    return price && toQuote ? price.amount * toQuote : null;
  };

  let incomplete = false;
  const ops: InvestmentOp[] = [];
  const ordered = [...valued].sort((a, b) => (a.trade.date !== b.trade.date ? (a.trade.date < b.trade.date ? -1 : 1) : (a.trade.at ?? 0) - (b.trade.at ?? 0) || Number(a.trade.side === "sell") - Number(b.trade.side === "sell")));
  ordered.forEach(({ trade, asset, amount, fee, currency }, i) => {
    if (amount === null || !(trade.units > 0)) {
      skipped += 1;
      return;
    }
    const { date, side, units } = trade;
    const dayRate = rate(currency, asset.quoteCurrency, date);
    const toBase = rate(currency, base, date);
    if (dayRate === null || toBase === null) {
      incomplete = true;
      return;
    }
    const gross = side === "buy" ? amount - fee : amount + fee;
    const { unitPrice, fxRate } = pricing({ units, gross, dayRate, price: inQuote(quoted(trade), asset.quoteCurrency, date) });
    const factor = splitFactor(splits.get(asset.id) ?? [], { date, recordedOn: date });
    ops.push({
      id: rowId(source, trade.ref),
      userId,
      assetId: asset.id,
      side,
      date,
      amountCents: toCents(amount, currency),
      currency,
      units: roundUnits(units * factor),
      unitPrice: unitPrice / factor,
      fxRate,
      feeCents: toCents(fee, currency),
      baseCurrency: base,
      baseAmountCents: toCents(amount * toBase, base),
      note: trade.transfer ? tr("Traspaso entre fondos", "Transfer between funds") : null,
      // En orden: las del mismo día se aplican como pasaron.
      createdAt: now - ordered.length + i,
    });
  });

  const payments: DividendPayment[] = [];
  for (const { income, asset, currency } of paid) {
    const baseRate = rate(currency, base, income.date);
    const cents = (amount: number) => toCents(moneyOf(amount, income.currency).amount, currency);
    const grossCents = cents(income.gross);
    if (!paysIncome(asset.kind) || grossCents <= 0) {
      skipped += 1;
      continue;
    }
    if (baseRate === null) {
      incomplete = true;
      continue;
    }
    payments.push({
      id: rowId(source, income.ref),
      userId,
      assetId: asset.id,
      type: income.kind,
      date: income.date,
      grossCents,
      originTaxCents: cents(income.originTax),
      spainTaxCents: cents(income.spainTax),
      currency,
      baseCurrency: base,
      baseRate,
      accountId: null,
      transactionId: null,
      receivedCents: null,
      note: null,
      createdAt: now,
      updatedAt: now,
    });
  }
  return { ops, payments, skipped, incomplete };
}
