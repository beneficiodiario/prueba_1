/** Tipos serializables de inversiones (compartidos entre servidor y cliente). */

import type { AssetDetails, AssetKind, OpClosing, OpSide, PriceProvider } from "@/lib/db/schema/investments";
import type { Lang } from "@/lib/i18n";
import { routes } from "@/lib/site";
import type { AllocationSlice, PortfolioTotals, ValuePoint } from "./calc";

export type { AllocationSlice, PortfolioTotals, ValuePoint };

/** Dividendos e intereses cobrados. */
export const INCOME_PATH = `${routes.investments}/cobros`;

export interface PositionView {
  assetId: string;
  name: string;
  symbol: string;
  kind: AssetKind;
  provider: PriceProvider;
  providerId: string;
  logoUrl: string | null;
  /** Moneda de cotización del activo. */
  quoteCurrency: string;
  /** Campos propios de su tipo; null en los que no tienen. */
  details: AssetDetails | null;
  /** En negativo, una opción vendida (contratos que se deben). */
  units: number;
  /** Precio medio de compra (quote) de las unidades en cartera. */
  avgPrice: number | null;
  /** Precio actual (quote). */
  price: number | null;
  change24h: number | null;
  /** Coste de las unidades en cartera (base, céntimos). En negativo en una opción vendida: es la prima cobrada. */
  investedCents: number;
  /** Todo lo puesto para abrir la posición, también lo ya cerrado: sobre esto va la rentabilidad total. */
  openedCents: number;
  valueCents: number;
  pnlCents: number;
  pnlRatio: number | null;
  realizedCents: number;
  dayChangeCents: number | null;
  /** Peso en la cartera (0–1). */
  weight: number;
  stale: boolean;
  priceAsOf: number | null;
  opsCount: number;
  firstDate: string | null;
  /** Precios recientes (≈30 días) para la mini gráfica. */
  sparkline: number[];
}

export interface Portfolio {
  baseCurrency: string;
  positions: PositionView[];
  totals: PortfolioTotals;
  byAsset: AllocationSlice[];
  byKind: AllocationSlice[];
  asOf: number;
  stale: boolean;
}

export interface PortfolioSummary {
  valueCents: number;
  investedCents: number;
  pnlCents: number;
  pnlRatio: number | null;
  dayChangeCents: number | null;
  positions: PositionView[];
  asOf: number;
  stale: boolean;
}

export interface OperationView {
  id: string;
  side: OpSide;
  date: string;
  amountCents: number;
  currency: string;
  units: number;
  unitPrice: number;
  fxRate: number;
  feeCents: number;
  note: string | null;
  closing: OpClosing | null;
  premiumCents: number | null;
}

export type ChartRange = "1M" | "3M" | "6M" | "1Y" | "MAX";

export interface SeriesResponse {
  baseCurrency: string;
  points: ValuePoint[];
  /** Solo para un activo: precios (quote) del rango. */
  prices?: { date: string; price: number }[];
  priceCurrency?: string;
  stale: boolean;
}

/** Respuesta de /api/market/price. */
export interface PricePreview {
  /** Fecha real del precio. */
  date: string;
  unitPrice: number;
  priceCurrency: string;
  /** Moneda del importe y tipo (quote por 1 de esa moneda). */
  currency: string;
  fxRate: number | null;
  units: number | null;
  /** Importe pagado (céntimos de `currency`); calculado si se dieron unidades. */
  amountCents: number | null;
  /** Precio actual y valor hoy de esas unidades (en `currency`). */
  currentPrice: number | null;
  currentValueCents: number | null;
  changeRatio: number | null;
}

export const KIND_LABELS: Record<AssetKind, string> = {
  crypto: "Cripto",
  stock: "Acciones",
  etf: "ETF",
  fund: "Fondos",
  commodity: "Materias primas",
  pension: "Planes de pensiones",
  crowdfunding: "Crowdfunding",
  fixed: "Depósitos y bonos",
  option: "Opciones",
  metal: "Metales físicos",
  custom: "Otros",
};

/** Todos los tipos, en el orden en que se enseñan. */
export const ASSET_KINDS = Object.keys(KIND_LABELS) as AssetKind[];

const KIND_LABELS_EN: Record<AssetKind, string> = {
  crypto: "Crypto",
  stock: "Stocks",
  etf: "ETFs",
  fund: "Funds",
  commodity: "Commodities",
  pension: "Pension plans",
  crowdfunding: "Crowdfunding",
  fixed: "Deposits and bonds",
  option: "Options",
  metal: "Physical metals",
  custom: "Other",
};

/** Nombre del tipo de activo en el idioma activo. */
export function kindLabel(kind: AssetKind, lang: Lang): string {
  return (lang === "en" ? KIND_LABELS_EN : KIND_LABELS)[kind];
}
