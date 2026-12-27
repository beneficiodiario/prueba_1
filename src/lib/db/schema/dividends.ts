/** Dividendo o interés cobrado de un activo (`src/features/investments/dividends`). */
export interface DividendPayment {
  id: string;
  userId: string;
  assetId: string;
  type: "dividend" | "interest";
  /** Fecha civil "YYYY-MM-DD" del cobro. */
  date: string;
  /** Importe antes de retenciones, en céntimos de `currency`. El neto es esto menos las dos retenciones. */
  grossCents: number;
  /** Retenido en el país de origen. */
  originTaxCents: number;
  /** Retenido en España. */
  spainTaxCents: number;
  currency: string;
  /** Moneda base al apuntarlo y su cambio ese día (unidades de la base por 1 de `currency`). */
  baseCurrency: string;
  baseRate: number;
  /** Cuenta a la que llegó, y el ingreso que se creó en ella. */
  accountId: string | null;
  transactionId: string | null;
  /** Lo que entró en la cuenta, en céntimos de la moneda de la cuenta. null sin cuenta. */
  receivedCents: number | null;
  note: string | null;
  createdAt: number;
  updatedAt: number;
}
