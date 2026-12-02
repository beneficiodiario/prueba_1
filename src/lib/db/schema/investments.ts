export type AssetKind = "crypto" | "stock" | "etf" | "fund" | "commodity" | "custom";
export type PriceProvider = "coingecko" | "yahoo" | "manual";
export type OpSide = "buy" | "sell";

/**
 * Activo en cartera (Bitcoin, un ETF, una acción…). Uno por usuario y activo
 * (único por `provider` + `providerId`); las aportaciones y ventas son `InvestmentOp`.
 */
export interface Asset {
  id: string;
  userId: string;
  kind: AssetKind;
  /** De dónde sale el precio en tiempo real. */
  provider: PriceProvider;
  /** Identificador en el proveedor: id de CoinGecko ("bitcoin") o símbolo de Yahoo ("VWCE.DE"). */
  providerId: string;
  symbol: string;
  name: string;
  /** Moneda en la que cotiza el activo (USD, EUR…). */
  quoteCurrency: string;
  /** Precio unitario fijado a mano (solo provider = "manual"), en quoteCurrency. */
  manualPrice: number | null;
  logoUrl: string | null;
  createdAt: number;
}

/**
 * Operación sobre un activo: aportación (buy) o venta (sell).
 * El usuario introduce el importe y la fecha; las unidades se calculan con el
 * precio histórico de ese día: units = (amount → quoteCurrency) / unitPrice.
 */
export interface InvestmentOp {
  id: string;
  userId: string;
  assetId: string;
  side: OpSide;
  /** Fecha civil "YYYY-MM-DD". */
  date: string;
  /** Dinero invertido (buy) o recibido (sell), en céntimos de `currency`. Positivo. */
  amountCents: number;
  currency: string;
  /** Unidades del activo compradas o vendidas. Positivo. */
  units: number;
  /** Precio unitario en la fecha, en la moneda de cotización del activo. */
  unitPrice: number;
  /** Cuántas unidades de quoteCurrency vale 1 unidad de `currency` en la fecha. */
  fxRate: number;
  feeCents: number;
  /**
   * Importe convertido a la moneda base del usuario con el tipo de cambio del día
   * de la operación (para que el coste histórico no dependa de consultas posteriores).
   */
  baseCurrency: string | null;
  baseAmountCents: number | null;
  note: string | null;
  createdAt: number;
}
