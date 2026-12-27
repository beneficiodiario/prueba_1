import "server-only";
import { z } from "zod";
import { assertCanAddAsset } from "@/features/plans/limits";
import { kv, newId, tables } from "@/lib/db";
import type { Asset, AssetDetails, InvestmentOp, OpClosing } from "@/lib/db/schema/investments";
import { isISODate } from "@/lib/dates";
import { fromCents, toCents } from "@/lib/money";
import { ApiError, parseOrThrow } from "@/server/api";
import { currentLocale, tr } from "@/server/i18n";
import { getHistoricalPrice } from "@/server/market";
import { roundUnits } from "./calc";
import {
  METAL_CURRENCY,
  METAL_SYMBOL,
  fineOunces,
  hasOwnTradeForm,
  impliedUnitPrice,
  isLoan,
  openingSide,
  optionCashCents,
  optionName,
  type LoanDetails,
} from "./products";
import { assertValidSequence, loadOps, openUnits, opsOfAsset, toOperationView } from "./service";
import { baseCurrencyOf, cannotConvert, currencyCode, fee, getOwnedAsset, isoDate, locked, money, notFoundAsset, positive, rateOn, toBaseCents } from "./store";
import type { OperationView } from "./types";

/**
 * Alta, operaciones y cambios de los tipos con campos propios (planes, crowdfunding, opciones, metales y
 * renta fija). Guardan lo mismo que los demás, un `Asset` y sus `InvestmentOp`: aquí solo cambia de dónde
 * salen las unidades. Como en `service.ts`, la red va fuera del cerrojo.
 */

const invalid = (field: string, message: string) => new ApiError(400, message, { [field]: message });

// ───────────────────────── Validación ─────────────────────────

/** Fecha que puede ser futura. El tope evita calendarios de cobros sin fin. */
const anyDay = z
  .string({ error: () => tr("Indica la fecha.", "Enter the date.") })
  .refine((d) => isISODate(d) && d >= "1970-01-01" && d <= "2199-12-31", { error: () => tr("La fecha no es válida.", "That date isn’t valid.") });

const name = z.string().trim().min(1, { error: () => tr("Ponle un nombre.", "Give it a name.") }).max(80);
const note = z.string().trim().max(200).nullish();
const value = z.number().int().min(0, { error: () => tr("El valor no puede ser negativo.", "The value can’t be negative.") }).max(1e13);

const loanTerms = {
  annualRate: z
    .number()
    .min(0, { error: () => tr("El interés no puede ser negativo.", "The interest rate can’t be negative.") })
    .max(1, { error: () => tr("El interés no puede pasar del 100 %.", "The interest rate can’t be over 100%.") })
    .nullable()
    .default(null),
  maturityDate: anyDay.nullable().default(null),
  payout: z.enum(["maturity", "month", "quarter", "half", "year"]).default("maturity"),
};
const loanStatus = z.enum(["active", "late", "default"]);
const platform = z.string().trim().max(60).nullish();

const common = { currency: currencyCode, date: isoDate, note };

export const productSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("pension"),
    name,
    ...common,
    amountCents: money,
    /** Valor liquidativo del día de la aportación y el último conocido. Sin él, se sigue solo el valor total. */
    unitPrice: positive.nullish(),
    currentUnitPrice: positive.nullish(),
    currentValueCents: value.nullish(),
  }),
  z.object({ kind: z.literal("crowdfunding"), name, ...common, amountCents: money, type: z.enum(["property", "loan"]), platform, ...loanTerms }),
  z.object({
    kind: z.literal("fixed"),
    name,
    ...common,
    amountCents: money,
    type: z.enum(["deposit", "bill", "bond"]),
    /** Lo que devuelven al vencer, si no es lo mismo que se pagó. */
    nominalCents: money.nullish(),
    ...loanTerms,
  }),
  z.object({
    kind: z.literal("option"),
    ...common,
    underlying: z.string().trim().min(1, { error: () => tr("Indica el subyacente.", "Enter the underlying.") }).max(30),
    type: z.enum(["call", "put"]),
    position: z.enum(["long", "short"]),
    strike: positive,
    expiry: anyDay,
    contracts: positive.int({ error: () => tr("Los contratos van enteros.", "Contracts are whole numbers.") }),
    multiplier: positive.default(100),
    premium: positive,
    feeCents: fee.default(0),
  }),
  z.object({
    kind: z.literal("metal"),
    name: z.string().trim().max(80).nullish(),
    ...common,
    metal: z.enum(["gold", "silver", "platinum"]),
    grams: positive,
    purity: z.number().positive({ error: () => tr("Indica la pureza.", "Enter the purity.") }).max(1, { error: () => tr("La pureza no puede pasar del 100 %.", "Purity can’t be over 100%.") }),
    amountCents: money,
    premiumCents: z.number().int().min(0).max(1e13).nullish(),
  }),
]);
export type ProductInput = z.input<typeof productSchema>;
type Product = z.output<typeof productSchema>;

