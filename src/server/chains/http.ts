import "server-only";
import { tr } from "@/server/i18n";
import { ChainReadError } from "./types";

/**
 * HTTP para fuentes públicas de blockchain: timeout, User-Agent genérico,
 * respaldo entre endpoints y errores traducidos. Nunca se registran direcciones.
 */
export const USER_AGENT = "Mozilla/5.0 (compatible; PortfolioReader/1.0)";
const DEFAULT_TIMEOUT_MS = 12_000;

export class HttpError extends Error {
  constructor(
    public readonly status: number,
    public readonly url: string,
  ) {
    super(`HTTP ${status}`);
    this.name = "HttpError";
  }
}

export interface RequestOptions {
  method?: "GET" | "POST";
  body?: unknown;
  timeoutMs?: number;
}

/** Tope de tamaño de respuesta: una dirección famosa puede tener miles de tokens basura. */
export const MAX_RESPONSE_BYTES = 8 * 1024 * 1024;

/** Lee el cuerpo como texto sin pasar de `maxBytes` (corta la descarga si se excede). */
async function readLimited(res: Response, maxBytes: number): Promise<string> {
  const declared = Number(res.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) {
    await res.body?.cancel().catch(() => undefined);
    throw new Error("Respuesta demasiado grande");
  }
  if (!res.body) return res.text();
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let out = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel().catch(() => undefined);
      throw new Error("Respuesta demasiado grande");
    }
    out += decoder.decode(value, { stream: true });
  }
  return out + decoder.decode();
}

/**
 * Petición JSON con timeout. Lanza HttpError en no-2xx y Error en JSON mal formado.
 * Las URLs las construyen los adaptadores con hosts fijos; no se siguen redirecciones
 * (un 3xx cuenta como fallo) para no acabar en un host distinto del previsto.
 */
export async function fetchJson<T = unknown>(url: string, opts: RequestOptions = {}): Promise<T> {
  const res = await fetch(url, {
    method: opts.method ?? (opts.body !== undefined ? "POST" : "GET"),
    headers: {
      "User-Agent": USER_AGENT,
      Accept: "application/json",
      ...(opts.body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    signal: AbortSignal.timeout(opts.timeoutMs ?? DEFAULT_TIMEOUT_MS),
    cache: "no-store",
    redirect: "manual",
  });
  if (!res.ok) {
    await res.body?.cancel().catch(() => undefined);
    throw new HttpError(res.status, url);
  }
  const text = await readLimited(res, MAX_RESPONSE_BYTES);
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error("Respuesta no válida");
  }
}

/** Mensaje (en el idioma de la petición) para un fallo de red/proveedor. */
export function describeFailure(error: unknown, sourceName: string): string {
  if (error instanceof ChainReadError) return error.message;
  if (error instanceof HttpError) {
    if (error.status === 429) {
      return tr(
        `${sourceName} está limitando las consultas. Vuelve a intentarlo en unos minutos.`,
        `${sourceName} is limiting requests. Try again in a few minutes.`,
      );
    }
    if (error.status >= 500) {
      return tr(`${sourceName} no responde ahora mismo. Inténtalo más tarde.`, `${sourceName} isn’t responding right now. Try again later.`);
    }
    return tr(`${sourceName} ha rechazado la consulta (${error.status}).`, `${sourceName} rejected the request (${error.status}).`);
  }
  if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) {
    return tr(`${sourceName} ha tardado demasiado en responder. Inténtalo más tarde.`, `${sourceName} took too long to respond. Try again later.`);
  }
  return tr(`No hemos podido leer los datos de ${sourceName}. Inténtalo más tarde.`, `We couldn’t read the data from ${sourceName}. Try again later.`);
}

/** Endpoints que han fallado hace poco: se dejan para el final durante un rato (cortacircuitos). */
const coolingDown = new Map<string, number>();
const COOL_DOWN_MS = 2 * 60_000;

function isCooling(key: string | undefined, now: number): boolean {
  if (!key) return false;
  const until = coolingDown.get(key);
  if (until === undefined) return false;
  if (until <= now) {
    coolingDown.delete(key);
    return false;
  }
  return true;
}

