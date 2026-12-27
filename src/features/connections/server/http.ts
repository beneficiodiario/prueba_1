import "server-only";
import type { ConnectionProblem, ConnectionProvider } from "@/lib/db/schema";

/**
 * Peticiones a los proveedores: solo lecturas (GET), solo a su servidor y sin seguir redirecciones. Un error lleva
 * únicamente su motivo, nunca la dirección ni la respuesta: la de Interactive Brokers lleva la clave dentro.
 */

const ORIGINS: Record<ConnectionProvider, string> = {
  ibkr: "https://ndcdyn.interactivebrokers.com",
  trading212: "https://live.trading212.com",
  indexa: "https://api.indexacapital.com",
  bitvavo: "https://api.bitvavo.com",
  bit2me: "https://gateway.bit2me.com",
};

const TIMEOUT_MS = 15_000;
/** Un informe de un año con miles de operaciones ronda 5 MB. */
const MAX_BODY_BYTES = 15 * 1024 * 1024;

export class ConnectionError extends Error {
  constructor(
    readonly problem: ConnectionProblem,
    /** Con "busy": cuánto pide esperar el proveedor. */
    readonly waitMs = 0,
  ) {
    super(problem);
    this.name = "ConnectionError";
  }
}

export interface ProviderResponse {
  status: number;
  body: string;
  headers: Headers;
}

async function readLimited(response: Response): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) return "";
  const decoder = new TextDecoder();
  let text = "";
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    size += value.byteLength;
    if (size > MAX_BODY_BYTES) {
      await reader.cancel().catch(() => undefined);
      throw new ConnectionError("format");
    }
    text += decoder.decode(value, { stream: true });
  }
}

/** `path` lleva la consulta incluida ("/v2/balance?symbol=BTC"). Devuelve también las respuestas de error: cada proveedor las explica a su manera. */
export async function providerGet(provider: ConnectionProvider, path: string, headers: Record<string, string> = {}): Promise<ProviderResponse> {
  const url = new URL(path, ORIGINS[provider]);
  if (url.origin !== ORIGINS[provider]) throw new ConnectionError("format");
  try {
    const response = await fetch(url, {
      method: "GET",
      headers: { "User-Agent": "Velora/1.0", Accept: "application/json, text/xml, text/plain", ...headers },
      redirect: "manual",
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (response.status >= 300 && response.status < 400) {
      await response.body?.cancel().catch(() => undefined);
      throw new ConnectionError("format");
    }
    return { status: response.status, body: await readLimited(response), headers: response.headers };
  } catch (error) {
    // Sin la causa: el mensaje de un fallo de red puede llevar la dirección completa.
    throw error instanceof ConnectionError ? error : new ConnectionError("down");
  }
}

/** Lo que significa un código de error en casi cualquier API. */
export function problemOfStatus(status: number): ConnectionProblem {
  if (status === 401) return "auth";
  if (status === 403) return "permissions";
  if (status === 429 || status === 418) return "busy";
  return status >= 500 || status === 408 ? "down" : "format";
}

export function parseJson(body: string): unknown {
  try {
    return JSON.parse(body) as unknown;
  } catch {
    throw new ConnectionError("format");
  }
}
