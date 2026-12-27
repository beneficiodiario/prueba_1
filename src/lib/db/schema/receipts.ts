export type ReceiptStatus = "pending" | "parsed" | "confirmed" | "failed";
export type OcrEngine = "tesseract" | "claude" | "manual";

/** Datos extraídos de un ticket (resultado del OCR + analizador). */
export interface ParsedReceipt {
  merchant: string | null;
  /** "YYYY-MM-DD" */
  date: string | null;
  /** "HH:MM". Falta en los tickets anteriores a guardarla. */
  time?: string | null;
  totalCents: number | null;
  taxCents: number | null;
  /** Código ISO. Recién leído puede ser un símbolo que comparten varias monedas ("$", "¥"): lo resuelve `settleCurrency`. */
  currency: string | null;
  /** Slug de categoría sugerida. */
  categoryId: string | null;
  paymentMethod: "card" | "cash" | null;
  /** Líneas de producto detectadas (opcional). */
  items: { description: string; amountCents: number | null }[];
  /** Confianza global 0–1. */
  confidence: number;
}

/** Ticket fotografiado. La imagen se guarda aparte (`storageKey`), nunca dentro de la fila. */
export interface Receipt {
  id: string;
  userId: string;
  /** Clave de la imagen en el almacén de ficheros ("<userId>/<id>.jpg"). */
  storageKey: string;
  mime: string;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  engine: OcrEngine;
  ocrText: string | null;
  parsed: ParsedReceipt | null;
  status: ReceiptStatus;
  /** Movimiento creado a partir de este ticket. */
  transactionId: string | null;
  createdAt: number;
}