export const tradeSchema = z.object({
  side: z.enum(["buy", "sell"]),
  date: isoDate,
  /** Contratos, gramos brutos, nominal o participaciones, según el tipo. */
  quantity: positive.optional(),
  /** Lo que se pagó, comisión incluida, o lo que se recibió. 0 si se cerró sin recibir nada. */
  amountCents: value.optional(),
  currency: currencyCode.optional(),
  /** Opciones: prima por unidad del subyacente, en lugar del importe. */
  premium: z.number().finite().min(0).max(1e12).optional(),
  /** Planes: valor liquidativo de ese día. */
  unitPrice: positive.optional(),
  feeCents: fee.default(0),
  /** Metales: lo pagado por encima del metal. */
  premiumCents: z.number().int().min(0).max(1e13).nullish(),
  closing: z.enum(["expired", "exercised", "repaid", "defaulted"]).nullish(),
  note,
});
export type TradeInput = z.input<typeof tradeSchema>;
type Trade = z.output<typeof tradeSchema>;

export const termsSchema = z.object({
  name,
  platform,
  status: loanStatus.optional(),
  ...loanTerms,
  /** Lo que se espera recuperar o lo que vale hoy, en total. */
  currentValueCents: value.nullish(),
});
export type TermsInput = z.input<typeof termsSchema>;

function assertAfter(field: string, date: string, start: string): void {
  if (date < start) throw invalid(field, tr("No puede ser anterior a la fecha en que empezó.", "It can’t be earlier than the start date."));
}

// ───────────────────────── Alta ─────────────────────────

type NewAsset = Pick<Asset, "kind" | "provider" | "providerId" | "symbol" | "name" | "quoteCurrency" | "manualPrice" | "details">;
type OpNumbers = Pick<InvestmentOp, "side" | "date" | "amountCents" | "currency" | "units" | "unitPrice" | "fxRate" | "feeCents" | "closing" | "premiumCents">;

const manualAsset = (kind: Asset["kind"], data: Pick<Asset, "name" | "quoteCurrency" | "manualPrice"> & { symbol?: string; details?: AssetDetails }): NewAsset => ({
  kind,
  provider: "manual",
  providerId: newId(),
  symbol: "",
  ...data,
});

/** Completa los números de una operación de la que ya se saben el importe y las unidades. */
const numbers = (op: Omit<OpNumbers, "unitPrice" | "closing" | "premiumCents"> & Partial<Pick<OpNumbers, "closing" | "premiumCents">>): OpNumbers => ({
  closing: null,
  premiumCents: null,
  ...op,
  unitPrice: impliedUnitPrice(op),
});

const metalNames = { gold: () => tr("Oro", "Gold"), silver: () => tr("Plata", "Silver"), platinum: () => tr("Platino", "Platinum") };

/**
 * Compra o venta de un metal: el cambio a dólares del día y, en una compra, cuánto se pagó por encima del
 * metal (lo que se indique o, si no, lo que salga con el precio de ese día).
 */
async function metalNumbers(
  asset: Pick<Asset, "providerId" | "quoteCurrency">,
  op: Pick<OpNumbers, "side" | "date" | "amountCents" | "currency" | "units" | "feeCents"> & { premiumCents?: number | null },
): Promise<OpNumbers> {
  const [fxRate, spot] = await Promise.all([
    rateOn(op.currency, asset.quoteCurrency, op.date),
    op.side === "buy" && op.premiumCents == null ? getHistoricalPrice({ provider: "yahoo", providerId: asset.providerId }, op.date) : null,
  ]);
  if (fxRate === null) throw cannotConvert(op.currency, asset.quoteCurrency);
  const metalCents = spot?.currency === asset.quoteCurrency ? toCents((op.units * spot.price) / fxRate, op.currency) : null;
  const premiumCents = op.premiumCents ?? (metalCents === null ? null : op.amountCents - op.feeCents - metalCents);
  return numbers({ ...op, fxRate, premiumCents });
}

