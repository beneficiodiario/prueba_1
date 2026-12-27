/** Los tipos con campos propios: planes, crowdfunding, opciones, metales y renta fija. Puro (servidor y cliente). */

import type { AssetDetails, AssetKind, Metal, OpSide } from "@/lib/db/schema/investments";
import { fromCents, toCents } from "@/lib/money";
import { roundUnits } from "./calc";

/** Los que no salen del buscador: tienen su propio formulario. */
export const PRODUCT_KINDS = ["pension", "crowdfunding", "fixed", "option", "metal"] as const satisfies readonly AssetKind[];
export type ProductKind = (typeof PRODUCT_KINDS)[number];

export type LoanDetails = Extract<AssetDetails, { kind: "crowdfunding" | "fixed" }>;
export type OptionDetails = Extract<AssetDetails, { kind: "option" }>;
export type MetalDetails = Extract<AssetDetails, { kind: "metal" }>;

/** Tipos que pagan dividendos o intereses en dinero. */
const PAYING_KINDS: readonly AssetKind[] = ["stock", "etf", "fund", "custom", "crowdfunding", "fixed"];
export const paysIncome = (kind: AssetKind): boolean => PAYING_KINDS.includes(kind);

export const isLoan = (details: AssetDetails | null | undefined): details is LoanDetails => details?.kind === "crowdfunding" || details?.kind === "fixed";

/** Si sus unidades dicen algo. En lo que se presta son dinero, y en un plan sin valor liquidativo, un reparto interno. */
export const countsUnits = (details: AssetDetails | null | undefined): boolean => !isLoan(details) && !(details?.kind === "pension" && !details.byUnits);

/** Una opción vendida: se abre vendiendo y se cierra comprando. */
export const isShort = (details: AssetDetails | null | undefined): boolean => details?.kind === "option" && details.position === "short";

/** Lado de la operación que abre la posición. */
export const openingSide = (details: AssetDetails | null | undefined): OpSide => (isShort(details) ? "sell" : "buy");

/** Se apunta con el formulario de estos tipos, y no con el de comprar y vender al precio de mercado. */
export const hasOwnTradeForm = (asset: { details?: AssetDetails | null }): boolean => Boolean(asset.details);

// ───────────────────────── Metales ─────────────────────────

export const TROY_OUNCE_GRAMS = 31.1034768;

/** Símbolo de cada metal: el mismo precio que ya tienen las materias primas, en dólares por onza troy. */
export const METAL_SYMBOL: Record<Metal, string> = { gold: "GC=F", silver: "SI=F", platinum: "PL=F" };
export const METAL_CURRENCY = "USD";

/** Onzas troy de metal puro que hay en un peso bruto. */
export const fineOunces = (grams: number, purity: number): number => roundUnits((grams * purity) / TROY_OUNCE_GRAMS);
/** Peso bruto en gramos de esas onzas de metal puro. */
export const grossGrams = (ounces: number, purity: number): number => roundUnits((ounces * TROY_OUNCE_GRAMS) / purity);

// ───────────────────────── Opciones ─────────────────────────

/** Dinero que se paga (compra, con comisión) o se cobra (venta, ya sin ella) por unos contratos. Puede salir negativo. */
export function optionCashCents(input: { side: OpSide; contracts: number; multiplier: number; premium: number; feeCents: number; currency: string }): number {
  const gross = toCents(input.contracts * input.multiplier * input.premium, input.currency);
  return input.side === "buy" ? gross + input.feeCents : gross - input.feeCents;
}

/** "AAPL call 200". */
export const optionName = (d: Pick<OptionDetails, "underlying" | "type" | "strike">, locale: string): string =>
  `${d.underlying} ${d.type} ${new Intl.NumberFormat(locale, { maximumFractionDigits: 4 }).format(d.strike)}`;

/** Lo que cuesta quedarse (o entregar) el subyacente si se ejerce. */
export const exerciseCents = (d: Pick<OptionDetails, "strike" | "multiplier">, contracts: number, currency: string): number =>
  toCents(contracts * d.multiplier * d.strike, currency);

// ───────────────────────── Precio por unidad de una operación ─────────────────────────

/** Precio por unidad, sin comisiones y en la moneda del activo, de una operación de la que se sabe el importe. */
export function impliedUnitPrice(op: { side: OpSide; amountCents: number; feeCents: number; currency: string; units: number; fxRate: number }): number {
  const gross = op.side === "buy" ? op.amountCents - op.feeCents : op.amountCents + op.feeCents;
  return (fromCents(gross, op.currency) * op.fxRate) / op.units;
}
