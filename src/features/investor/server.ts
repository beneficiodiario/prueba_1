import "server-only";
import { z } from "zod";
import { invertSeries } from "@/features/investments/calc";
import { openingSide } from "@/features/investments/products";
import { fxSeriesRef, getPortfolioSafe, getValueSeries, loadLedger, marketRangeFor, type Ledger } from "@/features/investments/service";
import { newId, tables, withUserLock } from "@/lib/db";
import type { Asset, AssetKind, DividendPayment, InvestorSettings, PriceAlert } from "@/lib/db/schema";
import { addDays, todayISO, type ISODate } from "@/lib/dates";
import { fromCents, toCents } from "@/lib/money";
import { ApiError, parseOrThrow } from "@/server/api";
import { tr } from "@/server/i18n";
import { getHistoricalPrice, getMarketData, getQuotes, type AssetRef, type MarketData, type PricePoint, type SeriesRange } from "@/server/market";
import { fxKey, refKey, seriesKey } from "@/server/market/types";
import { lastOnOrBefore } from "@/server/market/util";
import { MAX_ALERTS, inTodayShares, isReached, reachedAlerts } from "./alerts";
import { simulateBenchmark, type Benchmark, type Flow } from "./benchmark";
import { expectedDividends, receivedDividends, sumBase, unitsAt, type DividendEntry } from "./dividends";
import { checkRebuy, runFifo, type FifoSale, type RebuyCheck } from "./fifo";
import { model721Period, model721Status, type Model721Period, type Model721Status } from "./model721";
import { REBALANCE_KINDS, rebalance, targetsTotal, type Rebalance } from "./rebalance";
import { readInvestorSettings, updateInvestorSettings } from "./settings";

/** Datos de las herramientas de Investor. Cada función lee solo lo de su `userId`; quién puede llamarlas se comprueba en `access.ts`. */

const marketRefOf = (asset: Pick<Asset, "provider" | "providerId">): AssetRef | null =>
  asset.provider === "manual" ? null : { provider: asset.provider, providerId: asset.providerId };

/** Peticiones de la serie de cambio `from`→`to`, directa e inversa: Yahoo no publica todas en los dos sentidos. */
const fxSeriesRequests = (from: string, to: string, range: SeriesRange) =>
  from === to ? [] : [{ ref: fxSeriesRef(from, to), range }, { ref: fxSeriesRef(to, from), range }];

/** Cambio `from`→`to` a lo largo del tiempo. null si no hay datos; `undefined` si es la misma moneda. */
function fxPoints(market: Pick<MarketData, "series">, from: string, to: string, range: SeriesRange): PricePoint[] | null | undefined {
  if (from === to) return undefined;
  const direct = market.series[seriesKey(fxSeriesRef(from, to), range)]?.points ?? [];
  if (direct.length > 0) return direct;
  const inverse = market.series[seriesKey(fxSeriesRef(to, from), range)]?.points ?? [];
  return inverse.length > 0 ? invertSeries(inverse) : null;
}

/** Margen para que haya un precio anterior al primer día, aunque caiga en festivo. */
const SERIES_MARGIN_DAYS = 10;
const rangeSince = (start: ISODate): SeriesRange => marketRangeFor(addDays(start, -SERIES_MARGIN_DAYS), todayISO());

const PAYS_DIVIDENDS: readonly AssetKind[] = ["stock", "etf", "fund"];
const paysDividends = (a: Asset) => a.provider === "yahoo" && PAYS_DIVIDENDS.includes(a.kind);

/** Lo que hay que pedir al mercado para `readDividends`. */
function dividendRequests(assets: Asset[], base: string, range: SeriesRange) {
  const payers = assets.filter(paysDividends);
  return {
    dividends: payers.flatMap((a) => marketRefOf(a) ?? []),
    series: [...new Set(payers.map((a) => a.quoteCurrency))].flatMap((c) => fxSeriesRequests(c, base, range)),
  };
}

/**
 * Dividendos de cada valor, al cambio de cada día. `unknown`: los valores de los que no hay respuesta.
 * `payments`: lo que ya se ha apuntado como cobrado, que se descuenta de lo previsto.
 */
