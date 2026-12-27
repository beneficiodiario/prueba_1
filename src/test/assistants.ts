import { Client, StreamableHTTPClientTransport, type FetchLike } from "@modelcontextprotocol/client";
import { GET as authorizationServer } from "@/app/.well-known/oauth-authorization-server/route";
import { GET as protectedResource } from "@/app/.well-known/oauth-protected-resource/route";
import { GET as protectedMcp } from "@/app/.well-known/oauth-protected-resource/mcp/route";
import { DELETE as mcpDelete, GET as mcpGet, POST as mcpPost } from "@/app/mcp/route";
import { GET as authorize } from "@/app/oauth2/authorize/route";
import { POST as register } from "@/app/oauth2/register/route";
import { POST as revoke } from "@/app/oauth2/revoke/route";
import { POST as token } from "@/app/oauth2/token/route";
import { connectAssistant } from "@/features/assistants/grants";
import { ASSISTANT_SCOPES } from "@/features/assistants/scopes";
import { auth } from "@/lib/auth";
import { TestProvider } from "./assistant-provider";

export { TestProvider };

/** Un asistente de pruebas: el cliente oficial de MCP hablando con las rutas de la aplicación, sin red. */

export const ORIGIN = "http://localhost:3000";
export const MCP_URL = `${ORIGIN}/mcp`;
export const REDIRECT_URI = "https://asistente.example.test/callback";

const EVERY_SCOPE = ASSISTANT_SCOPES.join(" ");

const ROUTES: Record<string, (request: Request) => Promise<Response>> = {
  "GET /.well-known/oauth-authorization-server": authorizationServer,
  "GET /.well-known/oauth-protected-resource": protectedResource,
  "GET /.well-known/oauth-protected-resource/mcp": protectedMcp,
  "GET /oauth2/authorize": authorize,
  "POST /oauth2/register": register,
  "POST /oauth2/revoke": revoke,
  "POST /oauth2/token": token,
  "GET /mcp": mcpGet,
  "POST /mcp": mcpPost,
  "DELETE /mcp": mcpDelete,
};

/** `fetch` que llega a las rutas de verdad. Lo que no existe responde 404, como en la aplicación. */
export async function appFetch(url: string | URL | Request, init?: RequestInit): Promise<Response> {
  const request = new Request(url, init);
  const route = ROUTES[`${request.method} ${new URL(request.url).pathname}`];
  return route ? route(request) : new Response("Not found", { status: 404 });
}

/** Persona con sesión abierta en su navegador. */
export interface Person {
  userId: string;
  headers: Headers;
}

export async function signUpPerson(tag = "persona"): Promise<Person> {
  const email = `${tag}-${crypto.randomUUID()}@example.test`;
  const { headers, response } = await auth.api.signUpEmail({ body: { name: "Persona", email, password: "una-clave-larga-1" }, returnHeaders: true });
  const cookie = headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
  return { userId: response.user.id, headers: new Headers({ cookie, origin: ORIGIN }) };
}

export async function sessionOf(person: Person) {
  const found = await auth.api.getSession({ headers: person.headers });
  if (!found) throw new Error("sin sesión");
  return found.session;
}

export const transportFor = (provider: TestProvider, fetch: FetchLike = appFetch) => new StreamableHTTPClientTransport(new URL(MCP_URL), { authProvider: provider, fetch });

export const newClient = () => new Client({ name: "prueba", version: "1.0.0" });

/** Abre la dirección de autorización en el navegador de la persona y devuelve la petición firmada que ve. */
export async function openAuthorization(url: URL, person: Person): Promise<string> {
  const response = await appFetch(url, { headers: person.headers, redirect: "manual" });
  const location = new URL(response.headers.get("location") ?? "", ORIGIN);
  if (response.status !== 302 || location.pathname !== "/app/asistentes/autorizar" || location.searchParams.has("error")) {
    throw new Error(`autorización rechazada: ${response.status} ${location.search}`);
  }
  return location.search.slice(1);
}

