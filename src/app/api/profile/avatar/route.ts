import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { avatarUploadsPerIpDay } from "@/features/profile/server/avatar";
import { getAvatar, setAvatar } from "@/features/profile/server/service";
import { readReceiptUpload } from "@/features/receipts/server/upload";
import { clientIpFrom } from "@/lib/client-ip";
import { routes } from "@/lib/site";
import { ApiError, handleApi } from "@/server/api";
import { tr } from "@/server/i18n";
import { assertRateLimit, rateLimit } from "@/server/rate-limit";
import { requireApiUser } from "@/server/session";

export const runtime = "nodejs";
export const maxDuration = 30;

/**
 * Foto de perfil propia (una orden a Redis). La URL lleva `?v=<versión>`: al subir otra cambia,
 * así que puede ir en caché privada; tras quitarla, la interfaz deja de pedirla.
 */
export const GET = handleApi(async () => {
  const user = await requireApiUser();
  await assertRateLimit(`profile:avatar:get:${user.id}`, { limit: 300, windowMs: 60_000, shared: false });
  const image = await getAvatar(user.id);
  if (!image) throw new ApiError(404, tr("No tienes foto de perfil.", "You don’t have a profile photo."));
  return new Response(new Uint8Array(image), {
    headers: {
      "Content-Type": "image/webp",
      "Content-Length": String(image.length),
      "Cache-Control": "private, max-age=3600",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": 'inline; filename="perfil.webp"',
      "Cross-Origin-Resource-Policy": "same-origin",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
});

/** Sube la foto de perfil (multipart, campo `image`). Responde `{ avatarVersion }`. */
export const POST = handleApi(async (request: Request) => {
  const user = await requireApiUser();
  // En Redis (compartido entre instancias): protege el espacio y la CPU.
  await assertRateLimit(`profile:avatar:post:${user.id}`, { limit: 10, windowMs: 10 * 60_000 });
  // Y por IP y día (también en Redis): frena a quien crea cuentas desechables para llenar el
  // espacio de fotos, sin poner trabas a las cuentas nuevas. Cuenta antes de procesar la imagen.
  const perIp = await rateLimit(`profile:avatar:ip:${clientIpFrom(request.headers)}`, { limit: avatarUploadsPerIpDay(), windowMs: 24 * 60 * 60_000 });
  if (!perIp.ok) {
    throw new ApiError(429, tr(
      "Se han subido demasiadas fotos de perfil desde tu conexión hoy. Inténtalo de nuevo mañana.",
      "Too many profile photos have been uploaded from your connection today. Try again tomorrow.",
    ));
  }
  const { image } = await readReceiptUpload(request);
  const { avatarVersion } = await setAvatar(user.id, image);
  revalidatePath(routes.app, "layout");
  return NextResponse.json({ avatarVersion }, { headers: { "Cache-Control": "no-store" } });
});
