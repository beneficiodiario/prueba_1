import "server-only";
import { ApiError } from "@/server/api";
import { MAX_RECEIPT_BYTES, TOO_BIG_MESSAGE } from "./image";

/**
 * Foto (≤ 4 MB) + margen para los campos del formulario y las cabeceras multipart.
 * Queda por debajo de los 4,5 MB que Vercel admite como cuerpo de una petición.
 */
export const MAX_BODY_BYTES = MAX_RECEIPT_BYTES + 256 * 1024;

const TOO_BIG = TOO_BIG_MESSAGE;

export interface ReceiptUpload {
  image: Uint8Array;
  /** Campo "fields" (JSON) si se envió. */
  fields: unknown;
}

/**
 * Lee el cuerpo entero SIN pasar de `limit` bytes: corta en cuanto se supera, aunque
 * `Content-Length` mienta o falte (envío por trozos). Así nadie puede hacernos
 * guardar en memoria cientos de MB antes de rechazar la petición.
 */
async function readBodyLimited(request: Request, limit: number): Promise<Uint8Array<ArrayBuffer>> {
  const body = request.body;
  if (!body) return new Uint8Array(new ArrayBuffer(0));
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > limit) {
        await reader.cancel().catch(() => undefined);
        throw new ApiError(413, TOO_BIG);
      }
      chunks.push(value);
    }
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(400, "No hemos podido leer el envío. Inténtalo de nuevo.");
  }
  const out = new Uint8Array(new ArrayBuffer(total));
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

/** Lee una petición multipart con la foto ("image") y, opcionalmente, los datos ("fields" en JSON). */
export async function readReceiptUpload(request: Request): Promise<ReceiptUpload> {
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) throw new ApiError(413, TOO_BIG);
  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().startsWith("multipart/form-data")) {
    throw new ApiError(415, "Envía la foto como formulario.");
  }
  const raw = await readBodyLimited(request, MAX_BODY_BYTES);
  let form: FormData;
  try {
    form = await new Response(raw, { headers: { "content-type": contentType } }).formData();
  } catch {
    throw new ApiError(400, "No hemos podido leer el envío. Inténtalo de nuevo.");
  }
  const file = form.get("image");
  if (!file || typeof file === "string") throw new ApiError(400, "No hemos recibido ninguna foto.");
  if (file.size > MAX_RECEIPT_BYTES) throw new ApiError(413, TOO_BIG);
  const image = new Uint8Array(await file.arrayBuffer());

  let fields: unknown = undefined;
  const rawFields = form.get("fields");
  if (typeof rawFields === "string" && rawFields.length > 0) {
    if (rawFields.length > 64 * 1024) throw new ApiError(413, "Los datos del ticket son demasiado largos.");
    try {
      fields = JSON.parse(rawFields);
    } catch {
      throw new ApiError(400, "Los datos del ticket no son válidos.");
    }
  }
  return { image, fields };
}
