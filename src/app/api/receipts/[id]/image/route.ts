import { getReceiptImage } from "@/features/receipts/server/service";
import { ApiError, handleApi } from "@/server/api";
import { tr } from "@/server/i18n";
import { assertRateLimit } from "@/server/rate-limit";
import { requireApiUser } from "@/server/session";

export const runtime = "nodejs";

/**
 * Foto del ticket: solo para su propietario (404 en cualquier otro caso). Una orden a Redis.
 * La foto de un ticket nunca cambia (id único): el navegador la guarda en caché privada una
 * hora, así el historial no la vuelve a pedir en cada visita, pero tras borrar el ticket (o
 * cerrar sesión en un equipo compartido) no se queda guardada durante semanas.
 */
export const GET = handleApi(async (_request: Request, ctx: { params: Promise<{ id: string }> }) => {
  const user = await requireApiUser();
  // Tope holgado en memoria (sin coste en Redis) contra bucles que pidan fotos sin parar.
  await assertRateLimit(`receipts:image:${user.id}`, { limit: 300, windowMs: 60_000, shared: false });
  const { id } = await ctx.params;
  const image = await getReceiptImage(user.id, id);
  if (!image) throw new ApiError(404, tr("No encontramos ese ticket.", "We couldn’t find that receipt."));
  return new Response(new Uint8Array(image), {
    headers: {
      "Content-Type": "image/jpeg",
      "Content-Length": String(image.length),
      "Cache-Control": "private, max-age=3600",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": 'inline; filename="ticket.jpg"',
      "Cross-Origin-Resource-Policy": "same-origin",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
});
