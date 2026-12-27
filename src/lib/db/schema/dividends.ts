/** Dividendo o interés cobrado de un activo (`src/features/investments/dividends`). */
export interface DividendPayment {
  id: string;
  userId: string;
  assetId: string;
  /** Fecha civil "YYYY-MM-DD" del cobro. */
  date: string;
  /** Importe antes de retenciones, en céntimos de `currency`. */
  grossCents: number;
  currency: string;
  createdAt: number;
  updatedAt: number;
}