/** Conecta de principio a fin: registro, permiso de la persona y canje. Devuelve el cliente ya conectado. */
export async function connect(person: Person, scopes: readonly string[], provider = new TestProvider(REDIRECT_URI)): Promise<{ client: Client; provider: TestProvider }> {
  const first = transportFor(provider);
  await newClient()
    .connect(first)
    .catch(() => undefined);
  if (!provider.authorizationUrl) throw new Error("el cliente no ha pedido autorización");
  // Pide también el permiso de apuntar, para que la persona pueda decidirlo.
  provider.authorizationUrl.searchParams.set("scope", EVERY_SCOPE);
  const query = await openAuthorization(provider.authorizationUrl, person);
  const back = new URL(await connectAssistant(await sessionOf(person), person.headers, { query, scopes }));
  await first.finishAuth(back.searchParams);
  const client = newClient();
  await client.connect(transportFor(provider));
  return { client, provider };
}

// ── Sin el cliente oficial: para mandar justo lo que un cliente honrado no mandaría ───────────

const sha256 = async (value: string) => Buffer.from(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))).toString("base64url");

export const VERIFIER = "verificador-de-prueba-con-longitud-de-sobra-0123456789";

export const form = (path: string, fields: Record<string, string>, headers: HeadersInit = {}) =>
  appFetch(`${ORIGIN}${path}`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", ...Object.fromEntries(new Headers(headers)) }, body: new URLSearchParams(fields) });

export const registerProgram = (body: unknown) =>
  appFetch(`${ORIGIN}/oauth2/register`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

export async function newProgram(redirect = REDIRECT_URI, name = "Asistente de prueba"): Promise<string> {
  const response = await registerProgram({ client_name: name, redirect_uris: [redirect] });
  const { client_id: id } = (await response.json()) as { client_id?: string };
  if (!id) throw new Error(`registro rechazado: ${response.status}`);
  return id;
}

/** Dirección de autorización correcta, con los cambios que se quieran (null quita el parámetro). */
export async function authorizeUrl(clientId: string, changes: Record<string, string | null> = {}): Promise<URL> {
  const url = new URL(`${ORIGIN}/oauth2/authorize`);
  const params: Record<string, string | null> = {
    response_type: "code",
    client_id: clientId,
    redirect_uri: REDIRECT_URI,
    state: "estado",
    scope: EVERY_SCOPE,
    code_challenge: await sha256(VERIFIER),
    code_challenge_method: "S256",
    resource: MCP_URL,
    ...changes,
  };
  for (const [name, value] of Object.entries(params)) if (value !== null) url.searchParams.set(name, value);
  return url;
}

/** Código recién emitido, sin canjear. */
export async function newCode(person: Person, clientId: string, scopes: readonly string[] = ["summary:read"]): Promise<string> {
  const query = await openAuthorization(await authorizeUrl(clientId), person);
  const back = new URL(await connectAssistant(await sessionOf(person), person.headers, { query, scopes }));
  return back.searchParams.get("code") ?? "";
}

export const redeem = (clientId: string, code: string, changes: Record<string, string> = {}) =>
  form("/oauth2/token", { grant_type: "authorization_code", client_id: clientId, code, redirect_uri: REDIRECT_URI, code_verifier: VERIFIER, resource: MCP_URL, ...changes });

export const refresh = (clientId: string, refreshToken: string, changes: Record<string, string> = {}) =>
  form("/oauth2/token", { grant_type: "refresh_token", client_id: clientId, refresh_token: refreshToken, resource: MCP_URL, ...changes });

export interface Tokens {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  scope: string;
}

export async function newTokens(person: Person, scopes: readonly string[] = ["summary:read"], clientId?: string): Promise<Tokens & { clientId: string }> {
  const id = clientId ?? (await newProgram());
  const response = await redeem(id, await newCode(person, id, scopes));
  if (!response.ok) throw new Error(`canje rechazado: ${response.status}`);
  return { ...((await response.json()) as Tokens), clientId: id };
}

/** Llamada suelta a `/mcp`, sin conexión previa. */
export const rpc = (token: string | null, body: unknown, headers: Record<string, string> = {}) =>
  appFetch(MCP_URL, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

export const callTool = (token: string | null, name: string, args: unknown = {}, headers: Record<string, string> = {}) =>
  rpc(token, { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }, headers);
