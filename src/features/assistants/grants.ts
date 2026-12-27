import "server-only";
import { verifyOAuthQueryParams } from "@better-auth/oauth-provider";
import { auth } from "@/lib/auth";
import { newId, tables, withUserLock } from "@/lib/db";
import type { AssistantGrant } from "@/lib/db/schema";
import { ApiError } from "@/server/api";
import { tr } from "@/server/i18n";
import { cleanName, hostOf, isSafeRedirect, kindOf, knownAssistant, type AssistantKind, type KnownAssistant } from "./clients";
import { CODE_SECONDS, REFRESH_TOKEN_SECONDS, oauthServer } from "./oauth";
import { deleteTokens, readClient, rememberSession } from "./oauth-store";
import { OFFLINE_SCOPE, knownScopes, type AssistantScope } from "./scopes";

/** Asistentes conectados a la vez. */
export const MAX_ASSISTANTS = 20;

export interface AssistantRequest {
  name: string;
  host: string;
  kind: AssistantKind;
  /** null si no es de los conocidos. */
  known: KnownAssistant | null;
  scopes: AssistantScope[];
  clientId: string;
}

/** La petición que un asistente acaba de hacer. null si la ha tocado alguien o ha pasado su plazo. */
export async function readAssistantRequest(query: string): Promise<AssistantRequest | null> {
  const { secret } = await auth.$context;
  if (!(await verifyOAuthQueryParams(query, secret))) return null;
  const params = new URLSearchParams(query);
  const clientId = params.get("client_id");
  // El proveedor solo firma la petición después de comprobar que esta dirección es del programa.
  const redirectUri = params.get("redirect_uri");
  if (!clientId || !redirectUri || !isSafeRedirect(redirectUri)) return null;
  const client = await readClient(clientId);
  if (!client) return null;
  const host = hostOf(redirectUri);
  return {
    name: cleanName(client.name, host),
    host,
    kind: kindOf(host),
    known: knownAssistant(host),
    scopes: knownScopes((params.get("scope") ?? "").split(" ")),
    clientId,
  };
}

const isLive = (grant: AssistantGrant, now: number) => grant.expiresAt > now;

/** Los asistentes conectados, del más reciente al más antiguo. Los que han caducado ya no salen. */
export async function listAssistants(userId: string): Promise<AssistantGrant[]> {
  const now = Date.now();
  const rows = await tables.assistantGrants.all(userId);
  return rows.filter((row) => isLive(row, now)).sort((a, b) => (b.lastUsedAt ?? b.createdAt) - (a.lastUsedAt ?? a.createdAt));
}

const expiredRequest = () =>
  new ApiError(410, tr("Esta petición ha caducado. Vuelve a conectarlo desde tu asistente.", "This request has expired. Connect it again from your assistant."));

/** Llama al proveedor con la decisión y devuelve la dirección a la que hay que volver. */
async function answer(headers: Headers, body: { accept: boolean; oauth_query: string; scope?: string }): Promise<string> {
  const { api } = await oauthServer();
  const result: unknown = await api.oauth2Consent({ body, headers: new Headers(headers) });
  const url = result && typeof result === "object" && "url" in result ? result.url : null;
  if (typeof url !== "string") throw expiredRequest();
  return url;
}

export interface AssistantDecision {
  /** Petición firmada, tal como llegó a la pantalla. */
  query: string;
  /** Permisos marcados. */
  scopes: readonly string[];
}

/** Acepta la petición: guarda el permiso con lo marcado y devuelve la dirección de vuelta, con su código. */
export async function connectAssistant(
  session: { id: string; userId: string; createdAt: Date; expiresAt: Date },
  headers: Headers,
  decision: AssistantDecision,
): Promise<string> {
  const { userId } = session;
  const request = await readAssistantRequest(decision.query);
  if (!request) throw expiredRequest();
  const scopes = knownScopes(decision.scopes).filter((scope) => request.scopes.includes(scope));
  if (scopes.length === 0) throw new ApiError(400, tr("Marca al menos un permiso.", "Tick at least one permission."));

  return withUserLock(userId, "herramientas", async () => {
    const now = Date.now();
    const rows = await tables.assistantGrants.all(userId);
    const live = rows.filter((row) => isLive(row, now));
    const current = live.find((row) => row.clientId === request.clientId);
    if (!current && live.length >= MAX_ASSISTANTS) {
      throw new ApiError(409, tr(`Ya tienes ${MAX_ASSISTANTS} asistentes conectados. Quita alguno antes.`, `You already have ${MAX_ASSISTANTS} assistants connected. Remove one first.`));
    }
    await rememberSession(session, CODE_SECONDS + 60);
    const url = await answer(headers, { accept: true, scope: [...scopes, OFFLINE_SCOPE].join(" "), oauth_query: decision.query });
    const expired = rows.filter((row) => !isLive(row, now)).map((row) => row.id);
    if (expired.length) await tables.assistantGrants.deleteMany(userId, expired);
    await tables.assistantGrants.put(userId, {
      id: current?.id ?? newId(),
      userId,
      name: request.name,
      clientId: request.clientId,
      host: request.host,
      scopes,
      createdAt: current?.createdAt ?? now,
      lastUsedAt: current?.lastUsedAt ?? null,
      expiresAt: now + REFRESH_TOKEN_SECONDS * 1000,
    });
    return url;
  });
}

/** Rechaza la petición: no se guarda nada y el programa recibe que se le ha dicho que no. */
export async function rejectAssistant(headers: Headers, query: string): Promise<string> {
  if (!(await readAssistantRequest(query))) throw expiredRequest();
  return answer(headers, { accept: false, oauth_query: query });
}

/** Retira el acceso. Borrado el permiso, sus tokens dejan de valer en ese instante. */
export async function disconnectAssistant(userId: string, id: string): Promise<void> {
  if (!(await tables.assistantGrants.delete(userId, id))) {
    throw new ApiError(404, tr("Ese asistente ya no está conectado.", "That assistant is no longer connected."));
  }
  await deleteTokens(userId, [id]);
}
