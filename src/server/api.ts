import "server-only";
import { NextResponse } from "next/server";
import { ZodError, type ZodType } from "zod";
import type { ActionResult } from "@/lib/result";
import { tr, withRequestLang } from "./i18n";

/** Error con código HTTP y mensaje apto para mostrar al usuario (ya en su idioma: `tr`). */
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly fieldErrors?: Record<string, string>,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export function zodFieldErrors(error: ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "_";
    out[key] ??= issue.message;
  }
  return out;
}

/** Valida datos con zod y lanza ApiError(400) con errores por campo. */
export function parseOrThrow<T>(schema: ZodType<T>, data: unknown): T {
  const result = schema.safeParse(data);
  if (!result.success) {
    throw new ApiError(400, tr("Revisa los datos introducidos.", "Check the details you entered."), zodFieldErrors(result.error));
  }
  return result.data;
}

/**
 * Lee un cuerpo JSON con un tope de tamaño (16 KB por defecto) sin llegar a cargar
 * en memoria más de lo permitido. Lanza ApiError(413) si se supera y ApiError(400)
 * si no es JSON válido. Con `optional`, un cuerpo vacío devuelve `null`.
 */
export async function readJsonBody(
  request: Request,
  opts: { maxBytes?: number; optional?: boolean } = {},
): Promise<unknown> {
  const maxBytes = opts.maxBytes ?? 16 * 1024;
  const tooLarge = () => new ApiError(413, tr("La petición es demasiado grande.", "The request is too large."));
  const invalid = () => new ApiError(400, tr("Revisa los datos introducidos.", "Check the details you entered."));

  const declared = Number(request.headers.get("content-length") ?? "");
  if (Number.isFinite(declared) && declared > maxBytes) throw tooLarge();

  const reader = request.body?.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  if (reader) {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined);
        throw tooLarge();
      }
      chunks.push(value);
    }
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  const text = new TextDecoder().decode(bytes).trim();
  if (!text) {
    if (opts.optional) return null;
    throw invalid();
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw invalid();
  }
}

/**
 * Resumen de un error apto para los registros del servidor: tipo, código y mensaje
 * recortado. Los errores de base de datos incluyen los valores de la consulta
 * ("params: …"), que pueden ser datos personales: esa parte nunca se registra.
 */
export function describeError(error: unknown): string {
  if (!(error instanceof Error)) return typeof error === "string" ? error.slice(0, 200) : "error desconocido";
  const cause = (error as { cause?: unknown }).cause;
  const code =
    (error as { code?: unknown }).code ?? (cause && typeof cause === "object" ? (cause as { code?: unknown }).code : undefined);
  const message = error.message.split(/\n?params:/i)[0].replace(/\s+/g, " ").trim().slice(0, 300);
  return [error.name, typeof code === "string" || typeof code === "number" ? `[${code}]` : "", message].filter(Boolean).join(" ");
}

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

function originOf(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value.trim());
    return url.protocol === "http:" || url.protocol === "https:" ? url.origin : null;
  } catch {
    return null;
  }
}

/** Orígenes propios configurados: URL pública, la de better-auth y TRUSTED_ORIGINS. */
function configuredOrigins(): Set<string> {
  const list = [
    process.env.NEXT_PUBLIC_APP_URL,
    process.env.BETTER_AUTH_URL,
    ...(process.env.TRUSTED_ORIGINS ?? "").split(","),
  ];
  const out = new Set<string>();
  for (const value of list) {
    const origin = originOf(value);
    if (origin) out.add(origin);
  }
  return out;
}

/** Host con el que el navegador ha llegado a este servidor (detrás de un proxy, X-Forwarded-Host). */
function requestHosts(request: Request): Set<string> {
  const hosts = new Set<string>();
  const forwarded = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  if (forwarded) hosts.add(forwarded.toLowerCase());
  const host = request.headers.get("host")?.trim();
  if (host) hosts.add(host.toLowerCase());
  try {
    hosts.add(new URL(request.url).host.toLowerCase());
  } catch {
    // URL relativa o inválida: solo cuentan las cabeceras.
  }
  return hosts;
}

/**
 * Protección CSRF para Route Handlers que cambian datos (POST, PUT, PATCH, DELETE).
 * La cookie de sesión es SameSite=Lax, que ya frena los envíos desde otros sitios, pero no
 * desde otros subdominios del mismo sitio ("same-site"). Por eso se exige que la petición
 * venga de la propia aplicación:
 * - `Sec-Fetch-Site: same-origin` (navegadores actuales) → se acepta;
 * - si hay cabecera `Origin`, debe coincidir con el host de la petición o con un origen configurado;
 * - sin `Origin` ni `Sec-Fetch-*` no es un navegador (curl, tests, servidor a servidor): no puede
 *   llevar la cookie de otra persona, se acepta.
 * Las rutas de better-auth (/api/auth/*) no pasan por aquí: tienen su propia comprobación.
 */