/** Primera operación de un producto y el activo al que pertenece. */
async function draftOf(input: Product): Promise<{ asset: NewAsset; op: OpNumbers }> {
  const { currency, date } = input;
  const base = { side: "buy" as const, date, currency, fxRate: 1, feeCents: 0 };
  switch (input.kind) {
    case "pension": {
      const { amountCents, unitPrice } = input;
      const units = unitPrice ? roundUnits(fromCents(amountCents, currency) / unitPrice) : 1;
      const manualPrice = unitPrice ? (input.currentUnitPrice ?? unitPrice) : fromCents(input.currentValueCents ?? amountCents, currency);
      return { asset: manualAsset("pension", { name: input.name, quoteCurrency: currency, manualPrice, details: { kind: "pension", byUnits: Boolean(unitPrice) } }), op: numbers({ ...base, amountCents, units }) };
    }
    case "crowdfunding": {
      const { amountCents, type, annualRate, maturityDate, payout } = input;
      if (maturityDate) assertAfter("maturityDate", maturityDate, date);
      const details: AssetDetails = { kind: "crowdfunding", type, platform: input.platform || null, status: "active", annualRate, maturityDate, payout };
      return { asset: manualAsset("crowdfunding", { name: input.name, quoteCurrency: currency, manualPrice: 1, details }), op: numbers({ ...base, amountCents, units: fromCents(amountCents, currency) }) };
    }
    case "fixed": {
      const { amountCents, type, maturityDate } = input;
      if (maturityDate) assertAfter("maturityDate", maturityDate, date);
      const units = fromCents(input.nominalCents ?? amountCents, currency);
      // Una letra no paga intereses: lo que se gana es la diferencia entre lo que cuesta y lo que devuelve.
      const terms = type === "bill" ? { annualRate: null, payout: "maturity" as const } : { annualRate: input.annualRate, payout: input.payout };
      const op = numbers({ ...base, amountCents, units });
      return { asset: manualAsset("fixed", { name: input.name, quoteCurrency: currency, manualPrice: op.unitPrice, details: { kind: "fixed", type, maturityDate, ...terms } }), op };
    }
    case "option": {
      const { underlying, type, position, strike, expiry, contracts, multiplier, premium, feeCents } = input;
      assertAfter("expiry", expiry, date);
      const details = { kind: "option", underlying, type, position, strike, expiry, multiplier } as const;
      const side = openingSide(details);
      const amountCents = optionCashCents({ side, contracts, multiplier, premium, feeCents, currency });
      if (amountCents <= 0) throw invalid("feeCents", tr("La comisión es mayor que la prima.", "The fee is greater than the premium."));
      return {
        asset: manualAsset("option", { name: optionName(details, currentLocale()), symbol: underlying, quoteCurrency: currency, manualPrice: premium * multiplier, details }),
        op: numbers({ ...base, side, amountCents, units: contracts, feeCents }),
      };
    }
    case "metal": {
      const { metal, grams, purity, amountCents, premiumCents } = input;
      if (premiumCents != null && premiumCents >= amountCents) throw invalid("premiumCents", tr("El premium va dentro de lo que pagaste: tiene que ser menor.", "The premium is part of what you paid, so it has to be less."));
      const asset: NewAsset = {
        kind: "metal",
        provider: "yahoo",
        providerId: METAL_SYMBOL[metal],
        symbol: "",
        name: input.name || metalNames[metal](),
        quoteCurrency: METAL_CURRENCY,
        manualPrice: null,
        details: { kind: "metal", metal, purity },
      };
      return { asset, op: await metalNumbers(asset, { ...base, amountCents, units: fineOunces(grams, purity), premiumCents }) };
    }
  }
}

