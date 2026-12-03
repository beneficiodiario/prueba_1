import { NextResponse, type NextRequest } from "next/server";
import { getSessionCookie } from "better-auth/cookies";
import { AUTH_COOKIE_PREFIX } from "@/lib/auth-shared";
import { clientIpFrom } from "@/lib/client-ip";
import { isPublicLimitedPath, takePublicHit } from "@/server/public-limit";

/**
 * - Páginas públicas sin sesión (perfil, invitación, sus imágenes y la foto pública): límite
 *   por IP en memoria ANTES de pintar nada ni tocar Redis (ver `src/server/public-limit.ts`).
 * - Zona privada: comprobación optimista; si no hay cookie de sesión, redirige al login sin
 *   llegar a renderizar. La validación real de la sesión se hace siempre en el servidor
 *   (`requireUser`), nunca aquí.
 */
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (isPublicLimitedPath(pathname)) {
    const { ok, retryAfterSec } = takePublicHit(clientIpFrom(request.headers));
    if (ok) return NextResponse.next();
    return new NextResponse("Demasiadas peticiones. Espera un momento e inténtalo de nuevo.", {
      status: 429,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Retry-After": String(retryAfterSec), "Cache-Control": "no-store" },
    });
  }

  const hasSessionCookie = Boolean(getSessionCookie(request, { cookiePrefix: AUTH_COOKIE_PREFIX }));
  if (!hasSessionCookie) {
    const url = request.nextUrl.clone();
    const next = `${request.nextUrl.pathname}${request.nextUrl.search}`;
    url.pathname = "/login";
    url.search = next && next !== "/app" ? `?next=${encodeURIComponent(next)}` : "";
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/app/:path*", "/u/:path*", "/r/:path*", "/api/public/:path*"],
};
