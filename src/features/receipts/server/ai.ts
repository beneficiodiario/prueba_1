import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import type { ParsedReceipt } from "@/lib/db/schema/receipts";
import { DEFAULT_CATEGORIES } from "@/lib/categories";
import { EXPENSE_CATEGORY_IDS, sanitizeAiReceipt } from "../ai-sanitize";

/**
 * Extracción con IA (opcional): solo si el servidor tiene ANTHROPIC_API_KEY y el
 * usuario ha dado su consentimiento expreso. Se envía únicamente la foto ya
 * re-codificada y sin metadatos. Nunca se registra su contenido.
 */

/** Modelo rápido y económico con visión. Se puede cambiar con RECEIPTS_AI_MODEL. */
const DEFAULT_MODEL = "claude-haiku-5-5";
const TIMEOUT_MS = 25_000;

export function isAiOcrConfigured(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY?.trim());
}

const outputSchema = z.object({
  merchant: z.string().nullable(),
  date: z.string().nullable(),
  time: z.string().nullable(),
  total: z.number().nullable(),
  tax: z.number().nullable(),
  currency: z.string().nullable(),
  category: z.enum(EXPENSE_CATEGORY_IDS as [string, ...string[]]).nullable(),
  payment_method: z.enum(["card", "cash"]).nullable(),
  items: z.array(z.object({ description: z.string(), amount: z.number().nullable() })),
});

const CATEGORY_GUIDE = DEFAULT_CATEGORIES.filter((c) => c.kind === "expense")
  .map((c) => `${c.id} (${c.name})`)
  .join(", ");

const SYSTEM_PROMPT = `Extraes los datos de la foto de un ticket o factura simplificada, normalmente español, para registrar un gasto.
- merchant: nombre comercial del establecimiento (no la razón social con S.L./S.A. si hay un nombre comercial visible).
- date: fecha de la compra en formato YYYY-MM-DD. En España el día va primero (12/03/26 es 12 de marzo de 2026).
- time: hora de la compra en formato HH:MM de 24 horas. Si hay entrada y salida, o apertura y cierre, la última. No uses el horario del establecimiento.
- total: importe final pagado, con decimales (12.50). Si hay propina incluida en el cobro, usa el total cobrado. No uses subtotal, base imponible, entregado ni cambio.
- tax: suma de las cuotas de IVA, si aparecen.
- currency: código ISO 4217 de la moneda, si el ticket la escribe o queda clara por el país. Si solo lleva "$" o "¥" y no se sabe de qué país es, ese símbolo. null si no lo dice.
- category: la que mejor encaje entre: ${CATEGORY_GUIDE}.
- payment_method: card (tarjeta, VISA, contactless…) o cash (efectivo); null si no consta.
- items: líneas de producto con su importe (máximo 40).
Usa null para cualquier dato que no se lea con claridad; no lo inventes. Si la imagen no es un ticket, devuelve todo a null y items vacío.`;

let client: Anthropic | null = null;
function getClient(): Anthropic {
  client ??= new Anthropic({ timeout: TIMEOUT_MS, maxRetries: 1 });
  return client;
}

/**
 * Devuelve los datos del ticket o null si la IA no está disponible o falla
 * (el cliente usa entonces el resultado del OCR en el dispositivo).
 */
export async function extractReceiptWithAi(jpeg: Buffer, opts: { today?: string } = {}): Promise<ParsedReceipt | null> {
  if (!isAiOcrConfigured()) return null;
  try {
    const response = await getClient().messages.parse(
      {
        model: process.env.RECEIPTS_AI_MODEL?.trim() || DEFAULT_MODEL,
        max_tokens: 3000,
        output_config: { effort: "low", format: zodOutputFormat(outputSchema) },
        system: SYSTEM_PROMPT,
        messages: [
          {
            role: "user",
            content: [
              { type: "image", source: { type: "base64", media_type: "image/jpeg", data: jpeg.toString("base64") } },
              { type: "text", text: `Hoy es ${opts.today ?? new Date().toISOString().slice(0, 10)}. Extrae los datos de este ticket.` },
            ],
          },
        ],
      },
      { signal: AbortSignal.timeout(TIMEOUT_MS + 2_000) },
    );
    if (response.stop_reason === "refusal" || response.stop_reason === "max_tokens") return null;
    const output = response.parsed_output;
    if (!output) return null;
    return sanitizeAiReceipt(output, opts);
  } catch (error) {
    // Solo el tipo de error: nunca el contenido del ticket.
    if (error instanceof Anthropic.APIError) {
      console.warn("[receipts.ai] fallo de la API", error.status ?? "sin estado");
    } else {
      console.warn("[receipts.ai] fallo", error instanceof Error ? error.name : "desconocido");
    }
    return null;
  }
}