/** Solo para tests: olvida el estado del cortacircuitos. */
export function resetCircuitBreakers(): void {
  coolingDown.clear();
}

export interface FallbackSource<T> {
  name: string;
  /** Clave del cortacircuitos (normalmente el host). Si falla, se prueba el último durante 2 minutos. */
  key?: string;
  run: () => Promise<T>;
}

/**
 * Prueba cada endpoint en orden hasta que uno funcione; los que fallaron hace poco
 * pasan al final para no esperar timeouts en cada petición. Si todos fallan lanza
 * ChainReadError con un mensaje claro (el del primer fallo, que es el preferido).
 */
export async function withFallback<T>(sources: FallbackSource<T>[]): Promise<T> {
  const now = Date.now();
  const ordered = [...sources.filter((s) => !isCooling(s.key, now)), ...sources.filter((s) => isCooling(s.key, now))];
  let firstError: unknown = null;
  let firstName = "";
  for (const source of ordered) {
    try {
      const result = await source.run();
      if (source.key) coolingDown.delete(source.key);
      return result;
    } catch (error) {
      if (source.key) coolingDown.set(source.key, Date.now() + COOL_DOWN_MS);
      if (firstError === null) {
        firstError = error;
        firstName = source.name;
      }
    }
  }
  throw new ChainReadError(describeFailure(firstError, firstName || tr("El proveedor", "The provider")));
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/* ------------------------------------------------------------------ */
/* JSON-RPC                                                            */
/* ------------------------------------------------------------------ */

interface RpcResponse<T> {
  id?: number | string | null;
  result?: T;
  error?: { code: number; message: string; data?: unknown };
}

export class RpcError extends Error {
  constructor(
    public readonly code: number,
    message: string,
  ) {
    super(message);
    this.name = "RpcError";
  }
}

export async function jsonRpc<T>(url: string, method: string, params: unknown, timeoutMs?: number): Promise<T> {
  const res = await fetchJson<RpcResponse<T>>(url, { body: { jsonrpc: "2.0", id: 1, method, params }, timeoutMs });
  if (!res || typeof res !== "object") throw new Error("Respuesta no válida");
  if (res.error) throw new RpcError(res.error.code, res.error.message);
  if (!("result" in res)) throw new Error("Respuesta sin resultado");
  return res.result as T;
}

/** El contrato rechaza la llamada: es su respuesta definitiva, no un fallo del nodo. */
const isRevert = (code: number, message: string) => code === 3 || /revert/i.test(message);

/**
 * Lote JSON-RPC; devuelve los resultados en el orden de las llamadas (null si el contrato la rechaza).
 * Si el nodo deja alguna sin responder (límite de peticiones, lote cortado) lanza: un saldo que no se
 * ha podido leer no es un saldo a cero.
 */
export async function jsonRpcBatch<T>(url: string, calls: { method: string; params: unknown }[], timeoutMs?: number): Promise<(T | null)[]> {
  if (calls.length === 0) return [];
  const body = calls.map((c, i) => ({ jsonrpc: "2.0", id: i, method: c.method, params: c.params }));
  const res = await fetchJson<RpcResponse<T>[]>(url, { body, timeoutMs });
  if (!Array.isArray(res)) throw new Error("Respuesta no válida");
  const byId = new Map(res.map((item) => [item?.id, item]));
  return calls.map((_, i) => {
    const item = byId.get(i);
    if (item?.error) {
      if (isRevert(item.error.code, item.error.message)) return null;
      throw new RpcError(item.error.code, item.error.message);
    }
    if (item?.result === undefined) throw new Error("Respuesta incompleta");
    return item.result;
  });
}

/** Como `jsonRpcBatch`, para nodos sin lotes: una petición por llamada. */
export async function jsonRpcEach<T>(url: string, calls: { method: string; params: unknown }[], timeoutMs?: number): Promise<(T | null)[]> {
  return Promise.all(
    calls.map((c) =>
      jsonRpc<T>(url, c.method, c.params, timeoutMs).catch((error: unknown) => {
        if (error instanceof RpcError && isRevert(error.code, error.message)) return null;
        throw error;
      }),
    ),
  );
}