/** Importe en la moneda base, o un error si no hay cambio. */
async function inBase(op: Pick<InvestmentOp, "amountCents" | "currency" | "date">, base: string): Promise<Pick<InvestmentOp, "baseCurrency" | "baseAmountCents">> {
  const baseAmountCents = await toBaseCents(op.amountCents, op.currency, base, op.date);
  if (baseAmountCents === null) throw cannotConvert(op.currency, base);
  return { baseCurrency: base, baseAmountCents };
}

export async function addProduct(userId: string, raw: ProductInput): Promise<{ assetId: string }> {
  const input = parseOrThrow(productSchema, raw);
  const [draft, base] = await Promise.all([draftOf(input), baseCurrencyOf(userId), assertCanAddAsset(userId, input.kind)]);
  const now = Date.now();
  const asset: Asset = { id: newId(), userId, logoUrl: null, createdAt: now, ...draft.asset };
  const op: InvestmentOp = { id: newId(), userId, assetId: asset.id, note: input.note || null, createdAt: now, ...draft.op, ...(await inBase(draft.op, base)) };
  // Activo nuevo con id aleatorio: contra lo guardado solo hay que volver a mirar el tope del plan.
  await locked(userId, async () => {
    await assertCanAddAsset(userId, input.kind);
    await kv.atomic([tables.assets.putOp(userId, asset), tables.investmentOps.putOp(userId, op)]);
  });
  return { assetId: asset.id };
}

// ───────────────────────── Operaciones ─────────────────────────

/** Cómo puede cerrarse cada tipo, además de vendiéndolo. */
const closingsOf = (details: AssetDetails | null | undefined): readonly OpClosing[] =>
  details?.kind === "option" ? ["expired", "exercised"] : isLoan(details) ? ["repaid", "defaulted"] : [];

const needQuantity = (message: string) => invalid("quantity", message);

/** Unidades, importe y precio de una operación, según lo que se pregunta en cada tipo. */
async function tradeNumbers(asset: Asset, input: Trade): Promise<OpNumbers> {
  const { side, date, feeCents } = input;
  const { details, quoteCurrency } = asset;
  const opening = side === openingSide(details);
  if (opening && input.closing) throw invalid("closing", tr("Eso solo vale para cerrar la posición.", "That only applies when closing the position."));
  if (input.closing && !closingsOf(details).includes(input.closing)) throw invalid("closing", tr("Este tipo de inversión no se cierra así.", "This type of investment isn’t closed that way."));
  const op = { side, date, feeCents, fxRate: 1, currency: quoteCurrency, closing: input.closing ?? null };
  const needAmount = () => invalid("amountCents", tr("Indica un importe.", "Enter an amount."));
  // Solo algo que ya no valía nada se cierra por cero.
  const checked = (amountCents: number) => {
    if (amountCents < 0) throw invalid("feeCents", tr("La comisión es mayor que el importe.", "The fee is greater than the amount."));
    if (opening && amountCents === 0) throw needAmount();
    return amountCents;
  };

  if (details?.kind === "option") {
    if (!input.quantity || !Number.isInteger(input.quantity)) throw needQuantity(tr("Los contratos van enteros.", "Contracts are whole numbers."));
    if (input.closing === "expired" && date < details.expiry) throw invalid("date", tr("Aún no había vencido ese día.", "It hadn’t expired by that date."));
    const units = input.quantity;
    // Vencer sin valor es cerrarla por cero, diga lo que diga el importe.
    if (input.closing === "expired") return numbers({ ...op, feeCents: 0, units, amountCents: 0 });
    if (input.amountCents === undefined && input.premium === undefined) throw needAmount();
    const amountCents = input.amountCents ?? optionCashCents({ side, contracts: units, multiplier: details.multiplier, premium: input.premium ?? 0, feeCents, currency: quoteCurrency });
    return numbers({ ...op, units, amountCents: checked(amountCents) });
  }
  if (input.amountCents === undefined) throw needAmount();
  const amountCents = checked(input.amountCents);
  if (details?.kind === "metal") {
    if (!input.quantity) throw needQuantity(tr("Indica el peso.", "Enter the weight."));
    return metalNumbers(asset, { ...op, currency: input.currency ?? quoteCurrency, amountCents, units: fineOunces(input.quantity, details.purity), premiumCents: opening ? input.premiumCents : null });
  }
  const gross = side === "buy" ? amountCents - feeCents : amountCents + feeCents;
  if (gross < 0) throw invalid("feeCents", tr("La comisión es mayor que el importe.", "The fee is greater than the amount."));
  if (isLoan(details)) return numbers({ ...op, amountCents, units: input.quantity ?? nominalOf(gross, quoteCurrency) });
  // Plan de pensiones: participaciones al valor liquidativo de ese día o, sin él, al último apuntado.
  const price = (details?.kind === "pension" && details.byUnits ? input.unitPrice : null) ?? asset.manualPrice ?? 0;
  const units = input.quantity ?? (price > 0 ? roundUnits(fromCents(gross, quoteCurrency) / price) : 0);
  if (units <= 0) throw invalid("unitPrice", tr("Indica el valor liquidativo.", "Enter the net asset value."));
  return numbers({ ...op, amountCents, units });
}