function readDividends(ledger: Ledger, range: SeriesRange, today: ISODate, payments: readonly DividendPayment[] = []) {
  const base = ledger.baseCurrency;
  const known: { asset: Asset; received: DividendEntry[]; expected: DividendEntry[] }[] = [];
  const unknown: Asset[] = [];
  for (const asset of ledger.assets.filter(paysDividends)) {
    const ref = marketRefOf(asset);
    const history = ref ? (ledger.market.dividends?.[refKey(ref)] ?? null) : null;
    if (!history) {
      unknown.push(asset);
      continue;
    }
    const fx = fxPoints(ledger.market, history.currency, base, range);
    const ops = ledger.ops.get(asset.id) ?? [];
    const complete = (e: { date: ISODate; units: number; perUnit: number }): DividendEntry => {
      const rate = fx === undefined ? 1 : fx === null ? null : (lastOnOrBefore(fx, e.date)?.price ?? null);
      return { ...e, assetId: asset.id, currency: history.currency, baseCents: rate === null ? null : toCents(e.units * e.perUnit * rate, base) };
    };
    known.push({
      asset,
      received: receivedDividends(ops, history.events, today).map(complete),
      expected: expectedDividends(ops, history.events, today, payments.filter((p) => p.assetId === asset.id && p.type === "dividend").map((p) => p.date)).map(complete),
    });
  }
  return { known, unknown };
}

// ───────────────────────── Cartera frente a un índice ─────────────────────────

export const COMPARE_RANGES = ["1Y", "MAX"] as const;
export type CompareRange = (typeof COMPARE_RANGES)[number];

export interface BenchmarkView {
  baseCurrency: string;
  points: { date: ISODate; portfolioCents: number; benchmarkCents: number }[];
  /** Dinero puesto menos dinero sacado en el periodo, contando lo que valía al empezar. */
  netContributedCents: number;
  /** Dividendos e intereses brutos cobrados en el periodo: salen de la cartera y, para comparar lo mismo, también del índice. */
  dividendsCents: number;
  /** De algún valor no sabemos si ha pagado dividendos. */
  dividendsMissing: boolean;
  exhaustedOn: ISODate | null;
  stale: boolean;
}

/** null: aún no hay operaciones. "sin-datos": el índice no tiene precios desde tan atrás o no responde. */
export async function getBenchmarkView(userId: string, baseCurrency: string, benchmark: Benchmark, range: CompareRange): Promise<BenchmarkView | "sin-datos" | null> {
  const base = baseCurrency.toUpperCase();
  const series = await getValueSeries(userId, base, range);
  const start = series.points[0]?.date;
  if (!start) return null;

  const marketRange = rangeSince(start);
  // Con más de cinco años, la serie normal es semanal: aquí hace falta el precio del día de cada aportación.
  const exact = marketRange === "MAX" ? "DAILY" : marketRange;
  const [ledger, payments] = await Promise.all([
    loadLedger(userId, base, (assets) => {
      const wanted = benchmark.priceOnly ? { dividends: [], series: [] } : dividendRequests(assets, base, marketRange);
      return { ...wanted, series: [{ ref: benchmark.ref, range: exact }, ...fxSeriesRequests(benchmark.currency, base, exact), ...wanted.series] };
    }),
    benchmark.priceOnly ? [] : tables.dividends.all(userId),
  ]);
  const index = ledger.market.series[seriesKey(benchmark.ref, exact)];
  const fx = fxPoints(ledger.market, benchmark.currency, base, exact);
  if (!index || index.currency !== benchmark.currency || fx === null) return "sin-datos";
  const prices = fx === undefined ? index.points : index.points.flatMap((p) => {
    const rate = lastOnOrBefore(fx, p.date)?.price;
    return rate ? [{ date: p.date, price: p.price * rate }] : [];
  });

  const flows: Flow[] = [...ledger.ops.values()].flat().map((op) => ({ date: op.date, cents: op.side === "buy" ? op.baseAmountCents : -op.baseAmountCents }));
  // Si el periodo empieza con la primera compra, todo son aportaciones; si no, se parte de lo que valía ese día.
  const fromScratch = flows.every((f) => f.date >= start);
  const initialCents = fromScratch ? 0 : series.points[0].valueCents;
  const inPeriod = fromScratch ? flows : flows.filter((f) => f.date > start);
  // El precio del índice lleva dentro sus dividendos y el de las acciones no: los cobrados cuentan como dinero
  // que sale, igual en los dos lados. Si se reinvirtieron, vuelven a entrar con esa compra.
  const { known, unknown } = benchmark.priceOnly ? { known: [], unknown: [] } : readDividends(ledger, marketRange, todayISO());
  // De un depósito o un préstamo solo se sabe lo que se ha apuntado. Los demás ya salen de la fuente de precios.
  const fromMarket = new Set(known.map((d) => d.asset.id));
  const recorded = payments.filter((p) => !fromMarket.has(p.assetId)).map((p) => ({ date: p.date, baseCents: paymentIn(p, base) }));
  const dividends: Flow[] = [...known.flatMap((d) => d.received), ...recorded].flatMap((d) => (d.date > start && d.baseCents !== null ? [{ date: d.date, cents: -d.baseCents }] : []));
  const result = simulateBenchmark(series.points.map((p) => p.date), initialCents, [...inPeriod, ...dividends], prices, base);
  if (!result) return "sin-datos";
  return {
    baseCurrency: base,
    points: series.points.map((p, i) => ({ date: p.date, portfolioCents: p.valueCents, benchmarkCents: result.values[i] })),
    netContributedCents: initialCents + inPeriod.reduce((n, f) => n + f.cents, 0),
    dividendsCents: dividends.reduce((n, f) => n - f.cents, 0),
    dividendsMissing: unknown.length > 0,
    exhaustedOn: result.exhaustedOn,
    stale: series.stale || index.stale,
  };
}

