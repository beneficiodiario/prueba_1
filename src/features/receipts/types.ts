import type { PaymentMethod } from "@/lib/db/schema";
import type { OcrEngine } from "@/lib/db/schema/receipts";
import type { SettledReceipt } from "./currency";
import type { Certainty } from "./parser";

/** Categoría serializable que la página pasa al cliente. */
export interface CategoryOption {
  id: string;
  name: string;
  icon: string;
  color: string;
}

/** Valores editables en la pantalla de revisión. */
export interface ReviewValues {
  amountCents: number | null;
  currency: string;
  merchant: string;
  date: string;
  /** "HH:MM", o "" si no se sabe. */
  time: string;
  categoryId: string;
  accountId: string | null;
  paymentMethod: PaymentMethod | null;
  taxCents: number | null;
  note: string;
}

export interface ReviewCertainty {
  total: Certainty;
  date: Certainty;
  merchant: Certainty;
  category: Certainty;
}

/** Lo que se sabe del ticket tras leerlo (OCR en el dispositivo o IA). */
export interface ScanData {
  engine: OcrEngine;
  ocrText: string;
  parsed: SettledReceipt;
  certainty: ReviewCertainty;
  storeBlob: Blob;
  previewUrl: string;
  /** Id de este escaneo: el servidor lo usa para no crear dos gastos si el envío se repite. */
  clientId?: string;
}
