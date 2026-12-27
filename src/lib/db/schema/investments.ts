export type AssetKind = "crypto" | "stock" | "etf" | "fund" | "commodity" | "custom" | "pension" | "crowdfunding" | "option" | "metal" | "fixed";
export type PriceProvider = "coingecko" | "yahoo" | "manual";
export type OpSide = "buy" | "sell";

/** Cada cuánto paga intereses: al vencimiento o cada tantos meses. */
export type Payout = "maturity" | "month" | "quarter" | "half" | "year";

/** Condiciones de lo que se presta y se devuelve. Lo que no se sepa queda en null. */
export interface LoanTerms {
  /** Interés anual previsto en tanto por uno (0,035 = 3,5 %). */
  annualRate: number | null;
  /** Fecha civil "YYYY-MM-DD". */
  maturityDate: string | null;
  payout: Payout;
}

/** Al día, con retraso o en impago. Devuelto es no tener ya unidades. */
export type LoanStatus = "active" | "late" | "default";
export type Metal = "gold" | "silver" | "platinum";

/**
 * Lo propio de cada tipo. En los préstamos y en la renta fija, una unidad es 1 de nominal en
 * `quoteCurrency`; en las opciones, un contrato; en los metales, una onza troy de metal puro.
 */
export type AssetDetails =
  | (LoanTerms & { kind: "crowdfunding"; type: "property" | "loan"; platform: string | null; status: LoanStatus })
  | (LoanTerms & { kind: "fixed"; type: "deposit" | "bill" | "bond" })
  | {
      kind: "option";
      /** Lo que se puede comprar o vender al ejercerla ("AAPL", "IBEX 35"…). */
      underlying: string;
      type: "call" | "put";
      /** "short": vendida. Es una obligación: su valor resta. */
      position: "long" | "short";
      strike: number;
      expiry: string;
      /** Unidades del subyacente por contrato. */
      multiplier: number;
    }
  /** Pureza en tanto por uno (0,9999). */
  | { kind: "metal"; metal: Metal; purity: number }
  /** Plan apuntado a mano: por participaciones y valor liquidativo, o solo por lo que vale en total. */
  | { kind: "pension"; byUnits: boolean };

/** Cómo se cerró una posición, si no fue una venta o recompra normal. */
export type OpClosing = "expired" | "exercised" | "repaid" | "defaulted";

/**
 * Activo en cartera (Bitcoin, un ETF, una acción…). Uno por usuario y activo
 * (único por `provider` + `providerId`, salvo los metales: cada pieza es uno); las
 * aportaciones y ventas son `InvestmentOp`.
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
  /** Solo en los tipos que tienen campos propios. */
  details?: AssetDetails | null;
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
  /** Dinero invertido (buy) o recibido (sell), en céntimos de `currency`. 0 solo al cerrar algo que ya no valía nada. */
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
  closing?: OpClosing | null;
  /** Metales: lo pagado por encima del metal, en céntimos de `currency`. null si no se sabe. */
  premiumCents?: number | null;
  createdAt: number;
}
