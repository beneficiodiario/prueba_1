import "server-only";

/**
 * HTTP hacia proveedores públicos de mercado: timeout, User-Agent genérico,
 * reintentos acotados con espera ante 429/5xx y deduplicación de peticiones
 * idénticas en vuelo.
 */

export const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";

const DEFAULT_TIMEOUT_MS = 8_000;
const MAX_RETRIES = 2;
const RETRY_BASE_MS = 500;
const MAX_RETRY_WAIT_MS = 3_000;
/** Las respuestas reales (series MAX, búsquedas) ocupan decenas de KB. */
const MAX_BODY_BYTES = 5_000_000;

export class ProviderError extends Error {
  constructor(
    public readonly provider: string,
    public readonly status: number | null,
    message: string,
  ) {
    super(message);
    this.name = "ProviderError";
  }
}

export interface FetchOptions {
  provider: string;
  headers?: Record<string, string>;
  timeoutMs?: number;
  retries?: number;
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function retryDelay(attempt: number, retryAfter: string | null): number {
  const header = retryAfter ? Number(retryAfter) : NaN;
  if (Number.isFinite(header) && header >= 0) return Math.min(header * 1000, MAX_RETRY_WAIT_MS);
  return Math.min(RETRY_BASE_MS * 2 ** attempt, MAX_RETRY_WAIT_MS);
}

async function request(url: string, opts: FetchOptions): Promise<Response> {
  const retries = opts.retries ?? MAX_RETRIES;
  let lastError: unknown = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    let res: Response;
    try {
      res = await fetch(url, {
        headers: { "User-Agent": BROWSER_UA, Accept: "application/json,text/plain,*/*", ...opts.headers },
        signal: AbortSignal.timeout(opts.timeoutMs ?? DEFAULT_TIMEOUT_MS),
        cache: "no-store",
        // Los hosts son constantes: una redirección (a otro host o a una página de consentimiento) es un fallo.
        redirect: "manual",
      });
    } catch (error) {
      // Error de red: un único reintento corto. Un timeout no se reintenta (ya se esperó bastante).
      lastError = error;
      const timedOut = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
      if (!timedOut && attempt < Math.min(retries, 1)) {
        await sleep(RETRY_BASE_MS);
        continue;
      }
      break;
    }
    if (res.ok) return res;
    const retryable = res.status === 429 || res.status === 502 || res.status === 503 || res.status === 504;
    if (retryable && attempt < retries) {
      await sleep(retryDelay(attempt, res.headers.get("retry-after")));
      continue;
    }
    throw new ProviderError(opts.provider, res.status, `${opts.provider} respondió ${res.status}`);
  }
  throw new ProviderError(
    opts.provider,
    null,
    `${opts.provider} no responde${lastError instanceof Error ? `: ${lastError.name}` : ""}`,
  );
}

const inflight = new Map<string, Promise<unknown>>();

/** Comparte la misma promesa entre llamadas concurrentes con la misma clave. */
export function dedupe<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const existing = inflight.get(key);
  if (existing) return existing as Promise<T>;
  const p = fn().finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}

/** GET → JSON. Lanza ProviderError si falla la red, el estado no es 2xx o el JSON es inválido. */
export function fetchJson<T = unknown>(url: string, opts: FetchOptions): Promise<T> {
  return dedupe(`GET ${url}`, async () => {
    const res = await request(url, opts);
    const declared = Number(res.headers.get("content-length"));
    if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
      await res.body?.cancel().catch(() => undefined);
      throw new ProviderError(opts.provider, res.status, `${opts.provider} devolvió una respuesta demasiado grande`);
    }
    let text: string;
    try {
      text = await res.text();
    } catch {
      throw new ProviderError(opts.provider, res.status, `${opts.provider} no responde`);
    }
    if (text.length > MAX_BODY_BYTES) {
      throw new ProviderError(opts.provider, res.status, `${opts.provider} devolvió una respuesta demasiado grande`);
    }
    try {
      return JSON.parse(text) as T;
    } catch {
      throw new ProviderError(opts.provider, res.status, `${opts.provider} devolvió JSON inválido`);
    }
  });
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function num(value: unknown): number | null {
  const n = typeof value === "string" ? Number(value) : value;
  return typeof n === "number" && Number.isFinite(n) ? n : null;
}

export function str(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value : null;
}