/** Bruto de un cobro en la moneda pedida, o null si se apuntó con otra moneda base. */
function paymentIn(p: DividendPayment, base: string): number | null {
  if (p.currency === base) return p.grossCents;
  return p.baseCurrency === base ? toCents(fromCents(p.grossCents, p.currency) * p.baseRate, base) : null;
}

// ───────────────────────── Dividendos ─────────────────────────

export interface DividendAsset {
  name: string;
  symbol: string;
  kind: AssetKind;
  logoUrl: string | null;
}

export interface DividendsView {
  baseCurrency: string;
  assets: Record<string, DividendAsset>;
  /** Del más reciente al más antiguo. */
  received: DividendEntry[];
  /** Estimación de los próximos 12 meses, por fecha. */
  expected: DividendEntry[];
  thisYearCents: number;
  lastYearCents: number;
  next12Cents: number;
  /** Nombres de los valores de los que no hemos podido saber si pagan. */
  unknown: string[];
  /** Algún cobro no se ha podido pasar a la moneda base y no suma. */
  unconverted: boolean;
}

export async function getDividendsView(userId: string, baseCurrency: string): Promise<DividendsView> {
  const base = baseCurrency.toUpperCase();
  const today = todayISO();
  let range: SeriesRange = "1Y";
  const [ledger, payments] = await Promise.all([
    loadLedger(userId, base, (assets, first) => {
      range = rangeSince(first ?? today);
      return dividendRequests(assets, base, range);
    }),
    tables.dividends.all(userId),
  ]);

  const { known, unknown } = readDividends(ledger, range, today, payments);
  const assets: DividendsView["assets"] = {};
  for (const { asset, ...entries } of known) {
    if (entries.received.length + entries.expected.length > 0) assets[asset.id] = { name: asset.name, symbol: asset.symbol, kind: asset.kind, logoUrl: asset.logoUrl };
  }
  const received = known.flatMap((d) => d.received).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  const expected = known.flatMap((d) => d.expected).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

  const year = today.slice(0, 4);
  const inYear = (y: string) => sumBase(received.filter((e) => e.date.startsWith(y)));
  return {
    baseCurrency: base,
    assets,
    received,
    expected,
    thisYearCents: inYear(year),
    lastYearCents: inYear(String(Number(year) - 1)),
    next12Cents: sumBase(expected),
    unknown: unknown.map((a) => a.name),
    unconverted: [...received, ...expected].some((e) => e.baseCents === null),
  };
}

// ───────────────────────── Reparto ─────────────────────────

