import "server-only";
import { cimd } from "@better-auth/cimd";
import { fetchClientMetadataResource } from "@better-auth/cimd/node";
import { mcp } from "@better-auth/mcp";
import { betterAuth } from "better-auth";
import { auth, authIpAddressOptions } from "@/lib/auth";
import { createKvRateLimitStorage } from "@/lib/auth-kv-adapter";
import { AUTH_COOKIE_PREFIX } from "@/lib/auth-shared";
import { routes, site } from "@/lib/site";
import { rateLimit } from "@/server/rate-limit";
import { isSafeRedirect } from "./clients";
import { assistantsAuthAdapter, hashSecret } from "./oauth-store";
import { ASSISTANT_SCOPES, OFFLINE_SCOPE, knownScopes } from "./scopes";

/**
 * Autorización de los asistentes: OAuth 2.1 con PKCE, como pide la especificación de MCP. Lo hace el
 * proveedor OAuth de better-auth (`@better-auth/mcp`) en una instancia PROPIA, distinta de la del
 * acceso a la aplicación: así nada de esto cambia cómo se entra, solo existen las rutas que se
 * publican aquí y un token de asistente no sirve para nada más que para `/mcp`.
 *
 * Un programa se identifica de dos maneras: con la dirección de su ficha pública (CIMD, la que
 * recomienda la especificación) o registrándose al conectar (DCR, para los que aún no la usan).
 * En las dos es un cliente público: no hay contraseñas de programas que guardar.
 */

/** Tiempo para entrar en la cuenta y decidir qué permisos dar. */
const REQUEST_SECONDS = 30 * 60;
/** Tiempo que tiene el programa para canjear el código. Lo hace al momento. */
export const CODE_SECONDS = 2 * 60;
const ACCESS_TOKEN_SECONDS = 60 * 60;
/** Sin usarse durante este tiempo, la conexión caduca sola. */
export const REFRESH_TOKEN_SECONDS = 30 * 24 * 60 * 60;
/**
 * Un reintento inmediato con un token ya renovado se rechaza sin más; pasado este margen se toma por
 * un robo y se corta la conexión entera.
 */
const REUSE_GRACE_SECONDS = 30;

export const ACCESS_TOKEN_PREFIX = "velora_at_";
const REFRESH_TOKEN_PREFIX = "velora_rt_";

const MAX_BODY_BYTES = 16 * 1024;
/** La petición entera viaja en la dirección de la pantalla de permiso, y al entrar en la cuenta, en `?next=` (tope de 2048). */
const MAX_REQUEST_URL = 1900;
const DAILY_REGISTRATIONS = 2000;

export interface AssistantUrls {
  origin: string;
  /** Dirección del servidor MCP: la que se pega en el asistente y el destinatario de sus tokens. */
  resource: string;
  resourceMetadata: string;
}

export async function assistantUrls(): Promise<AssistantUrls> {
  const { origin } = new URL((await auth.$context).baseURL);
  return { origin, resource: `${origin}/mcp`, resourceMetadata: `${origin}/.well-known/oauth-protected-resource/mcp` };
}

