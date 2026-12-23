import { z } from "zod";
import type { ParsedReceipt } from "@/lib/db/schema/receipts";
import { addDays, isClockTime, isISODate, todayISO } from "@/lib/dates";
import { SUPPORTED_CURRENCIES } from "@/lib/money";
import { tr } from "@/server/i18n";

/** Esquema del resultado del analizador (lo que guarda `receipts.parsed`). */
export const parsedReceiptSchema = z.object({
  merchant: z.string().trim().max(120).nullable(),
  date: z
    .string()
    .refine(isISODate)
    .nullable(),
  time: z.string().refine(isClockTime).nullish(),
  totalCents: z.number().int().min(0).max(1_000_000_000_00).nullable(),
  taxCents: z.number().int().min(0).max(1_000_000_000_00).nullable(),
  currency: z
    .string()
    .regex(/^[A-Z]{3}$/)
    .nullable(),
  categoryId: z.string().max(64).nullable(),
  paymentMethod: z.enum(["card", "cash"]).nullable(),
  items: z
    .array(z.object({ description: z.string().max(120), amountCents: z.number().int().nullable() }))
    .max(80),
  confidence: z.number().min(0).max(1),
}) satisfies z.ZodType<ParsedReceipt>;

const CURRENCY_CODES: readonly string[] = SUPPORTED_CURRENCIES.map((c) => c.code);

/** Fecha más antigua que aceptamos para un ticket. */
export const MIN_RECEIPT_DATE = "2000-01-01";

/** Un ticket no puede ser de mañana en adelante (se deja un día de margen por la zona horaria del móvil). */
function isPlausibleReceiptDate(value: string): boolean {
  return isISODate(value) && value >= MIN_RECEIPT_DATE && value <= addDays(todayISO(), 1);
}

/** Campos que envía la pantalla de revisión al guardar el gasto. */
export const saveReceiptFieldsSchema = z.object({
  /** Identificador generado en el dispositivo para este escaneo: evita gastos duplicados por doble envío. */
  clientId: z
    .string()
    .regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, { error: () => tr("Identificador no válido.", "Invalid identifier.") })
    .transform((v) => v.toLowerCase())
    .optional(),
  amountCents: z
    .number({ error: () => tr("Introduce el importe del ticket.", "Enter the receipt amount.") })
    .int({ error: () => tr("El importe no es válido.", "The amount isn’t valid.") })
    .positive({ error: () => tr("El importe debe ser mayor que cero.", "The amount must be greater than zero.") })
    .max(1_000_000_000_00, { error: () => tr("El importe es demasiado grande.", "The amount is too large.") }),
  currency: z
    .string()
    .transform((v) => v.trim().toUpperCase())
    .refine((v) => CURRENCY_CODES.includes(v), { error: () => tr("Moneda no válida.", "Invalid currency.") })
    .default("EUR"),
  date: z
    .string()
    .refine(isISODate, { error: () => tr("La fecha no es válida.", "The date isn’t valid.") })
    .refine(isPlausibleReceiptDate, { error: () => tr(
      "La fecha no puede ser futura ni anterior al año 2000.",
      "The date can’t be in the future or before the year 2000.",
    ) }),
  time: z.string().refine(isClockTime, { error: () => tr("La hora no es válida.", "The time isn’t valid.") }).nullish(),
  categoryId: z.string().trim().min(1, { error: () => tr("Elige una categoría.", "Choose a category.") }).max(64),
  accountId: z.string().trim().max(64).nullish(),
  merchant: z.string().trim().max(120, { error: () => tr("Máximo 120 caracteres.", "No more than 120 characters.") }).nullish(),
  note: z.string().trim().max(500, { error: () => tr("Máximo 500 caracteres.", "No more than 500 characters.") }).nullish(),
  paymentMethod: z.enum(["card", "cash", "transfer", "bizum", "direct_debit", "other"]).nullish(),
  taxCents: z.number().int().min(0, { error: () => tr("El IVA no puede ser negativo.", "VAT can’t be negative.") }).max(1_000_000_000_00).nullish(),
  engine: z.enum(["tesseract", "claude", "manual"]).default("tesseract"),
  ocrText: z.string().max(20_000, { error: () => tr("El texto leído es demasiado largo.", "The scanned text is too long.") }).nullish(),
  /**
   * Lectura automática que se guarda como referencia. Si no cuadra con el esquema (p. ej. una
   * cifra absurda del OCR) se descarta en vez de impedir guardar el gasto que la persona revisó.
   */
  parsed: parsedReceiptSchema.nullish().catch(null),
});

export type SaveReceiptFields = z.input<typeof saveReceiptFieldsSchema>;
