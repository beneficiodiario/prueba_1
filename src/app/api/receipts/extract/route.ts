import { extractReceiptWithAi, isAiOcrConfigured } from "@/features/receipts/server/ai";
import { normalizeReceiptImage } from "@/features/receipts/server/image";
import { readReceiptUpload } from "@/features/receipts/server/upload";
import { todayISO } from "@/lib/dates";
import { ApiError, handleApi } from "@/server/api";
import { tr } from "@/server/i18n";
import { assertRateLimit } from "@/server/rate-limit";
import { requireApiUser } from "@/server/session";
import { getUserSettings } from "@/server/settings";

export const runtime = "nodejs";
/** Re-codificar la foto + llamada a la IA (hasta ~27 s con reintento). */
export const maxDuration = 60;

/**
 * Extracción con IA (opcional). Requiere ANTHROPIC_API_KEY en el servidor y el
 * consentimiento expreso del usuario. La foto se re-codifica (sin EXIF/GPS) antes de enviarla.
 * Responde { parsed: ParsedReceipt | null }: si la IA falla, el cliente sigue con el OCR local.
 */
export const POST = handleApi(async (request: Request) => {
  const user = await requireApiUser();
  if (!isAiOcrConfigured()) throw new ApiError(404, tr("La lectura con IA no está disponible.", "AI reading isn’t available."));
  const settings = await getUserSettings(user.id);
  if (!settings.aiOcrConsent) throw new ApiError(403, tr("Antes tienes que aceptar el uso de la IA para leer tickets.", "You need to accept the use of AI to read receipts first."));
  // Control de coste: por hora y por día para cada persona, y un tope global por hora.
  // En Redis (compartidos entre instancias): 3 órdenes, frente al coste de una llamada a la IA.
  await assertRateLimit(`receipts:ai:${user.id}`, { limit: 20, windowMs: 60 * 60_000 });
  await assertRateLimit(`receipts:ai:day:${user.id}`, { limit: 60, windowMs: 24 * 60 * 60_000 });
  await assertRateLimit("receipts:ai:global", { limit: 600, windowMs: 60 * 60_000 });
  const { image } = await readReceiptUpload(request);
  const normalized = await normalizeReceiptImage(image);
  const parsed = await extractReceiptWithAi(normalized.data, { today: todayISO() });
  return { parsed };
});