async function createServer() {
  const { origin, resource } = await assistantUrls();
  const { secret } = await auth.$context;
  return betterAuth({
    appName: site.name,
    baseURL: origin,
    basePath: "/",
    secret,
    database: assistantsAuthAdapter(),
    // La sesión es la de la aplicación: aquí solo se lee.
    session: { disableSessionRefresh: true, cookieCache: { enabled: false } },
    advanced: { cookiePrefix: AUTH_COOKIE_PREFIX, ipAddress: authIpAddressOptions },
    verification: { disableCleanup: true },
    onAPIError: { errorURL: routes.assistantsAuthorize },
    // Sin los argumentos: podrían llevar datos de la petición.
    logger: { level: "error", log: (_level, message) => console.error("[asistentes]", message) },
    rateLimit: { enabled: process.env.NODE_ENV === "production", customStorage: createKvRateLimitStorage(), window: 60, max: 100 },
    plugins: [
      mcp({
        resource,
        loginPage: routes.assistantsAuthorize,
        consentPage: routes.assistantsAuthorize,
        scopes: [...ASSISTANT_SCOPES, OFFLINE_SCOPE],
        grantTypes: ["authorization_code", "refresh_token"],
        advertisedMetadata: { token_endpoint_auth_methods_supported: ["none", "private_key_jwt"] },
        // Tokens opacos: se pueden retirar al momento, cosa que con uno firmado no se puede.
        disableJwtPlugin: true,
        storeTokens: { hash: hashSecret },
        prefix: { opaqueAccessToken: ACCESS_TOKEN_PREFIX, refreshToken: REFRESH_TOKEN_PREFIX },
        codeExpiresIn: CODE_SECONDS,
        signedQueryExpiresIn: REQUEST_SECONDS,
        accessTokenExpiresIn: ACCESS_TOKEN_SECONDS,
        refreshTokenExpiresIn: REFRESH_TOKEN_SECONDS,
        refreshTokenReuseInterval: REUSE_GRACE_SECONDS,
        allowDynamicClientRegistration: true,
        allowUnauthenticatedClientRegistration: true,
        clientRegistrationDefaultApplicationType: "infer",
        // Solo hay un recurso, y es para el que se registran todos.
        enforcePerClientResources: false,
        // Claude y ChatGPT piden los tokens desde sus servidores: muchas personas comparten la misma IP.
        rateLimit: {
          token: { window: 60, max: 600 },
          revoke: { window: 60, max: 300 },
          register: { window: 60, max: 60 },
          authorize: { window: 60, max: 60 },
        },
      }),
      cimd({ fetchClientMetadataResource, metadataProfile: "mcp-2026-07-28", metadataStaleIfError: "24h" }),
    ],
  });
}

let server: ReturnType<typeof createServer> | null = null;

/** Se crea la primera vez que hace falta, no al cargar el módulo (ni al compilar). */
export function oauthServer(): ReturnType<typeof createServer> {
  server ??= createServer().catch((error: unknown) => {
    server = null;
    throw error;
  });
  return server;
}

// ── Rutas ─────────────────────────────────────────────────────────────────────

function oauthError(status: number, error: string, description: string): Response {
  return Response.json({ error, error_description: description }, { status, headers: { "Cache-Control": "no-store" } });
}

/**
 * Pasa la petición al proveedor. Nunca lleva las cookies salvo al autorizar, que es lo único que
 * necesita saber quién ha entrado, y nunca las cambia.
 */
async function forward(request: Request, path: string, init: { cookies?: boolean; body?: string; contentType?: string } = {}): Promise<Response> {
  const { origin } = await assistantUrls();
  const headers = new Headers(request.headers);
  for (const name of ["dpop", "content-length", "transfer-encoding", ...(init.cookies ? [] : ["cookie"])]) headers.delete(name);
  if (init.contentType) headers.set("content-type", init.contentType);
  // Una navegación normal: que responda con una redirección y no con JSON.
  if (init.cookies) {
    headers.set("accept", "text/html");
    headers.delete("sec-fetch-mode");
  }
  const { handler } = await oauthServer();
  const response = await handler(new Request(`${origin}${path}`, { method: request.method, headers, body: init.body }));
  const out = new Headers(response.headers);
  out.delete("set-cookie");
  return new Response(response.body, { status: response.status, headers: out });
}

async function readBody(request: Request): Promise<string | null> {
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) return null;
  const reader = request.body?.getReader();
  if (!reader) return "";
  const decoder = new TextDecoder();
  let size = 0;
  let body = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return body + decoder.decode();
    size += value.byteLength;
    if (size > MAX_BODY_BYTES) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    body += decoder.decode(value, { stream: true });
  }
}

const AUTHORIZE_PARAMS = ["response_type", "client_id", "redirect_uri", "state", "code_challenge", "code_challenge_method"] as const;

