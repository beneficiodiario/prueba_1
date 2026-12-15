import { z } from "zod";
import { tr } from "@/server/i18n";
import { extractAccessCode } from "@/features/auth/outbox";
import { ApiError, handleApi, parseOrThrow, readJsonBody } from "@/server/api";
import { emailHash, isDemoOutboxEnabled, readDemoOutbox } from "@/server/mailer";
import { assertRateLimit } from "@/server/rate-limit";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" } as const;

const bodySchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.email({ error: () => tr("Escribe un correo electrónico válido.", "Enter a valid email address.") }).max(254)),
});

/** IP del cliente solo para el límite de uso (en modo demo, que es local, no hace falta más precisión). */
function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || request.headers.get("x-real-ip")?.trim() || "local";
}

const readOutbox = handleApi(async (request: Request) => {
  await assertRateLimit(`outbox:${clientIp(request)}`, { limit: 20, windowMs: 60_000 });
  const { email } = parseOrThrow(bodySchema, await readJsonBody(request, { maxBytes: 1024 }));
  // También por correo (la IP se puede falsificar con X-Forwarded-For). Clave con la huella, no la dirección.
  await assertRateLimit(`outbox:e:${emailHash(email)}`, { limit: 10, windowMs: 60_000 });

  const code = extractAccessCode(await readDemoOutbox(email));
  if (!code) throw new ApiError(404, tr("Aún no hay ningún código para este correo. Pide uno con «Enviar código».", "There's no code for this email yet. Request one with “Send code”."));
  return Response.json({ code }, { headers: NO_STORE });
});

/** Respuesta cuando el modo demo está apagado: 404 sin cuerpo, como si la ruta no existiera. */
const notFound = () => new Response(null, { status: 404, headers: NO_STORE });

/**
 * Modo demo (desarrollo sin correo): devuelve el último código de acceso "enviado" a un correo
 * para poder entrar desde la propia pantalla.
 *   POST /api/dev/outbox  { "email": "ana@example.com" }  →  { "code": "123456" }
 *
 * El correo viaja en el cuerpo, no en la dirección: así no queda en el historial ni en los
 * registros de acceso. Fuera del modo demo responde 404 sin cuerpo a cualquier método, como
 * si la ruta no existiera; el modo demo nunca se activa en Vercel ni en un servidor público
 * (ver `isDemoOutboxEnabled`). El código nunca se escribe en los registros.
 */
export function POST(request: Request, ctx: unknown): Response | Promise<Response> {
  if (!isDemoOutboxEnabled()) return notFound();
  return readOutbox(request, ctx);
}

/** Cualquier otro método: 404 con el modo apagado (indistinguible); 405 con él encendido. */
function otherMethod(): Response {
  if (!isDemoOutboxEnabled()) return notFound();
  return new Response(null, { status: 405, headers: { ...NO_STORE, Allow: "POST" } });
}

export {
  otherMethod as GET,
  otherMethod as HEAD,
  otherMethod as PUT,
  otherMethod as PATCH,
  otherMethod as DELETE,
  otherMethod as OPTIONS,
};