function nominalOf(grossCents: number, currency: string): number {
  if (grossCents <= 0) throw needQuantity(tr("Indica cuánto capital se cierra.", "Enter how much capital is being closed."));
  return fromCents(grossCents, currency);
}

/** Apunta (o corrige, con `opId`) una aportación o un cierre de un activo con campos propios. */
export async function saveTrade(userId: string, assetId: string, opId: string | null, raw: TradeInput): Promise<OperationView> {
  const input = parseOrThrow(tradeSchema, raw);
  const [asset, base] = await Promise.all([getOwnedAsset(userId, assetId), baseCurrencyOf(userId)]);
  if (!hasOwnTradeForm(asset)) throw new ApiError(400, tr("Este activo se apunta con sus compras y ventas.", "This asset is tracked through its buys and sells."));
  const priced = await tradeNumbers(asset, input);
  const converted = await inBase(priced, base);

  return locked(userId, async () => {
    const [current, all] = await Promise.all([tables.assets.get(userId, assetId), loadOps(userId)]);
    if (!current) throw notFoundAsset();
    const rows = opsOfAsset(all, assetId);
    const previous = opId ? rows.find((r) => r.id === opId) : undefined;
    if (opId && !previous) throw new ApiError(404, tr("No encontramos esa operación.", "We couldn’t find that transaction."));
    const row: InvestmentOp = { id: previous?.id ?? newId(), userId, assetId, createdAt: previous?.createdAt ?? Date.now(), ...priced, ...converted, note: input.note || null };
    assertValidSequence(current, previous ? rows.map((r) => (r.id === row.id ? row : r)) : [...rows, row]);
    await tables.investmentOps.put(userId, row);
    return toOperationView(row);
  });
}

// ───────────────────────── Condiciones y estado ─────────────────────────

/** Cambia el nombre, las condiciones y el estado de un crowdfunding o de una renta fija, y lo que se espera recuperar. */
export async function updateTerms(userId: string, assetId: string, raw: TermsInput): Promise<void> {
  const input = parseOrThrow(termsSchema, raw);
  await locked(userId, async () => {
    const [asset, all] = await Promise.all([tables.assets.get(userId, assetId), loadOps(userId)]);
    if (!asset) throw notFoundAsset();
    const { details } = asset;
    if (!isLoan(details)) throw new ApiError(400, tr("Este activo no tiene condiciones que cambiar.", "This asset has no terms to change."));
    const rows = opsOfAsset(all, assetId);
    if (input.maturityDate && rows.length > 0) assertAfter("maturityDate", input.maturityDate, rows[0].date);
    const units = openUnits(asset, rows);
    const manualPrice = input.currentValueCents == null || units <= 0 ? asset.manualPrice : fromCents(input.currentValueCents, asset.quoteCurrency) / units;
    await tables.assets.put(userId, { ...asset, name: input.name, manualPrice, details: nextTerms(details, input) });
  });
}

function nextTerms(details: LoanDetails, input: z.output<typeof termsSchema>): LoanDetails {
  const { annualRate, maturityDate, payout } = input;
  if (details.kind === "crowdfunding") {
    return { ...details, annualRate, maturityDate, payout, platform: input.platform || null, status: input.status ?? details.status };
  }
  return details.type === "bill" ? { ...details, maturityDate } : { ...details, annualRate, maturityDate, payout };
}