export function isSameOriginRequest(request: Request): boolean {
  if (SAFE_METHODS.has(request.method.toUpperCase())) return true;
  const fetchSite = request.headers.get("sec-fetch-site")?.trim().toLowerCase();
  if (fetchSite === "same-origin") return true;
  const origin = request.headers.get("origin")?.trim();
  if (origin && origin !== "null") {
    const parsed = originOf(origin);
    if (!parsed) return false;
    if (configuredOrigins().has(parsed)) return true;
    return requestHosts(request).has(new URL(parsed).host.toLowerCase());
  }
  if (origin === "null") return false;
  // Navegador sin Origin: solo vale una navegación iniciada por el propio usuario.
  if (fetchSite) return fetchSite === "none";
  return true;
}

const NO_STORE = { "Cache-Control": "no-store" } as const;

/**
 * Envoltorio para Route Handlers: convierte excepciones en respuestas JSON coherentes
 *   { error: string, fieldErrors?: Record<string,string> }
 * y nunca filtra detalles internos. En métodos que cambian datos rechaza (403) las
 * peticiones que no vienen de la propia aplicación (ver `isSameOriginRequest`).
 *
 *   export const GET = handleApi(async (req) => { const user = await requireApiUser(); return {...}; });
 */
export function handleApi<Ctx = unknown>(
  fn: (request: Request, ctx: Ctx) => Promise<unknown>,
): (request: Request, ctx: Ctx) => Promise<Response> {
  return (request, ctx) => withRequestLang(async () => {
    if (!isSameOriginRequest(request)) {
      return NextResponse.json(
        { error: tr("Por seguridad hemos bloqueado la petición. Recarga la página e inténtalo de nuevo.", "We blocked this request for security reasons. Reload the page and try again.") },
        { status: 403, headers: NO_STORE },
      );
    }
    try {
      const result = await fn(request, ctx);
      if (result instanceof Response) return result;
      return NextResponse.json(result ?? { ok: true }, { headers: NO_STORE });
    } catch (error) {
      if (error instanceof ApiError) {
        return NextResponse.json(
          { error: error.message, ...(error.fieldErrors ? { fieldErrors: error.fieldErrors } : {}) },
          { status: error.status, headers: NO_STORE },
        );
      }
      if (error instanceof ZodError) {
        return NextResponse.json(
          { error: tr("Revisa los datos introducidos.", "Check the details you entered."), fieldErrors: zodFieldErrors(error) },
          { status: 400, headers: NO_STORE },
        );
      }
      console.error("[api]", request.method, new URL(request.url).pathname, describeError(error));
      return NextResponse.json({ error: tr("Algo ha fallado. Inténtalo de nuevo.", "Something went wrong. Please try again.") }, { status: 500, headers: NO_STORE });
    }
  });
}

/**
 * Envoltorio para Server Actions: devuelve siempre un ActionResult serializable.
 *
 *   export async function createThing(input: unknown): Promise<ActionResult<Thing>> {
 *     return runAction(async () => { const user = await requireUser(); ...; return thing; });
 *   }
 */
export async function runAction<T>(fn: () => Promise<T>): Promise<ActionResult<T>> {
  return withRequestLang(() => settle(fn));
}

async function settle<T>(fn: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    return { ok: true, data: await fn() };
  } catch (error) {
    // redirect() y notFound() funcionan lanzando: hay que dejarlos pasar.
    if (isNextControlFlow(error)) throw error;
    if (error instanceof ApiError) {
      return { ok: false, error: error.message, fieldErrors: error.fieldErrors };
    }
    if (error instanceof ZodError) {
      return { ok: false, error: tr("Revisa los datos introducidos.", "Check the details you entered."), fieldErrors: zodFieldErrors(error) };
    }
    console.error("[action]", describeError(error));
    return { ok: false, error: tr("Algo ha fallado. Inténtalo de nuevo.", "Something went wrong. Please try again.") };
  }
}

function isNextControlFlow(error: unknown): boolean {
  if (typeof error !== "object" || error === null || !("digest" in error)) return false;
  const digest = String((error as { digest?: unknown }).digest ?? "");
  return digest.startsWith("NEXT_REDIRECT") || digest.startsWith("NEXT_HTTP_ERROR_FALLBACK") || digest === "NEXT_NOT_FOUND";
}
