/**
 * Ejemplo interactivo de la landing. Los precios son FIJOS e ilustrativos:
 * no son cotizaciones reales ni históricas y no se actualizan.
 */

export interface SampleAsset {
  id: string;
  name: string;
  nameEn: string;
  ticker: string;
  kind: string;
  /** Precio de compra de ejemplo, en céntimos de euro por unidad. */
  buyPriceCents: number;
  /** Precio "de hoy" de ejemplo, en céntimos de euro por unidad. */
  nowPriceCents: number;
  /** Evolución de ejemplo (índice relativo) para dibujar la curva. */
  path: readonly number[];
}

export const SAMPLE_ASSETS: readonly SampleAsset[] = [
  {
    id: "btc",
    name: "Bitcoin",
    nameEn: "Bitcoin",
    ticker: "BTC",
    kind: "Criptomoneda",
    buyPriceCents: 4_000_000,
    nowPriceCents: 7_400_000,
    path: [1, 0.94, 1.08, 1.21, 1.12, 1.35, 1.52, 1.44, 1.63, 1.71, 1.66, 1.85],
  },
  {
    id: "eth",
    name: "Ethereum",
    nameEn: "Ethereum",
    ticker: "ETH",
    kind: "Criptomoneda",
    buyPriceCents: 320_000,
    nowPriceCents: 288_000,
    path: [1, 1.07, 1.15, 0.98, 0.86, 0.92, 1.04, 0.95, 0.83, 0.88, 0.93, 0.9],
  },
  {
    id: "world",
    name: "ETF MSCI World",
    nameEn: "MSCI World ETF",
    ticker: "IWDA",
    kind: "ETF",
    buyPriceCents: 8_000,
    nowPriceCents: 9_120,
    path: [1, 1.02, 1.01, 1.04, 1.06, 1.05, 1.08, 1.1, 1.09, 1.12, 1.13, 1.14],
  },
] as const;

export interface HoldingResult {
  /** Unidades compradas (con decimales: las criptomonedas se fraccionan). */
  units: number;
  /** Valor actual en céntimos. */
  valueCents: number;
  /** Ganancia o pérdida en céntimos. */
  gainCents: number;
  /** Variación relativa: 0.85 = +85 %. */
  ratio: number;
}

/** Cuánto valdría hoy una inversión de `investedCents` en el activo de ejemplo. */
export function simulateHolding(investedCents: number, asset: Pick<SampleAsset, "buyPriceCents" | "nowPriceCents">): HoldingResult {
  if (!Number.isFinite(investedCents) || investedCents <= 0 || asset.buyPriceCents <= 0) {
    return { units: 0, valueCents: 0, gainCents: 0, ratio: 0 };
  }
  const units = investedCents / asset.buyPriceCents;
  const valueCents = Math.round(units * asset.nowPriceCents);
  return {
    units,
    valueCents,
    gainCents: valueCents - investedCents,
    ratio: asset.nowPriceCents / asset.buyPriceCents - 1,
  };
}

/** Formato de unidades: hasta 8 decimales para cripto, sin ceros sobrantes. */
export function formatUnits(units: number, ticker: string, locale: string = "es-ES"): string {
  const digits = units >= 100 ? 2 : units >= 1 ? 4 : 8;
  return `${new Intl.NumberFormat(locale, { maximumFractionDigits: digits, useGrouping: true }).format(units)} ${ticker}`;
}