/** GET /oauth2/authorize: comprueba la petición del programa y lleva a la pantalla de permiso. */
export async function handleAuthorize(request: Request): Promise<Response> {
  const asked = new URL(request.url).searchParams;
  const { origin, resource } = await assistantUrls();
  const failed = (error: string) =>
    new Response(null, { status: 302, headers: { Location: `${origin}${routes.assistantsAuthorize}?error=${error}`, "Cache-Control": "no-store" } });

  // Un parámetro repetido puede significar cosas distintas para quien lo comprueba y para quien lo usa.
  if ([...AUTHORIZE_PARAMS, "scope", "resource"].some((name) => asked.getAll(name).length > 1)) return failed("invalid_request");

  const query = new URLSearchParams();
  for (const name of AUTHORIZE_PARAMS) {
    const value = asked.get(name);
    if (value !== null) query.set(name, value);
  }
  // Lo que no conocemos no se concede; si no pide nada reconocible, se enseñan todos los permisos y decide la persona.
  const scopes = knownScopes((asked.get("scope") ?? "").split(" "));
  query.set("scope", [...(scopes.length ? scopes : ASSISTANT_SCOPES), OFFLINE_SCOPE].join(" "));
  // Los programas más antiguos no dicen para qué servidor es el token: solo puede ser este.
  query.set("resource", asked.get("resource") ?? resource);
  // Se pregunta siempre, aunque ya se haya aceptado antes.
  query.set("prompt", "consent");

  const response = await forward(request, `/oauth2/authorize?${query}`, { cookies: true });
  const location = response.headers.get("location") ?? "";
  // Cualquiera puede registrar un programa: mientras la persona no decida, no se la manda a su web, ni siquiera con un error.
  return location.startsWith(`${routes.assistantsAuthorize}?`) && location.length <= MAX_REQUEST_URL ? response : failed("invalid_request");
}

/** POST /oauth2/token y /oauth2/revoke. */
export async function handleTokenRequest(request: Request, path: "/oauth2/token" | "/oauth2/revoke"): Promise<Response> {
  const body = await readBody(request);
  if (body === null) return oauthError(413, "invalid_request", "request too large");
  return forward(request, path, { body });
}

/**
 * POST /oauth2/register: alta de un programa. Solo se toma lo que hace falta y siempre queda como
 * cliente público; el resto de lo que envíe (logotipos, claves, permisos) se ignora.
 */
export async function handleRegister(request: Request): Promise<Response> {
  const body = await readBody(request);
  if (body === null) return oauthError(413, "invalid_client_metadata", "request too large");
  let sent: unknown;
  try {
    sent = JSON.parse(body);
  } catch {
    sent = null;
  }
  if (!sent || typeof sent !== "object" || Array.isArray(sent)) return oauthError(400, "invalid_client_metadata", "a JSON object is required");
  const { client_name: name, redirect_uris: redirects, application_type: type } = sent as Record<string, unknown>;
  if (!Array.isArray(redirects) || redirects.length === 0 || redirects.length > 10 || !redirects.every((uri) => typeof uri === "string" && uri.length <= 500 && isSafeRedirect(uri))) {
    return oauthError(400, "invalid_redirect_uri", "between 1 and 10 redirect URIs are required: https, a loopback address or the scheme of an app");
  }
  const { ok, retryAfterSec } = await rateLimit("mcp-register", { limit: DAILY_REGISTRATIONS, windowMs: 24 * 60 * 60_000 });
  if (!ok) {
    const response = oauthError(429, "temporarily_unavailable", "too many registrations");
    response.headers.set("Retry-After", String(retryAfterSec));
    return response;
  }
  return forward(request, "/oauth2/register", {
    contentType: "application/json",
    body: JSON.stringify({
      client_name: typeof name === "string" ? name.slice(0, 100) : undefined,
      redirect_uris: redirects,
      application_type: type === "web" || type === "native" ? type : undefined,
      token_endpoint_auth_method: "none",
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
    }),
  });
}

/** Documentos de descubrimiento, sin lo que aquí no se ofrece (comprobación remota de tokens y DPoP). */
export async function handleMetadata(request: Request, path: string): Promise<Response> {
  const response = await forward(request, path);
  if (!response.ok || request.method === "HEAD") return response;
  const metadata = (await response.json()) as Record<string, unknown>;
  const published = Object.fromEntries(Object.entries(metadata).filter(([key]) => !/^(introspection_|dpop_|backchannel_)/.test(key)));
  return Response.json(published, { headers: { "Cache-Control": "public, max-age=300" } });
}