export interface RebalanceView {
  baseCurrency: string;
  settings: Pick<InvestorSettings, "targets" | "bandPoints">;
  /** Valor actual de cada tipo. */
  values: Partial<Record<AssetKind, number>>;
  /** null mientras no se haya definido un objetivo. */
  result: Rebalance | null;
  stale: boolean;
  /** Tiene opciones, que no cuentan aquí. */
  hasOptions: boolean;
}

export async function getRebalanceView(userId: string, baseCurrency: string, settings?: InvestorSettings): Promise<RebalanceView> {
  const [portfolio, { targets, bandPoints }] = await Promise.all([getPortfolioSafe(userId, baseCurrency, { sparklines: false }), settings ?? readInvestorSettings(userId)]);
  const values: RebalanceView["values"] = {};
  const counted = portfolio.positions.filter((p) => p.kind !== "option");
  for (const p of counted) if (p.valueCents > 0) values[p.kind] = (values[p.kind] ?? 0) + p.valueCents;
  return {
    baseCurrency: portfolio.baseCurrency,
    settings: { targets, bandPoints },
    values,
    result: targets ? rebalance(values, targets, bandPoints) : null,
    // Lo ya vendido no pesa en el reparto: que falte su precio da igual.
    stale: counted.some((p) => p.units > 0 && p.stale),
    hasOptions: portfolio.positions.some((p) => p.kind === "option" && p.units !== 0),
  };
}

const targetsSchema = z.object({
  targets: z
    .partialRecord(z.enum(REBALANCE_KINDS), z.number().int().min(0).max(100))
    .refine((t) => targetsTotal(t) === 100, { error: () => tr("El reparto tiene que sumar 100 %.", "Your allocation has to add up to 100%.") }),
  bandPoints: z.number().int().min(1).max(25),
});

export async function saveTargets(userId: string, input: unknown): Promise<void> {
  const { targets, bandPoints } = parseOrThrow(targetsSchema, input);
  const wanted = Object.fromEntries(Object.entries(targets).filter(([, v]) => (v ?? 0) > 0));
  // Con otro objetivo, la desviación de la que ya se avisó es otra.
  await updateInvestorSettings(userId, { targets: wanted, bandPoints, driftNotified: false });
}

export const clearTargets = (userId: string) => updateInvestorSettings(userId, { targets: null, driftNotified: false });

// ───────────────────────── Alertas de precio ─────────────────────────

export interface AlertAsset {
  assetId: string;
  name: string;
  symbol: string;
  kind: AssetKind;
  logoUrl: string | null;
  price: number | null;
  currency: string;
}

export interface AlertsView {
  alerts: (PriceAlert & { currentPrice: number | null })[];
  /** Inversiones propias a las que se puede poner una alerta. */
  assets: AlertAsset[];
}

type AlertMarket = Pick<MarketData, "quotes" | "splits">;

/** Precios y splits de las alertas. */
const alertMarket = (refs: AssetRef[]): Promise<AlertMarket> => getMarketData({ quotes: refs, splits: refs.filter((r) => r.provider === "yahoo") });

const splitsOf = (market: AlertMarket, ref: AssetRef) => market.splits[refKey(ref)] ?? [];

/** Precio con el que salta una alerta, o null si no toca. */
function reachedPrice(alert: PriceAlert, market: AlertMarket): number | null {
  const splits = splitsOf(market, alert);
  // Recién hecho un split, el precio puede venir todavía sin ajustar: mejor mirarla al día siguiente.
  const yesterday = addDays(todayISO(), -1);
  if (splits.some((s) => s.date >= yesterday)) return null;
  return reachedAlerts([inTodayShares(alert, splits)], market.quotes)[0]?.price ?? null;
}

/** Apaga las alertas que ya han saltado y las devuelve. Cada una sale una sola vez, aunque se revise dos veces a la vez. */
async function triggerReached(userId: string, alerts: PriceAlert[], market: AlertMarket): Promise<PriceAlert[]> {
  if (alerts.every((a) => reachedPrice(a, market) === null)) return [];
  return withUserLock(userId, "herramientas", async () => {
    const now = Date.now();
    const reached = (await tables.priceAlerts.all(userId)).flatMap((alert) => {
      const triggeredPrice = reachedPrice(alert, market);
      return triggeredPrice === null ? [] : [{ ...alert, triggeredAt: now, triggeredPrice, updatedAt: now }];
    });
    await tables.priceAlerts.putMany(userId, reached);
    return reached;
  });
}

