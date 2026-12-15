import { NextResponse, type NextRequest } from "next/server";
import { getSessionCookie } from "better-auth/cookies";
import { AUTH_COOKIE_PREFIX } from "@/lib/auth-shared";
import { LANG_COOKIE, LANG_COOKIE_MAX_AGE, langFromHeaders, translator } from "@/lib/i18n";
import { clientIpFrom } from "@/lib/client-ip";
import { isPublicLimitedPath, takePublicHit } from "@/server/public-limit";

/**
 * - `/en` y `/es`: puerta de entrada con el idioma ya elegido (para enlazar desde el portal).
 * - Páginas públicas sin sesión (perfil, invitación, sus imágenes y la foto pública): límite
 *   por IP en memoria ANTES de pintar nada ni tocar Redis (ver `src/server/public-limit.ts`).
 * - Zona privada: comprobación optimista; si no hay cookie de sesión, redirige al login sin
 *   llegar a renderizar. La validación real de la sesión se hace siempre en el servidor
 *   (`requireUser`), nunca aquí.
 */
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (pathname === "/en" || pathname === "/es") {
    const url = request.nextUrl.clone();
    url.pathname = "/";
    const response = NextResponse.redirect(url);
    response.cookies.set(LANG_COOKIE, pathname.slice(1), { path: "/", maxAge: LANG_COOKIE_MAX_AGE, sameSite: "lax" });
    return response;
  }
  if (isPublicLimitedPath(pathname)) {
    const { ok, retryAfterSec } = takePublicHit(clientIpFrom(request.headers));
    if (ok) return NextResponse.next();
    return new NextResponse(translator(langFromHeaders(request.headers))("Demasiadas peticiones. Espera un momento e inténtalo de nuevo.", "Too many requests. Wait a moment and try again."), {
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
  matcher: ["/en", "/es", "/app/:path*", "/u/:path*", "/r/:path*", "/unirse/:path*", "/api/public/:path*"],
};
