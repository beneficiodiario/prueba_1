import { NextResponse, type NextRequest } from "next/server";
import { getSessionCookie } from "better-auth/cookies";
import { NATIVE_UA_MARKER } from "@/components/pwa/platform";
import { ADS_NONCE_HEADER, adSlot, isAdPath } from "@/lib/ads";
import { AUTH_COOKIE_PREFIX } from "@/lib/auth-shared";
import { adsCsp, APP_CSP } from "@/lib/csp";
import { LANG_COOKIE, LANG_COOKIE_MAX_AGE, langFromHeaders, translator } from "@/lib/i18n";
import { clientIpFrom } from "@/lib/client-ip";
import { FEATURE_ROUTE, featureRoute, isFeaturePath, isShareableVisit } from "@/lib/public-features";
import { isPublicLimitedPath, takePublicVisit } from "@/server/public-limit";

/**
 * - `/en` y `/es`: puerta de entrada con el idioma ya elegido (para enlazar desde el portal).
 * - Portada desde la app del móvil, que siempre se abre ahí: con sesión, directa a la zona privada.
 * - Páginas públicas sin sesión (perfil, invitación, sus imágenes, la foto pública y los gastos
 *   divididos, que además se cuentan por enlace): límite por IP en memoria ANTES de pintar nada ni
 *   tocar Redis (ver `src/server/public-limit.ts`).
 * - Guías públicas: ponen aquí su política de seguridad, porque son las únicas que pueden llevar
 *   anuncios (ver `src/lib/ads.ts`).
 * - Demo (`/demo`): se pinta sin saber quién la mira. De todo lo que manda el navegador solo pasa el
 *   idioma, así que ni lee la cuenta de quien tenga sesión ni puede tocarla.
 * - Pantallas de la aplicación abiertas sin sesión: en la misma dirección sale su resumen público, que es lo que ven
 *   quien recibe el enlace, los buscadores y las redes (ver `src/lib/public-features.ts`).
 * - Resto de la zona privada: comprobación optimista; si no hay cookie de sesión, redirige al login sin
 *   llegar a renderizar. La validación real de la sesión se hace siempre en el servidor
 *   (`requireUser`), nunca aquí.
 */
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (isAdPath(pathname)) return guideResponse(request);
  if (pathname === "/demo") return demoResponse(request);
  if (pathname === "/") {
    if (!isNativeApp(request) || !hasSessionCookie(request)) return NextResponse.next();
    const url = request.nextUrl.clone();
    url.pathname = "/app";
    return NextResponse.redirect(url);
  }
  if (pathname === "/en" || pathname === "/es") {
    const url = request.nextUrl.clone();
    url.pathname = "/";
    const response = NextResponse.redirect(url);
    response.cookies.set(LANG_COOKIE, pathname.slice(1), { path: "/", maxAge: LANG_COOKIE_MAX_AGE, sameSite: "lax" });
    return response;
  }
  if (isPublicLimitedPath(pathname)) {
    const { ok, retryAfterSec } = takePublicVisit(pathname, clientIpFrom(request.headers));
    if (ok) return NextResponse.next();
    return new NextResponse(translator(langFromHeaders(request.headers))("Demasiadas peticiones. Espera un momento e inténtalo de nuevo.", "Too many requests. Wait a moment and try again."), {
      status: 429,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Retry-After": String(retryAfterSec), "Cache-Control": "no-store" },
    });
  }

  if (pathname.startsWith(`${FEATURE_ROUTE}/`)) {
    const url = request.nextUrl.clone();
    url.pathname = `/app${pathname.slice(FEATURE_ROUTE.length)}`;
    return isFeaturePath(url.pathname) ? NextResponse.redirect(url, 308) : NextResponse.next();
  }

  if (!hasSessionCookie(request)) {
    const url = request.nextUrl.clone();
    if (isFeaturePath(pathname) && opensSharedLink(request)) {
      url.pathname = featureRoute(pathname);
      return NextResponse.rewrite(url);
    }
    const next = `${request.nextUrl.pathname}${request.nextUrl.search}`;
    url.pathname = "/login";
    url.search = next && next !== "/app" ? `?next=${encodeURIComponent(next)}` : "";
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

const hasSessionCookie = (request: NextRequest): boolean => Boolean(getSessionCookie(request, { cookiePrefix: AUTH_COOKIE_PREFIX }));

/**
 * ¿Alguien abre el enlace, y no la propia aplicación? Cuando la sesión caduca con la aplicación abierta, sus enlaces
 * piden la pantalla por debajo (`same-origin`, sin navegar) y lo que toca es volver a entrar. En la app del móvil
 * siempre hay que entrar.
 */
function opensSharedLink(request: NextRequest): boolean {
  const { method, headers } = request;
  const fromTheApp = headers.get("sec-fetch-site") === "same-origin" && headers.get("sec-fetch-mode") !== "navigate";
  return (method === "GET" || method === "HEAD") && !fromTheApp && !isNativeApp(request) && isShareableVisit(request.nextUrl);
}

const isNativeApp = (request: NextRequest): boolean => request.headers.get("user-agent")?.includes(NATIVE_UA_MARKER) ?? false;

function demoResponse(request: NextRequest): NextResponse {
  const headers = new Headers(request.headers);
  headers.set("cookie", `${LANG_COOKIE}=${langFromHeaders(request.headers)}`);
  headers.delete("authorization");
  return NextResponse.next({ request: { headers } });
}

function guideResponse(request: NextRequest): NextResponse {
  const withAds = adSlot() !== null && !isNativeApp(request) && !hasSessionCookie(request);
  const headers = new Headers(request.headers);
  // Nunca se acepta la que llegue de fuera.
  headers.delete(ADS_NONCE_HEADER);
  let csp = APP_CSP;
  if (withAds) {
    const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
    csp = adsCsp(nonce);
    headers.set(ADS_NONCE_HEADER, nonce);
    // Next lee de aquí el nonce para sus propios scripts.
    headers.set("Content-Security-Policy", csp);
  }
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

// Los valores tienen que ser literales: Next los lee al compilar. Un test comprueba que están todas las guías.
export const config = {
  matcher: [
    // Solo la app del móvil: la portada de los demás no pasa por aquí.
    { source: "/", has: [{ type: "header", key: "user-agent", value: ".*ControlDiarioApp.*" }] },
    "/en",
    "/es",
    "/demo",
    "/app/:path*",
    "/funciones/:path+",
    "/u/:path*",
    "/r/:path*",
    "/unirse/:path*",
    "/reparto/:path*",
    "/api/public/:path*",
    "/control-de-gastos",
    "/escanear-tickets",
    "/seguimiento-de-inversiones",
    "/dividir-gastos",
  ],
};
