import "server-only";
import { z } from "zod";
import { assertCanAddAsset } from "@/features/plans/limits";
import { kv, LockTimeoutError, newId, tables, withUserLock, type KVOp } from "@/lib/db";
import type { Asset, AssetKind, InvestmentOp } from "@/lib/db/schema/investments";
import { addDays, formatDate, isISODate, todayISO, toISODate } from "@/lib/dates";
import { fromCents, toCents } from "@/lib/money";
import { ApiError, parseOrThrow } from "@/server/api";
import { currentLang, currentLocale, tr } from "@/server/i18n";
import {
  getFxRate,
  getHistoricalPrice,
  getMarketData,
  getQuotes,
  getSplits,
  rememberAssetSymbol,
  type AssetRef,
  type FxRequest,
  type MarketData,
  type MarketDataRequest,
  type PricePoint,
  type SeriesRange,
  type SplitEvent,
} from "@/server/market";
import { fxKey, isValidProviderId, refKey, safeLogoUrl, seriesKey } from "@/server/market/types";
import { getUserSettings } from "@/server/settings";
import {
  allocation,
  amountFromUnits,
  applySplits,
  roundUnits,
  splitFactor,
  averagePrice,
  buildValueSeries,
  InvestmentCalcError,
  invertSeries,
  isNotFutureDate,
  portfolioTotals,
  replayOps,
  sampleDates,
  unitsFromAmount,
  valuePosition,
  type CalcOp,
  type OpSide,
  type SeriesAssetInput,
} from "./calc";
import {
  KIND_LABELS,
  type ChartRange,
  type OperationView,
  type Portfolio,
  type PortfolioSummary,
  type PositionView,
  type SeriesResponse,
} from "./types";

/**
 * Servicio de inversiones: funciones que reciben el `userId` de la sesión y solo
 * tocan sus claves (`u:<userId>:ast` y `u:<userId>:ops`). Lo usan las Server
 * Actions, las rutas API y el panel.
 *
 * Coste en Redis (órdenes): cada lectura carga las dos tablas una vez (2) y pide
 * todos los datos de mercado de golpe (`getMarketData`: 1 MGET y, si se refrescó
 * algo en los proveedores, 1 MULTI/EXEC). Las escrituras que deben validarse contra
 * lo guardado (no vender más de lo que hay, un activo por proveedor e id) van dentro
 * de `withUserLock(userId, "inversiones")`; las llamadas a proveedores, fuera.
 */

const LOCK_SCOPE = "inversiones";

/**
 * Lee, valida y escribe sin que otra petición del mismo usuario se cuele en medio
 * (sustituye a la transacción SQL). Dentro solo hay órdenes a Redis, nunca red.
 */
async function locked<T>(userId: string, fn: () => Promise<T>): Promise<T> {
  try {
    return await withUserLock(userId, LOCK_SCOPE, fn, { ttlMs: 30_000 });
  } catch (error) {
    if (error instanceof LockTimeoutError) throw new ApiError(409, tr(error.message, "Another operation is in progress. Try again in a few seconds."));
    throw error;
  }
}

// ───────────────────────── Validación ─────────────────────────

const isoDate = z
  .string({ error: () => tr("Indica la fecha.", "Enter the date.") })
  .refine(isISODate, { error: () => tr("La fecha no es válida.", "That date isn’t valid.") })
  .refine((d) => isNotFutureDate(d), { error: () => tr("La fecha no puede ser futura.", "The date can’t be in the future.") });

const currencyCode = z
  .string()
  .transform((s) => s.trim().toUpperCase())
  .pipe(z.string().regex(/^[A-Z]{3}$/, { error: () => tr("Moneda no válida.", "Invalid currency.") }));

