import { getPublicAvatar } from "@/features/profile/server/service";
import { ApiError, handleApi } from "@/server/api";
import { tr } from "@/server/i18n";

export const runtime = "nodejs";

/**
 * Foto de un perfil PÚBLICO; 404 si no existe, es privado o no tiene foto, sin distinguir.
 * Coste: 2 órdenes a Redis, o ninguna si está en la caché en memoria de 45 s (ver
 * `getPublicAvatar`). El límite por IP lo pone `src/proxy.ts` (en memoria, sin coste).
 * Caché pública corta (5 min): al quitar la foto o hacer privado el perfil deja de verse en
 * unos minutos. Se puede cargar desde otros orígenes (vistas previas de redes sociales).
 */
export const GET = handleApi(async (request: Request, ctx: { params: Promise<{ handle: string }> }) => {
  const { handle } = await ctx.params;
  const v = Number(new URL(request.url).searchParams.get("v"));
  const image = await getPublicAvatar(String(handle ?? "").slice(0, 64), Number.isSafeInteger(v) && v > 0 ? v : null);
  if (!image) throw new ApiError(404, tr("No encontrado.", "Not found."));
  return new Response(new Uint8Array(image), {
    headers: {
      "Content-Type": "image/webp",
      "Content-Length": String(image.length),
      "Cache-Control": "public, max-age=300, s-maxage=300",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": 'inline; filename="perfil.webp"',
      "Cross-Origin-Resource-Policy": "cross-origin",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
});