/** Revisa las alertas encendidas y devuelve las que acaban de saltar. */
export async function checkAlerts(userId: string): Promise<PriceAlert[]> {
  const pending = (await tables.priceAlerts.all(userId)).filter((a) => a.triggeredAt === null);
  if (pending.length === 0) return [];
  return triggerReached(userId, pending, await alertMarket(pending));
}

export async function getAlertsView(userId: string): Promise<AlertsView> {
  const [stored, all] = await Promise.all([tables.priceAlerts.all(userId), tables.assets.all(userId)]);
  const listed = all.flatMap((asset) => {
    const ref = marketRefOf(asset);
    return ref ? [{ asset, ref }] : [];
  });
  const market = await alertMarket([...stored, ...listed.map((l) => l.ref)]);
  const { quotes } = market;
  const fired = new Map((await triggerReached(userId, stored, market)).map((a) => [a.id, a]));
  const alerts = stored
    .map((a) => ({ ...inTodayShares(fired.get(a.id) ?? a, splitsOf(market, a)), currentPrice: quotes[refKey(a)]?.price ?? null }))
    .sort((a, b) => (b.triggeredAt ?? 0) - (a.triggeredAt ?? 0) || b.createdAt - a.createdAt);
  const assets = listed
    .map(({ asset, ref }): AlertAsset => {
      const quote = quotes[refKey(ref)] ?? null;
      const { id, name, symbol, kind, logoUrl, quoteCurrency } = asset;
      return { assetId: id, name, symbol, kind, logoUrl, price: quote?.price ?? null, currency: quote?.currency ?? quoteCurrency };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
  return { alerts, assets };
}

const alertSchema = z.object({
  assetId: z.string().min(1).max(64),
  direction: z.enum(["above", "below"]),
  price: z.number({ error: () => tr("Escribe un precio.", "Enter a price.") }).positive({ error: () => tr("Tiene que ser mayor que cero.", "It has to be greater than zero.") }).max(1e12),
});

const alertGone = () => new ApiError(404, tr("Esa alerta ya no existe.", "That alert no longer exists."));

function assertNotReached(alert: Pick<PriceAlert, "direction" | "price">, price: number | null): void {
  if (price === null || !isReached(alert, price)) return;
  const text = alert.direction === "above" ? tr("Ya está por encima de ese precio.", "It’s already above that price.") : tr("Ya está por debajo de ese precio.", "It’s already below that price.");
  throw new ApiError(400, text, { price: text });
}

export async function createAlert(userId: string, input: unknown): Promise<PriceAlert> {
  const data = parseOrThrow(alertSchema, input);
  const asset = await tables.assets.get(userId, data.assetId);
  if (!asset || asset.provider === "manual") throw new ApiError(404, tr("No encontramos esa inversión.", "We couldn’t find that investment."));
  const ref: AssetRef = { provider: asset.provider, providerId: asset.providerId };
  const quote = (await getQuotes([ref]))[refKey(ref)] ?? null;
  assertNotReached(data, quote?.price ?? null);
  const now = Date.now();
  const alert: PriceAlert = {
    id: newId(),
    userId,
    provider: asset.provider,
    providerId: asset.providerId,
    kind: asset.kind,
    symbol: asset.symbol,
    name: asset.name,
    logoUrl: asset.logoUrl,
    direction: data.direction,
    price: data.price,
    currency: quote?.currency ?? asset.quoteCurrency,
    triggeredAt: null,
    triggeredPrice: null,
    createdAt: now,
    updatedAt: now,
  };
  await withUserLock(userId, "herramientas", async () => {
    if ((await tables.priceAlerts.count(userId)) >= MAX_ALERTS) {
      throw new ApiError(400, tr(`Puedes tener hasta ${MAX_ALERTS} alertas. Borra alguna que ya no uses.`, `You can have up to ${MAX_ALERTS} alerts. Delete one you no longer use.`));
    }
    await tables.priceAlerts.put(userId, alert);
  });
  return alert;
}

export async function deleteAlert(userId: string, id: string): Promise<void> {
  if (!(await tables.priceAlerts.delete(userId, id))) throw alertGone();
}

/** Vuelve a encender una alerta que ya saltó. */
export async function rearmAlert(userId: string, id: string): Promise<void> {
  const alert = await tables.priceAlerts.get(userId, id);
  if (!alert) throw alertGone();
  const market = await alertMarket([alert]);
  assertNotReached(inTodayShares(alert, splitsOf(market, alert)), market.quotes[refKey(alert)]?.price ?? null);
  if (!(await tables.priceAlerts.update(userId, id, { triggeredAt: null, triggeredPrice: null, updatedAt: Date.now() }))) throw alertGone();
}

// ───────────────────────── Renta ─────────────────────────

/** Hacienda pide los importes en euros, sea cual sea la moneda de la app. */
const TAX_CURRENCY = "EUR";

/**
 * Tipos que entran en el informe. Los demás tienen reglas propias que aquí no se aplican (un plan de pensiones
 * se rescata como rendimiento del trabajo, un bono o un préstamo dan rendimientos del capital, una opción
 * ejercida se suma a las acciones…): se dejan fuera y se dice.
 */
const TAX_KINDS: readonly AssetKind[] = ["crypto", "stock", "etf", "fund", "commodity", "custom"];

export type TaxGroupId = "crypto" | "listed" | "other";
const taxGroupOf = (kind: AssetKind): TaxGroupId => (kind === "crypto" ? "crypto" : kind === "stock" || kind === "etf" || kind === "fund" ? "listed" : "other");

export interface TaxSale extends FifoSale, RebuyCheck {
  assetId: string;
  name: string;
  symbol: string;
  kind: AssetKind;
  /** Falta el cambio de divisa del día de alguna compra o de la venta: la cifra no vale para declarar. */
  approximate: boolean;
}

export interface TaxTotals {
  proceedsCents: number;
  costCents: number;
  gainsCents: number;
  lossesCents: number;
  netCents: number;
}

export interface TaxReport {
  year: number;
  /** Ejercicios con ventas, del más reciente al más antiguo. */
  years: number[];
  groups: { id: TaxGroupId; totals: TaxTotals; sales: TaxSale[] }[];
  totals: TaxTotals;
  /** Ventas que hay que mirar a mano: recompras, unidades sin compra o cambios que faltan. */
  toReview: number;
  /** Tipos con cierres ese año que no están en el informe. */
  excluded: AssetKind[];
  /** El año aún no ha acabado. */
  provisional: boolean;
}

function totalsOf(sales: readonly TaxSale[]): TaxTotals {
  const totals: TaxTotals = { proceedsCents: 0, costCents: 0, gainsCents: 0, lossesCents: 0, netCents: 0 };
  for (const s of sales) {
    totals.proceedsCents += s.proceedsCents;
    totals.costCents += s.costCents;
    totals.netCents += s.gainCents;
    if (s.gainCents >= 0) totals.gainsCents += s.gainCents;
    else totals.lossesCents -= s.gainCents;
  }
  return totals;
}

export async function getTaxReport(userId: string, year: number): Promise<TaxReport> {
  const today = todayISO();
  const ledger = await loadLedger(userId, TAX_CURRENCY, undefined, { dayRates: true });
  const sales = ledger.assets.filter((asset) => TAX_KINDS.includes(asset.kind)).flatMap((asset): TaxSale[] => {
    const ops = ledger.ops.get(asset.id) ?? [];
    return runFifo(ops).sales.map((sale) => ({
      ...sale,
      ...checkRebuy(asset.kind, sale, ops, today),
      assetId: asset.id,
      name: asset.name,
      symbol: asset.symbol,
      kind: asset.kind,
      approximate: [sale.opId, ...sale.lots.map((lot) => lot.buyId)].some((id) => ledger.unconverted.has(id)),
    }));
  });
  const ofYear = sales.filter((s) => s.date.startsWith(`${year}-`)).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const groups = (["listed", "crypto", "other"] as const).flatMap((id) => {
    const own = ofYear.filter((s) => taxGroupOf(s.kind) === id);
    return own.length > 0 ? [{ id, totals: totalsOf(own), sales: own }] : [];
  });
  const closedThatYear = (asset: Asset) => (ledger.ops.get(asset.id) ?? []).some((op) => op.side !== openingSide(asset.details) && op.date.startsWith(`${year}-`));
  return {
    year,
    excluded: [...new Set(ledger.assets.filter((a) => !TAX_KINDS.includes(a.kind) && closedThatYear(a)).map((a) => a.kind))],
    years: [...new Set(sales.map((s) => Number(s.date.slice(0, 4))))].sort((a, b) => b - a),
    groups,
    totals: totalsOf(ofYear),
    toReview: ofYear.filter((s) => s.rebought || s.approximate || s.missingUnits > 0).length,
    provisional: String(year) === today.slice(0, 4),
  };
}

// ───────────────────────── Modelo 721 ─────────────────────────

export interface Model721Asset {
  assetId: string;
  name: string;
  symbol: string;
  logoUrl: string | null;
  units: number;
  /** Marcada como guardada en una plataforma de fuera de España. */
  foreign: boolean;
  /** Solo de las marcadas; null si no hay precio de ese día. */
  valueCents: number | null;
}

export interface Model721View extends Model721Period {
  assets: Model721Asset[];
  /** Todas las marcadas, también las que ya no tiene. */
  foreignAssetIds: string[];
  totalCents: number;
  status: Model721Status;
  lastDeclaredCents: number | null;
  /** Falta el precio de alguna: el total se queda corto. */
  incomplete: boolean;
}

export async function getModel721View(userId: string, settings?: InvestorSettings, today: ISODate = todayISO()): Promise<Model721View> {
  const period = model721Period(today);
  const { foreignAssetIds, lastDeclared721Cents } = settings ?? (await readInvestorSettings(userId));
  const ledger = await loadLedger(userId, TAX_CURRENCY);
  const held = ledger.assets
    .filter((a) => a.kind === "crypto")
    .map((asset) => ({ asset, units: unitsAt(ledger.ops.get(asset.id) ?? [], period.valuedOn) }))
    .filter(({ units }) => units > 0);

  const assets = await Promise.all(
    held.map(async ({ asset, units }): Promise<Model721Asset> => {
      const foreign = foreignAssetIds.includes(asset.id);
      const ref = foreign ? marketRefOf(asset) : null;
      const price = ref ? await getHistoricalPrice(ref, period.valuedOn) : null;
      const rate = price ? await rateOn(price.currency, period.valuedOn) : null;
      return {
        assetId: asset.id,
        name: asset.name,
        symbol: asset.symbol,
        logoUrl: asset.logoUrl,
        units,
        foreign,
        valueCents: price && rate !== null ? toCents(units * price.price * rate, TAX_CURRENCY) : null,
      };
    }),
  );
  const marked = assets.filter((a) => a.foreign);
  const totalCents = marked.reduce((n, a) => n + (a.valueCents ?? 0), 0);
  const incomplete = marked.some((a) => a.valueCents === null);
  // Sin nada marcado no sabemos si lo que tiene está fuera; sin criptomonedas, seguro que no.
  const holds = marked.length > 0 || (foreignAssetIds.length === 0 && assets.length > 0);
  return {
    ...period,
    assets,
    foreignAssetIds,
    totalCents,
    status: model721Status({ valueCents: totalCents, lastDeclaredCents: lastDeclared721Cents, holds, incomplete }),
    lastDeclaredCents: lastDeclared721Cents,
    incomplete,
  };
}

async function rateOn(currency: string, date: ISODate): Promise<number | null> {
  if (currency === TAX_CURRENCY) return 1;
  return (await getMarketData({ fx: [{ from: currency, to: TAX_CURRENCY, date }] })).fx[fxKey(currency, TAX_CURRENCY, date)] ?? null;
}

const model721Schema = z.object({
  foreignAssetIds: z.array(z.string().min(1).max(64)).max(500),
  lastDeclaredCents: z.number().int().min(0).max(1e13).nullable(),
});

export async function saveModel721(userId: string, input: unknown): Promise<void> {
  const { foreignAssetIds, lastDeclaredCents } = parseOrThrow(model721Schema, input);
  // Un 0 es «nunca he declarado», no una declaración de cero euros.
  await updateInvestorSettings(userId, { foreignAssetIds: [...new Set(foreignAssetIds)], lastDeclared721Cents: lastDeclaredCents || null });
}