const httpsUrl = z
  .string()
  .max(500)
  .refine((s) => /^https:\/\/[^\s"'<>]+$/.test(s), { error: () => tr("Logo no válido.", "Invalid logo.") })
  // Solo se guardan logos de los hosts de imágenes conocidos; el resto se descarta.
  .transform((s) => safeLogoUrl(s));

export const assetRefInputSchema = z
  .object({
    provider: z.enum(["coingecko", "yahoo"]),
    providerId: z.string().trim().min(1).max(80),
    kind: z.enum(["crypto", "stock", "etf", "fund", "commodity"]),
    symbol: z.string().trim().min(1).max(40),
    name: z.string().trim().min(1).max(120),
    currency: currencyCode.nullable().optional(),
    exchange: z.string().max(80).nullable().optional(),
    logoUrl: httpsUrl.nullable().optional(),
  })
  .refine((v) => isValidProviderId(v.provider, v.providerId), { error: () => tr("Activo no válido.", "Invalid asset."), path: ["providerId"] });

const money = z.number({ error: () => tr("Indica un importe.", "Enter an amount.") }).int().positive({ error: () => tr("El importe debe ser mayor que cero.", "The amount must be greater than zero.") }).max(1e13);
const positive = z.number().finite().positive({ error: () => tr("Debe ser mayor que cero.", "Must be greater than zero.") }).max(1e15);
const fee = z.number().int().min(0, { error: () => tr("La comisión no puede ser negativa.", "The fee can’t be negative.") }).max(1e12);

export const addOperationSchema = z
  .object({
    asset: assetRefInputSchema.optional(),
    assetId: z.string().min(1).max(64).optional(),
    side: z.enum(["buy", "sell"]).default("buy"),
    date: isoDate,
    currency: currencyCode,
    amountCents: money.optional(),
    units: positive.optional(),
    unitPrice: positive.optional(),
    feeCents: fee.default(0),
    note: z.string().trim().max(200).optional(),
  })
  .refine((v) => v.asset || v.assetId, { error: () => tr("Elige un activo.", "Choose an asset."), path: ["asset"] })
  .refine((v) => v.amountCents !== undefined || v.units !== undefined, {
    error: () => tr("Indica el importe o las unidades.", "Enter the amount or the units."),
    path: ["amountCents"],
  });
export type AddOperationInput = z.input<typeof addOperationSchema>;

export const updateOperationSchema = z.object({
  date: isoDate.optional(),
  currency: currencyCode.optional(),
  amountCents: money.optional(),
  units: positive.optional(),
  unitPrice: positive.optional(),
  feeCents: fee.optional(),
  note: z.string().trim().max(200).nullable().optional(),
});
export type UpdateOperationInput = z.input<typeof updateOperationSchema>;

export const manualAssetSchema = z.object({
  name: z.string().trim().min(1, { error: () => tr("Ponle un nombre.", "Give it a name.") }).max(80),
  currency: currencyCode,
  investedCents: money,
  currentValueCents: z.number().int().min(0, { error: () => tr("El valor no puede ser negativo.", "The value can’t be negative.") }).max(1e13),
  date: isoDate,
  note: z.string().trim().max(200).optional(),
});
export type ManualAssetInput = z.input<typeof manualAssetSchema>;

export const manualPriceSchema = z.object({
  currentValueCents: z.number().int().min(0, { error: () => tr("El valor no puede ser negativo.", "The value can’t be negative.") }).max(1e13),
});

// ───────────────────────── Datos del usuario ─────────────────────────

const notFoundAsset = () => new ApiError(404, tr("No encontramos esa inversión.", "We couldn’t find that investment."));
const notFoundOp = () => new ApiError(404, tr("No encontramos esa operación.", "We couldn’t find that transaction."));

/** Activos y operaciones del usuario (2 órdenes, en paralelo). Operaciones en orden cronológico. */
interface Book {
  assets: Asset[];
  ops: InvestmentOp[];
}

/** Orden estable: fecha, luego momento de registro, luego id. */
function byDateThenCreated(a: InvestmentOp, b: InvestmentOp): number {
  if (a.date !== b.date) return a.date < b.date ? -1 : 1;
  if (a.createdAt !== b.createdAt) return (a.createdAt ?? 0) - (b.createdAt ?? 0);
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

async function loadOps(userId: string): Promise<InvestmentOp[]> {
  return (await tables.investmentOps.all(userId)).sort(byDateThenCreated);
}

async function loadBook(userId: string): Promise<Book> {
  const [assets, ops] = await Promise.all([tables.assets.all(userId), loadOps(userId)]);
  // Orden estable de los activos (Redis no garantiza orden).
  assets.sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0) || (a.id < b.id ? -1 : 1));
  return { assets, ops };
}

const opsOfAsset = (ops: InvestmentOp[], assetId: string) => ops.filter((o) => o.assetId === assetId);

async function getOwnedAsset(userId: string, assetId: string): Promise<Asset> {
  const asset = await tables.assets.get(userId, assetId);
  if (!asset) throw notFoundAsset();
  return asset;
}

// ───────────────────────── Utilidades ─────────────────────────

function calcError(error: unknown): never {
  if (error instanceof InvestmentCalcError) {
    throw new ApiError(400, error.message, error.field ? { [error.field]: error.message } : undefined);
  }
  throw error;
}

function marketRef(asset: Pick<Asset, "provider" | "providerId">): AssetRef | null {
  return asset.provider === "manual" ? null : { provider: asset.provider, providerId: asset.providerId };
}

async function baseCurrencyOf(userId: string): Promise<string> {
  try {
    return (await getUserSettings(userId)).baseCurrency || "EUR";
  } catch {
    return "EUR";
  }
}

/** Día en que se registró una operación (sus unidades están en acciones de ese día). */
function recordedOn(r: Pick<InvestmentOp, "createdAt">): string | undefined {
  return typeof r.createdAt === "number" && Number.isFinite(r.createdAt) ? toISODate(new Date(r.createdAt)) : undefined;
}

type SplitMap = Map<string, SplitEvent[]>;

/** Splits por id de activo a partir de un lote de mercado. */
function splitsFromMarket(assets: Pick<Asset, "id" | "provider" | "providerId">[], market: Pick<MarketData, "splits">): SplitMap {
  const out: SplitMap = new Map();
  for (const a of assets) {
    if (a.provider !== "yahoo") continue;
    out.set(a.id, market.splits[refKey({ provider: "yahoo", providerId: a.providerId })] ?? []);
  }
  return out;
}

const yahooRefs = (assets: Pick<Asset, "provider" | "providerId">[]): AssetRef[] =>
  assets.filter((a) => a.provider === "yahoo").map((a) => ({ provider: "yahoo", providerId: a.providerId }));

function rowToCalcOp(r: InvestmentOp, baseAmountCents: number): CalcOp {
  return {
    id: r.id,
    side: r.side,
    date: r.date,
    amountCents: r.amountCents,
    currency: r.currency,
    units: r.units,
    unitPrice: r.unitPrice,
    fxRate: r.fxRate,
    feeCents: r.feeCents,
    baseAmountCents,
    recordedOn: recordedOn(r),
  };
}

/** Aplica a cada operación los splits de su activo. */
function adjustRows(rows: InvestmentOp[], ops: CalcOp[], splits?: SplitMap): CalcOp[] {
  if (!splits || splits.size === 0) return ops;
  return ops.map((o, i) => applySplits([o], splits.get(rows[i].assetId) ?? [])[0]);
}

/**
 * ¿Hace falta convertir esta operación a la moneda base con un tipo de cambio? Con `dayRates` se convierten
 * todas: el importe guardado pudo hacerse con el cambio de otro día, si al apuntarla faltaba el suyo.
 */
function needsConversion(r: InvestmentOp, base: string, dayRates = false): boolean {
  return r.currency !== base && (dayRates || !(r.baseCurrency === base && r.baseAmountCents !== null));
}

/** Tipos de cambio que necesitan las operaciones (del día y, de respaldo, el último). */
function fxRequestsForOps(rows: InvestmentOp[], base: string, dayRates = false): FxRequest[] {
  const out: FxRequest[] = [];
  for (const r of rows) {
    if (!needsConversion(r, base, dayRates)) continue;
    out.push({ from: r.currency, to: base, date: r.date }, { from: r.currency, to: base });
  }
  return out;
}

/** Importe en moneda base con el tipo del día; si no hay tipo histórico, el último conocido. */
async function toBaseCents(amountCents: number, currency: string, base: string, date: string): Promise<number | null> {
  if (currency === base) return amountCents;
  const rate = (await getFxRate(currency, base, date)) ?? (await getFxRate(currency, base));
  return rate ? toCents(fromCents(amountCents, currency) * rate, base) : null;
}

/** Operaciones listas para calcular, con los tipos de cambio ya traídos en `fx` (sin E/S). */
function toCalcOps(
  rows: InvestmentOp[],
  base: string,
  fx: MarketData["fx"],
  splits?: SplitMap,
  dayRates = false,
): { ops: CalcOp[]; stale: boolean; unconverted: string[] } {
  let stale = false;
  /** Operaciones sin el cambio de su día: valen para una gráfica, no para una declaración. */
  const unconverted: string[] = [];
  const ops = rows.map((r): CalcOp => {
    const stored = r.baseCurrency === base ? r.baseAmountCents : null;
    let baseAmountCents: number;
    if (r.currency === base) baseAmountCents = r.amountCents;
    else if (stored !== null && !dayRates) baseAmountCents = stored;
    else {
      const dayRate = fx[fxKey(r.currency, base, r.date)] ?? null;
      if (dayRate === null) unconverted.push(r.id);
      const rate = dayRate ?? (stored === null ? (fx[fxKey(r.currency, base)] ?? null) : null);
      if (rate === null && stored === null) stale = true;
      baseAmountCents = rate ? toCents(fromCents(r.amountCents, r.currency) * rate, base) : (stored ?? r.amountCents);
    }
    return rowToCalcOp(r, baseAmountCents);
  });
  return { ops: adjustRows(rows, ops, splits), stale, unconverted };
}

export function toOperationView(r: InvestmentOp): OperationView {
  return {
    id: r.id,
    side: r.side,
    date: r.date,
    amountCents: r.amountCents,
    currency: r.currency,
    units: r.units,
    unitPrice: r.unitPrice,
    fxRate: r.fxRate,
    feeCents: r.feeCents,
    note: r.note,
  };
}

interface PricedOp {
  side: OpSide;
  date: string;
  currency: string;
  amountCents: number;
  units: number;
  unitPrice: number;
  fxRate: number;
  feeCents: number;
  baseCurrency: string;
  baseAmountCents: number;
}

/**
 * Completa una operación: precio del día (o el escrito a mano), tipo de cambio,
 * unidades o importe, e importe en moneda base. Solo red y caché: nunca dentro del cerrojo.
 */
async function priceOperation(
  asset: Pick<Asset, "provider" | "providerId" | "name" | "quoteCurrency" | "manualPrice">,
  input: { side: OpSide; date: string; currency: string; amountCents?: number; units?: number; unitPrice?: number; feeCents: number },
  base: string,
): Promise<PricedOp> {
  const quote = asset.quoteCurrency;
  let unitPrice = input.unitPrice;
  if (unitPrice === undefined) {
    const ref = marketRef(asset);
    if (ref) {
      const hist = await getHistoricalPrice(ref, input.date);
      if (hist && hist.currency !== quote) {
        const conv = await getFxRate(hist.currency, quote, hist.date);
        unitPrice = conv ? hist.price * conv : undefined;
      } else {
        unitPrice = hist?.price;
      }
    } else if (asset.manualPrice && asset.manualPrice > 0) {
      unitPrice = asset.manualPrice;
    }
  }
  if (unitPrice === undefined || !(unitPrice > 0)) {
    const date = formatDate(input.date, "medium", currentLocale());
    const msg = tr(
      `No encontramos el precio de ${asset.name} el ${date}. Escribe el precio por unidad a mano.`,
      `We couldn’t find the price of ${asset.name} on ${date}. Enter the price per unit yourself.`,
    );
    throw new ApiError(422, msg, { unitPrice: tr(`Precio por unidad en ${quote}`, `Price per unit in ${quote}`) });
  }

  const fxRate = await getFxRate(input.currency, quote, input.date);
  if (fxRate === null) {
    throw new ApiError(
      503,
      tr(
        `No hemos podido obtener el cambio ${input.currency}/${quote} de esa fecha. Inténtalo en unos minutos.`,
        `We couldn’t get the ${input.currency}/${quote} exchange rate for that date. Try again in a few minutes.`,
      ),
    );
  }

  let units: number;
  let amountCents: number;
  try {
    if (input.amountCents !== undefined) {
      amountCents = input.amountCents;
      units =
        input.units ??
        unitsFromAmount({ side: input.side, amountCents, feeCents: input.feeCents, currency: input.currency, unitPrice, fxRate }, currentLang());
    } else {
      units = input.units as number;
      amountCents = amountFromUnits({ side: input.side, units, feeCents: input.feeCents, currency: input.currency, unitPrice, fxRate }, currentLang());
    }
  } catch (error) {
    calcError(error);
  }

  const baseAmountCents = await toBaseCents(amountCents, input.currency, base, input.date);
  if (baseAmountCents === null) {
    throw new ApiError(
      503,
      tr(
        `No hemos podido convertir ${input.currency} a ${base}. Inténtalo en unos minutos.`,
        `We couldn’t convert ${input.currency} to ${base}. Try again in a few minutes.`,
      ),
    );
  }
  return {
    side: input.side,
    date: input.date,
    currency: input.currency,
    amountCents,
    units,
    unitPrice,
    fxRate,
    feeCents: input.feeCents,
    baseCurrency: base,
    baseAmountCents,
  };
}

/**
 * Comprueba que la secuencia de operaciones (en acciones de hoy, con los splits
 * aplicados) nunca vende más de lo que hay. Solo cuentan las unidades: sin red.
 */
function assertValidSequence(rows: InvestmentOp[], splits: SplitEvent[]): void {
  const ops = applySplits(
    [...rows].sort(byDateThenCreated).map((r) => rowToCalcOp(r, r.amountCents)),
    splits,
  );
  try {
    replayOps(ops, currentLang());
  } catch (error) {
    calcError(error);
  }
}

function asRow(userId: string, assetId: string, id: string, p: PricedOp, note: string | null, createdAt = Date.now()): InvestmentOp {
  return { id, userId, assetId, note, createdAt, ...p };
}

/** Splits de un activo (caché diaria; nunca lanza). */
async function assetSplits(asset: Pick<Asset, "provider" | "providerId">): Promise<SplitEvent[]> {
  if (asset.provider !== "yahoo") return [];
  try {
    return await getSplits({ provider: "yahoo", providerId: asset.providerId });
  } catch {
    return [];
  }
}

// ───────────────────────── Operaciones ─────────────────────────

const sameListing = (a: Pick<Asset, "provider" | "providerId">, provider: string, providerId: string) =>
  a.provider === provider && a.providerId === providerId;

export async function addOperation(userId: string, raw: AddOperationInput): Promise<{ assetId: string; op: OperationView }> {
  const input = parseOrThrow(addOperationSchema, raw);
  const base = await baseCurrencyOf(userId);

  let asset: Pick<Asset, "id" | "provider" | "providerId" | "name" | "quoteCurrency" | "manualPrice"> | null = null;
  let draft: z.infer<typeof assetRefInputSchema> | null = null;
  if (input.assetId) {
    asset = await getOwnedAsset(userId, input.assetId);
  } else if (input.asset) {
    draft = input.asset;
    const d = draft;
    asset = (await tables.assets.all(userId)).find((a) => sameListing(a, d.provider, d.providerId)) ?? null;
  }

  // Activo nuevo: la moneda de cotización sale del propio precio del proveedor.
  let quoteCurrency = asset?.quoteCurrency ?? draft?.currency ?? "USD";
  if (!asset && draft) {
    const ref: AssetRef = { provider: draft.provider, providerId: draft.providerId };
    const hist = input.unitPrice === undefined ? await getHistoricalPrice(ref, input.date) : null;
    if (hist) quoteCurrency = hist.currency;
    else {
      const q = (await getQuotes([ref]))[refKey(ref)];
      if (q) quoteCurrency = q.currency;
    }
  }

  // Red fuera del cerrojo: precio, cambio y splits.
  const priced = await priceOperation(
    asset ?? { provider: draft!.provider, providerId: draft!.providerId, name: draft!.name, quoteCurrency, manualPrice: null },
    { ...input, feeCents: input.feeCents },
    base,
  );
  const splits = await assetSplits(asset ?? { provider: draft!.provider, providerId: draft!.providerId });

  const result = await locked(userId, async () => {
    // Releer dentro del cerrojo: otra venta, alta o borrado puede haberse guardado entretanto.
    const { assets, ops } = await loadBook(userId);
    let target: Asset | undefined;
    let created: Asset | null = null;
    if (input.assetId) {
      target = assets.find((a) => a.id === input.assetId);
      if (!target) throw notFoundAsset();
    } else if (draft) {
      const d = draft;
      // Un activo por proveedor e id (antes, índice único): se reutiliza si ya existe.
      target = assets.find((a) => sameListing(a, d.provider, d.providerId));
      if (!target) {
        await assertCanAddAsset(userId, d.kind);
        created = {
          id: newId(),
          userId,
          kind: d.kind,
          provider: d.provider,
          providerId: d.providerId,
          symbol: d.symbol,
          name: d.name,
          quoteCurrency,
          manualPrice: null,
          logoUrl: d.logoUrl ?? null,
          createdAt: Date.now(),
        };
        target = created;
      }
    }
    if (!target) throw new ApiError(400, tr("Elige un activo.", "Choose an asset."));
    const row = asRow(userId, target.id, newId(), priced, input.note || null);
    assertValidSequence([...opsOfAsset(ops, target.id), row], splits);

    const writes: KVOp[] = [];
    if (created) writes.push(tables.assets.putOp(userId, created));
    writes.push(tables.investmentOps.putOp(userId, row));
    await kv.atomic(writes);
    return { assetId: target.id, op: toOperationView(row), created };
  });

  // Fuera del cerrojo: el símbolo sirve a los respaldos de precios si CoinGecko cae.
  if (result.created?.provider === "coingecko") {
    await rememberAssetSymbol({ provider: "coingecko", providerId: result.created.providerId }, result.created.symbol).catch(() => undefined);
  }
  return { assetId: result.assetId, op: result.op };
}

export async function updateOperation(userId: string, opId: string, raw: UpdateOperationInput): Promise<OperationView> {
  const patch = parseOrThrow(updateOperationSchema, raw);
  const stored = await tables.investmentOps.get(userId, opId);
  if (!stored) throw notFoundOp();
  const [asset, base] = await Promise.all([getOwnedAsset(userId, stored.assetId), baseCurrencyOf(userId)]);
  const splits = await assetSplits(asset);

  // Si hubo splits desde que se registró, la operación se reescribe en acciones de hoy
  // (y se marca como registrada ahora) para no mezclar unidades antiguas y nuevas.
  const factor = splitFactor(splits, { date: stored.date, recordedOn: recordedOn(stored) });
  const op = factor === 1 ? stored : { ...stored, units: roundUnits(stored.units * factor), unitPrice: stored.unitPrice / factor };
  const createdAt = factor === 1 ? stored.createdAt : Date.now();

  const date = patch.date ?? op.date;
  const currency = patch.currency ?? op.currency;
  const sameDay = date === op.date && currency === op.currency;
  const unitsMode = patch.units !== undefined && patch.amountCents === undefined;
  const amountCents = unitsMode ? undefined : (patch.amountCents ?? op.amountCents);
  // Activo manual: su valor se fija en total y se reparte entre las unidades. Corregir el
  // importe o la fecha de una aportación cambia el coste, no las unidades (si no, el valor
  // actual cambiaría solo: con units = importe / precio manual de hoy).
  const manual = asset.provider === "manual";
  const keepUnits = manual && patch.units === undefined;
  let unitPrice = patch.unitPrice ?? (sameDay || manual ? op.unitPrice : undefined);
  if (keepUnits && patch.unitPrice === undefined && amountCents !== undefined && currency === asset.quoteCurrency) {
    unitPrice = fromCents(amountCents, currency) / op.units;
  }
  const priced = await priceOperation(
    asset,
    {
      side: op.side,
      date,
      currency,
      amountCents,
      units: keepUnits ? op.units : patch.units,
      unitPrice,
      feeCents: patch.feeCents ?? op.feeCents,
    },
    base,
  );
  const note = patch.note === undefined ? op.note : patch.note || null;

  return locked(userId, async () => {
    const rows = opsOfAsset(await loadOps(userId), asset.id);
    const current = rows.find((r) => r.id === op.id);
    if (!current) throw notFoundOp();
    const updated: InvestmentOp = { ...current, ...priced, note, createdAt };
    assertValidSequence(
      rows.map((r) => (r.id === op.id ? updated : r)),
      splits,
    );
    await tables.investmentOps.put(userId, updated);
    return toOperationView(updated);
  });
}

/** Borra una operación; si era la última del activo, borra también el activo. */
export async function deleteOperation(userId: string, opId: string): Promise<{ assetDeleted: boolean; assetId: string }> {
  const found = await tables.investmentOps.get(userId, opId);
  if (!found) throw notFoundOp();
  const asset = await getOwnedAsset(userId, found.assetId);
  const splits = await assetSplits(asset);

  return locked(userId, async () => {
    const all = opsOfAsset(await loadOps(userId), found.assetId);
    if (!all.some((r) => r.id === opId)) throw notFoundOp();
    const rows = all.filter((r) => r.id !== opId);
    if (rows.length > 0) {
      assertValidSequence(rows, splits);
      await tables.investmentOps.delete(userId, opId);
      return { assetDeleted: false, assetId: found.assetId };
    }
    await kv.atomic([tables.investmentOps.deleteOp(userId, opId), tables.assets.deleteOp(userId, found.assetId)]);
    return { assetDeleted: true, assetId: found.assetId };
  });
}

/** Borra un activo y todas sus operaciones (todo o nada). */
export async function deleteAsset(userId: string, assetId: string): Promise<void> {
  await locked(userId, async () => {
    const [asset, ops] = await Promise.all([tables.assets.get(userId, assetId), tables.investmentOps.all(userId)]);
    if (!asset) throw notFoundAsset();
    await kv.atomic([
      ...opsOfAsset(ops, assetId).map((o) => tables.investmentOps.deleteOp(userId, o.id)),
      tables.assets.deleteOp(userId, assetId),
    ]);
  });
}

/** Activo sin cotización pública (piso, fondo privado, depósito…): 1 unidad valorada a mano. */
export async function addManualAsset(userId: string, raw: ManualAssetInput): Promise<{ assetId: string }> {
  const input = parseOrThrow(manualAssetSchema, raw);
  await assertCanAddAsset(userId, "custom");
  const base = await baseCurrencyOf(userId);
  const baseAmountCents = await toBaseCents(input.investedCents, input.currency, base, input.date);
  if (baseAmountCents === null) {
    throw new ApiError(
      503,
      tr(
        `No hemos podido convertir ${input.currency} a ${base}. Inténtalo en unos minutos.`,
        `We couldn’t convert ${input.currency} to ${base}. Try again in a few minutes.`,
      ),
    );
  }
  const now = Date.now();
  const asset: Asset = {
    id: newId(),
    userId,
    kind: "custom",
    provider: "manual",
    providerId: newId(),
    symbol: "",
    name: input.name,
    quoteCurrency: input.currency,
    manualPrice: fromCents(input.currentValueCents, input.currency),
    logoUrl: null,
    createdAt: now,
  };
  const op: InvestmentOp = {
    id: newId(),
    userId,
    assetId: asset.id,
    side: "buy",
    date: input.date,
    amountCents: input.investedCents,
    currency: input.currency,
    units: 1,
    unitPrice: fromCents(input.investedCents, input.currency),
    fxRate: 1,
    feeCents: 0,
    baseCurrency: base,
    baseAmountCents,
    note: input.note || null,
    createdAt: now,
  };
  // Activo nuevo con id aleatorio: contra lo guardado solo hay que volver a mirar el tope del plan.
  await locked(userId, async () => {
    await assertCanAddAsset(userId, "custom");
    await kv.atomic([tables.assets.putOp(userId, asset), tables.investmentOps.putOp(userId, op)]);
  });
  return { assetId: asset.id };
}

/** Fija el valor actual total de un activo manual (se reparte entre sus unidades). */
export async function updateManualPrice(userId: string, assetId: string, raw: z.input<typeof manualPriceSchema>): Promise<void> {
  const { currentValueCents } = parseOrThrow(manualPriceSchema, raw);
  // Solo cuentan las unidades (sin tipos de cambio ni red): todo dentro del cerrojo.
  await locked(userId, async () => {
    const [asset, ops] = await Promise.all([tables.assets.get(userId, assetId), loadOps(userId)]);
    if (!asset) throw notFoundAsset();
    if (asset.provider !== "manual") {
      throw new ApiError(
        400,
        tr("Este activo tiene precio de mercado: no se puede fijar a mano.", "This asset has a market price, so you can’t set it yourself."),
      );
    }
    let units: number;
    try {
      units = replayOps(opsOfAsset(ops, assetId).map((r) => rowToCalcOp(r, r.amountCents)), currentLang()).units;
    } catch (error) {
      calcError(error);
    }
    if (units <= 0) throw new ApiError(400, tr("No te quedan unidades de este activo.", "You have no units of this asset left."));
    await tables.assets.put(userId, { ...asset, manualPrice: fromCents(currentValueCents, asset.quoteCurrency) / units });
  });
}

// ───────────────────────── Cartera ─────────────────────────

/** Agrupa las operaciones calculadas por activo (mismo orden que `rows`). */
function groupOps(rows: InvestmentOp[], ops: CalcOp[]): Map<string, CalcOp[]> {
  const assetOf = new Map(rows.map((r) => [r.id, r.assetId]));
  const out = new Map<string, CalcOp[]>();
  for (const o of ops) {
    const a = assetOf.get(o.id);
    if (!a) continue;
    const list = out.get(a);
    if (list) list.push(o);
    else out.set(a, [o]);
  }
  return out;
}

const SPARKLINE_RANGE: SeriesRange = "1M";

/**
 * Todo lo que la cartera necesita del mercado en UNA lectura de la caché: cotizaciones,
 * cambio a la moneda base de cada moneda de cotización, splits, tipos de cambio de las
 * operaciones sin importe en base y, si se piden, las series de las mini gráficas.
 * Solo si una cotización llega en una moneda imprevista hace falta una segunda lectura.
 */
async function marketFor(assets: Asset[], rows: InvestmentOp[], base: string, opts: { sparklines?: boolean } = {}): Promise<MarketData> {
  const refs = assets.map(marketRef).filter((r): r is AssetRef => r !== null);
  const currencies = new Set(assets.map((a) => a.quoteCurrency));
  const req: MarketDataRequest = {
    quotes: refs,
    fx: [...[...currencies].map((c) => ({ from: c, to: base })), ...fxRequestsForOps(rows, base)],
    splits: yahooRefs(assets),
    series: opts.sparklines ? refs.map((ref) => ({ ref, range: SPARKLINE_RANGE })) : [],
  };
  const market = await getMarketData(req);
  const extra = [...new Set(Object.values(market.quotes).flatMap((q) => (q ? [q.currency] : [])))].filter(
    (c) => !currencies.has(c),
  );
  if (extra.length > 0) {
    const more = await getMarketData({ fx: extra.map((c) => ({ from: c, to: base })) });
    Object.assign(market.fx, more.fx);
  }
  return market;
}

const fxToBase = (market: Pick<MarketData, "fx">, currency: string, base: string): number | null =>
  currency === base ? 1 : (market.fx[fxKey(currency, base)] ?? null);

function buildPosition(
  asset: Asset,
  ops: CalcOp[],
  market: Pick<MarketData, "quotes" | "fx">,
  base: string,
  sparkline: number[],
): { view: PositionView; costBaseCents: number } {
  let state;
  try {
    state = replayOps(ops);
  } catch {
    // Datos incoherentes (no debería ocurrir: se valida al guardar). Se valoran solo las compras.
    state = replayOps(ops.filter((o) => o.side === "buy"));
  }
  const ref = marketRef(asset);
  const quote = ref ? (market.quotes[refKey(ref)] ?? null) : null;
  let price: number | null = null;
  let priceCurrency = asset.quoteCurrency;
  let change24h: number | null = null;
  let stale = false;
  let priceAsOf: number | null = null;
  if (ref) {
    if (quote) {
      price = quote.price;
      priceCurrency = quote.currency;
      change24h = quote.change24h;
      stale = Boolean(quote.stale);
      priceAsOf = quote.asOf;
    } else {
      stale = true;
    }
  } else {
    price = asset.manualPrice ?? null;
  }
  const rate = fxToBase(market, priceCurrency, base);
  if (price !== null && rate === null) stale = true;
  const v = valuePosition(state, { price, fxToBase: rate, change24h }, base);
  return {
    costBaseCents: state.costBaseCents,
    view: {
      assetId: asset.id,
      name: asset.name,
      symbol: asset.symbol,
      kind: asset.kind,
      provider: asset.provider,
      providerId: asset.providerId,
      logoUrl: asset.logoUrl,
      quoteCurrency: priceCurrency,
      units: state.units,
      avgPrice: averagePrice(state),
      price,
      change24h,
      investedCents: state.costBaseCents,
      valueCents: v.valueCents,
      pnlCents: v.pnlCents,
      pnlRatio: v.pnlRatio,
      realizedCents: state.realizedCents,
      dayChangeCents: v.dayChangeCents,
      weight: 0,
      stale,
      priceAsOf,
      opsCount: ops.length,
      firstDate: state.firstDate,
      sparkline,
    },
  };
}

function assemble(base: string, built: { view: PositionView; costBaseCents: number }[], stale: boolean): Portfolio {
  const totals = portfolioTotals(
    built.map((b) => ({
      valueCents: b.view.valueCents,
      costBaseCents: b.costBaseCents,
      realizedCents: b.view.realizedCents,
      dayChangeCents: b.view.dayChangeCents,
    })),
  );
  const positions = built
    .map((b) => ({ ...b.view, weight: totals.valueCents > 0 ? b.view.valueCents / totals.valueCents : 0 }))
    .sort((a, b) => b.valueCents - a.valueCents);
  return {
    baseCurrency: base,
    positions,
    totals,
    byAsset: allocation(positions, (p) => p.assetId, (p) => p.name, (p) => p.valueCents),
    byKind: allocation(positions, (p) => p.kind, (p) => KIND_LABELS[p.kind as AssetKind], (p) => p.valueCents),
    asOf: Date.now(),
    stale: stale || positions.some((p) => p.stale),
  };
}

/** Cartera valorada con un lote de mercado ya traído (sin E/S). */
function valueBook(book: Book, base: string, market: MarketData, sparklines: boolean): Portfolio {
  const { assets, ops: rows } = book;
  const calc = toCalcOps(rows, base, market.fx, splitsFromMarket(assets, market));
  const byAsset = groupOps(rows, calc.ops);
  const built = assets.map((a) => {
    const ref = marketRef(a);
    const spark = sparklines && ref ? (market.series[seriesKey(ref, SPARKLINE_RANGE)]?.points.slice(-30).map((p) => p.price) ?? []) : [];
    return buildPosition(a, byAsset.get(a.id) ?? [], market, base, spark);
  });
  return assemble(base, built, calc.stale);
}

/** Cartera valorada al coste, sin red (cuando el mercado no está disponible). */
function costOnly(book: Book, base: string): Portfolio {
  const { assets, ops: rows } = book;
  const ops: CalcOp[] = rows.map((r) => ({
    ...toOperationView(r),
    baseAmountCents: r.currency === base ? r.amountCents : r.baseCurrency === base && r.baseAmountCents !== null ? r.baseAmountCents : r.amountCents,
  }));
  const empty: Pick<MarketData, "quotes" | "fx"> = { quotes: {}, fx: {} };
  const byAsset = groupOps(rows, ops);
  const built = assets.map((a) => buildPosition(a, byAsset.get(a.id) ?? [], empty, base, []));
  return assemble(base, built, true);
}

async function portfolioOf(book: Book, base: string, sparklines: boolean): Promise<Portfolio> {
  if (book.assets.length === 0) return assemble(base, [], false);
  const market = await marketFor(book.assets, book.ops, base, { sparklines });
  return valueBook(book, base, market, sparklines);
}

/**
 * Cartera completa con precios en vivo, valorada en `baseCurrency`.
 * Coste: 2 órdenes (activos y operaciones) + 1 MGET de mercado (+ 1 MULTI/EXEC si se refrescó algo).
 */
export async function getPortfolio(userId: string, baseCurrency: string, opts: { sparklines?: boolean } = {}): Promise<Portfolio> {
  return portfolioOf(await loadBook(userId), baseCurrency.toUpperCase(), Boolean(opts.sparklines));
}

/** Carga la cartera y, si el mercado falla, la valora al coste (sin volver a leer Redis). */
async function portfolioOrCost(userId: string, base: string, sparklines: boolean): Promise<Portfolio> {
  const book = await loadBook(userId);
  try {
    return await portfolioOf(book, base, sparklines);
  } catch {
    return costOnly(book, base);
  }
}

/** Resumen para el panel de inicio. Nunca lanza por un proveedor caído (degrada al coste con `stale`). */
export async function getPortfolioSummary(userId: string, baseCurrency: string): Promise<PortfolioSummary> {
  let p: Portfolio;
  try {
    p = await portfolioOrCost(userId, baseCurrency.toUpperCase(), false);
  } catch {
    return { valueCents: 0, investedCents: 0, pnlCents: 0, pnlRatio: null, dayChangeCents: null, positions: [], asOf: Date.now(), stale: true };
  }
  return {
    valueCents: p.totals.valueCents,
    investedCents: p.totals.investedCents,
    pnlCents: p.totals.pnlCents,
    pnlRatio: p.totals.pnlRatio,
    dayChangeCents: p.totals.dayChangeCents,
    positions: p.positions,
    asOf: p.asOf,
    stale: p.stale,
  };
}

/** Cartera completa para la pantalla, con mini gráficas salvo que se diga lo contrario (no lanza por el mercado). */
export async function getPortfolioSafe(userId: string, baseCurrency: string, { sparklines = true } = {}): Promise<Portfolio> {
  return portfolioOrCost(userId, baseCurrency.toUpperCase(), sparklines);
}

export interface AssetDetail {
  asset: Pick<Asset, "id" | "name" | "symbol" | "kind" | "provider" | "providerId" | "logoUrl" | "quoteCurrency">;
  position: PositionView;
  operations: OperationView[];
  baseCurrency: string;
}

export interface Ledger {
  baseCurrency: string;
  assets: Asset[];
  /** Operaciones de cada activo, en acciones de hoy y con el importe en la moneda base. */
  ops: Map<string, CalcOp[]>;
  /** Operaciones sin el cambio de divisa de su día: su importe en la moneda base es aproximado. */
  unconverted: ReadonlySet<string>;
  market: MarketData;
}

/**
 * Libro completo ya calculado, para las herramientas de Investor. `extra` son los datos de mercado que
 * necesite cada una: se piden en la misma lectura. `dayRates`: todo con el cambio de su día, sin fiarse del
 * importe guardado. Lanza si el mercado no responde.
 */
export async function loadLedger(
  userId: string,
  baseCurrency: string,
  extra: (assets: Asset[], firstDate: string | null) => MarketDataRequest = () => ({}),
  { dayRates = false } = {},
): Promise<Ledger> {
  const base = baseCurrency.toUpperCase();
  const { assets, ops: rows } = await loadBook(userId);
  const more = extra(assets, rows[0]?.date ?? null);
  const market = await getMarketData({ ...more, fx: [...fxRequestsForOps(rows, base, dayRates), ...(more.fx ?? [])], splits: yahooRefs(assets) });
  const { ops, unconverted } = toCalcOps(rows, base, market.fx, splitsFromMarket(assets, market), dayRates);
  return { baseCurrency: base, assets, ops: groupOps(rows, ops), unconverted: new Set(unconverted), market };
}

/** Una operación en acciones de hoy: si hubo splits después, con sus unidades y su precio ajustados. */
function operationToday(row: InvestmentOp, splits: SplitEvent[]): OperationView {
  const f = splitFactor(splits, { date: row.date, recordedOn: recordedOn(row) });
  const v = toOperationView(row);
  return f === 1 ? v : { ...v, units: roundUnits(v.units * f), unitPrice: v.unitPrice / f };
}

/** Todas sus compras y ventas en acciones de hoy, de la más reciente a la más antigua. 2 órdenes + 1 MGET de mercado. */
export async function listOperationsToday(userId: string): Promise<(OperationView & { assetId: string })[]> {
  const { assets, ops } = await loadBook(userId);
  const market = await getMarketData({ splits: yahooRefs(assets) }).catch((): Pick<MarketData, "splits"> => ({ splits: {} }));
  const splits = splitsFromMarket(assets, market);
  return ops.map((op) => ({ ...operationToday(op, splits.get(op.assetId) ?? []), assetId: op.assetId })).reverse();
}

/** Ficha de un activo. Coste: 2 órdenes (activo y operaciones) + 1 MGET de mercado (+ escrituras si se refrescó). */
export async function getAssetDetail(userId: string, assetId: string, baseCurrency: string): Promise<AssetDetail | null> {
  const base = baseCurrency.toUpperCase();
  const [asset, allOps] = await Promise.all([tables.assets.get(userId, assetId), loadOps(userId)]);
  if (!asset) return null;
  const rows = opsOfAsset(allOps, assetId);
  let market: MarketData;
  try {
    market = await marketFor([asset], rows, base);
  } catch {
    market = { quotes: {}, fx: {}, splits: {}, series: {} };
  }
  const splits = splitsFromMarket([asset], market).get(asset.id) ?? [];
  const { ops } = toCalcOps(rows, base, market.fx, new Map([[asset.id, splits]]));
  const { view } = buildPosition(asset, ops, market, base, []);
  // La lista y el formulario de edición muestran las operaciones en acciones de hoy.
  const views = rows.map((r) => operationToday(r, splits));
  return {
    asset: {
      id: asset.id,
      name: asset.name,
      symbol: asset.symbol,
      kind: asset.kind,
      provider: asset.provider,
      providerId: asset.providerId,
      logoUrl: asset.logoUrl,
      quoteCurrency: asset.quoteCurrency,
    },
    position: { ...view, weight: 1 },
    operations: views.reverse(),
    baseCurrency: base,
  };
}

// ───────────────────────── Series ─────────────────────────

const RANGE_DAYS: Record<Exclude<ChartRange, "MAX">, number> = { "1M": 30, "3M": 91, "6M": 182, "1Y": 365 };

export function marketRangeFor(from: string, today: string): SeriesRange {
  const days = (Date.parse(today) - Date.parse(from)) / 86_400_000;
  if (days <= 30) return "1M";
  if (days <= 91) return "3M";
  if (days <= 182) return "6M";
  if (days <= 365) return "1Y";
  if (days <= 1826) return "5Y";
  return "MAX";
}

export const fxSeriesRef = (from: string, to: string): AssetRef => ({ provider: "yahoo", providerId: `${from}${to}=X` });

/**
 * Serie de valor de la cartera (o de un activo) para gráficos; ≤ 180 puntos.
 * Coste: 2 órdenes + 1 MGET de mercado (precios, cambios y splits a la vez); una
 * segunda lectura solo si alguna moneda necesita la serie de cambio inversa o no se
 * esperaba (+ escrituras de lo refrescado).
 */
export async function getValueSeries(
  userId: string,
  baseCurrency: string,
  range: ChartRange,
  assetId?: string,
): Promise<SeriesResponse> {
  const base = baseCurrency.toUpperCase();
  const today = todayISO();
  let assets: Asset[];
  let rows: InvestmentOp[];
  if (assetId) {
    const [asset, allOps] = await Promise.all([tables.assets.get(userId, assetId), loadOps(userId)]);
    if (!asset) throw notFoundAsset();
    assets = [asset];
    rows = opsOfAsset(allOps, assetId);
  } else {
    ({ assets, ops: rows } = await loadBook(userId));
  }
  if (assets.length === 0 || rows.length === 0) return { baseCurrency: base, points: [], stale: false };

  const firstOp = rows.reduce((m, r) => (r.date < m ? r.date : m), rows[0].date);
  const rangeStart = range === "MAX" ? firstOp : addDays(today, -RANGE_DAYS[range]);
  // En la ficha de un activo se muestra el rango completo de precios; en la cartera, desde la primera aportación.
  const from = assetId ? rangeStart : rangeStart < firstOp ? firstOp : rangeStart;
  const marketRange = marketRangeFor(range === "MAX" ? firstOp : rangeStart, today);

  // Lectura 1: precios de los activos, splits, cambios de las operaciones y, para cada
  // moneda de cotización conocida, su último cambio y su serie directa a la base.
  const quoteCurrencies = [...new Set(assets.map((a) => a.quoteCurrency))].filter((c) => c !== base);
  const assetRefs = assets.map(marketRef).filter((r): r is AssetRef => r !== null);
  const market = await getMarketData({
    series: [
      ...assetRefs.map((ref) => ({ ref, range: marketRange })),
      ...quoteCurrencies.map((c) => ({ ref: fxSeriesRef(c, base), range: marketRange })),
    ],
    fx: [...quoteCurrencies.map((c) => ({ from: c, to: base })), ...fxRequestsForOps(rows, base)],
    splits: yahooRefs(assets),
  });
  const { ops, stale: opsStale } = toCalcOps(rows, base, market.fx, splitsFromMarket(assets, market));
  let stale = opsStale;

  // Moneda real de cada serie de precios (puede no coincidir con la guardada).
  const priceCurrencyOf = (a: Asset): string => {
    const ref = marketRef(a);
    return (ref ? market.series[seriesKey(ref, marketRange)]?.currency : undefined) ?? a.quoteCurrency;
  };
  const used = [...new Set(assets.map(priceCurrencyOf))].filter((c) => c !== base);
  const directPoints = (c: string) => market.series[seriesKey(fxSeriesRef(c, base), marketRange)]?.points ?? [];

  // Lectura 2 (solo si hace falta): monedas imprevistas o sin serie directa → serie inversa.
  const missingLatest = used.filter((c) => !(fxKey(c, base) in market.fx));
  const missingDirect = used.filter((c) => !(seriesKey(fxSeriesRef(c, base), marketRange) in market.series));
  const needInverse = used.filter((c) => !missingDirect.includes(c) && directPoints(c).length === 0);
  if (missingLatest.length + missingDirect.length + needInverse.length > 0) {
    const more = await getMarketData({
      fx: missingLatest.map((c) => ({ from: c, to: base })),
      series: [
        ...missingDirect.map((c) => ({ ref: fxSeriesRef(c, base), range: marketRange })),
        ...[...missingDirect, ...needInverse].map((c) => ({ ref: fxSeriesRef(base, c), range: marketRange })),
      ],
    });
    Object.assign(market.fx, more.fx);
    Object.assign(market.series, more.series);
  }

  const fxFor = (currency: string): { points: PricePoint[] | null; now: number } => {
    if (currency === base) return { points: null, now: 1 };
    const latest = market.fx[fxKey(currency, base)] ?? null;
    // Sin tipo de cambio se pinta 1:1, pero avisando de que el dato no es fiable.
    if (latest === null) stale = true;
    const direct = directPoints(currency);
    if (direct.length > 0) return { points: direct, now: latest ?? 1 };
    const inverse = market.series[seriesKey(fxSeriesRef(base, currency), marketRange)];
    return { points: inverse ? invertSeries(inverse.points) : null, now: latest ?? 1 };
  };

  let assetPrices: PricePoint[] | undefined;
  let priceCurrency: string | undefined;
  const byAsset = groupOps(rows, ops);
  const inputs: SeriesAssetInput[] = assets.map((a): SeriesAssetInput => {
    const assetOps = byAsset.get(a.id) ?? [];
    const ref = marketRef(a);
    let prices: PricePoint[] = [];
    let currency = a.quoteCurrency;
    if (ref) {
      const s = market.series[seriesKey(ref, marketRange)] ?? null;
      if (s) {
        prices = s.points;
        currency = s.currency;
        if (s.stale) stale = true;
      } else stale = true;
    } else {
      prices = [
        ...assetOps.map((o) => ({ date: o.date, price: o.unitPrice })),
        ...(a.manualPrice !== null && a.manualPrice >= 0 ? [{ date: today, price: a.manualPrice }] : []),
      ].sort((x, y) => (x.date < y.date ? -1 : 1));
    }
    if (assetId) {
      assetPrices = prices.filter((p) => p.date >= rangeStart);
      priceCurrency = currency;
    }
    const fx = fxFor(currency);
    return { ops: assetOps, prices, fx: fx.points, fxNow: fx.now, baseCurrency: base };
  });

  const dates = sampleDates(from, today, 180);
  const points = buildValueSeries(inputs, dates);
  return {
    baseCurrency: base,
    points,
    ...(assetId ? { prices: assetPrices ?? [], priceCurrency } : {}),
    stale,
  };
}
