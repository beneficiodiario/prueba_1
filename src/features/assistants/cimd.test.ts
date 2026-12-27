import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { MCP_URL, ORIGIN, REDIRECT_URI, TestProvider, appFetch, authorizeUrl, connect, form, openAuthorization, redeem, refresh, signUpPerson, type Person } from "@/test/assistants";
import { kv, setupTestDb } from "@/test/db";

vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
const fetchDocument = vi.hoisted(() => vi.fn<(url: RequestInfo | URL) => Promise<Response>>());
vi.mock("@better-auth/cimd/node", () => ({ fetchClientMetadataResource: fetchDocument }));

import { readAssistantRequest } from "./grants";

/** Un programa que se identifica con la dirección de su ficha pública, sin registrarse. */
const CLIENT_ID = "https://asistente.example.test/oauth/client.json";
const card = { client_id: CLIENT_ID, client_name: "Asistente con ficha", redirect_uris: [REDIRECT_URI], token_endpoint_auth_method: "none", grant_types: ["authorization_code", "refresh_token"], response_types: ["code"] };
const serve = (body: unknown) => fetchDocument.mockImplementation(async () => Response.json(body));
/** Cualquier dirección responde con su propia ficha, que además prohíbe guardarla: se vuelve a pedir en cada uso. */
const serveAny = () => fetchDocument.mockImplementation(async (url) => Response.json({ ...card, client_id: String(url) }, { headers: { "cache-control": "no-store" } }));
const cardOf = (host: string) => `https://${host}.example.test/oauth/client.json`;
/** Lo que ve la persona al abrir la petición de ese programa desde esa IP. */
const open = async (clientId: string, ip: string) => {
  const response = await appFetch(await authorizeUrl(clientId), { headers: { "x-forwarded-for": ip }, redirect: "manual" });
  return new URL(response.headers.get("location") ?? "about:blank", ORIGIN).searchParams;
};
const later = async <T>(ms: number, run: () => Promise<T>): Promise<T> => {
  vi.useFakeTimers({ now: Date.now() + ms, toFake: ["Date"] });
  try {
    return await run();
  } finally {
    vi.useRealTimers();
  }
};

let person: Person;
beforeAll(async () => {
  await setupTestDb();
  person = await signUpPerson();
});
beforeEach(() => fetchDocument.mockReset());

describe("programas que se identifican con su ficha pública (CIMD)", () => {
  it("se conectan sin registrarse, con el nombre de la ficha", async () => {
    serve(card);
    const provider = new TestProvider(REDIRECT_URI, "otro nombre", CLIENT_ID);
    const { client } = await connect(person, ["summary:read"], provider);
    expect(provider.registered?.client_id).toBe(CLIENT_ID);
    expect((await client.callTool({ name: "get_overview", arguments: {} })).isError).toBeFalsy();
    const query = await openAuthorization(await authorizeUrl(CLIENT_ID), person);
    expect(await readAssistantRequest(query)).toMatchObject({ name: "Asistente con ficha", host: "asistente.example.test" });
  });

  it("una ficha de otro, sin la dirección de retorno pedida o que no responde no llega a la pantalla de permiso", async () => {
    const bad = "https://otra.example.test/oauth/client.json";
    const attempt = async (changes: Record<string, string> = {}) => {
      const response = await appFetch(await authorizeUrl(bad, changes), { headers: person.headers, redirect: "manual" });
      const location = new URL(response.headers.get("location") ?? "about:blank", ORIGIN);
      expect(location.pathname).toBe("/app/asistentes/autorizar");
      expect(location.searchParams.get("error")).toBeTruthy();
    };
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    serve(card);
    await attempt();
    fetchDocument.mockRejectedValue(new Error("sin red"));
    await attempt();
    serve({ ...card, client_id: bad });
    await attempt({ redirect_uri: "https://malo.example.test/cb" });
    log.mockRestore();
  });

  it("si la ficha exige firmar, no se le da un token sin firma", async () => {
    const signed = "https://firmado.example.test/oauth/client.json";
    serve({ ...card, client_id: signed, token_endpoint_auth_method: "private_key_jwt", jwks: { keys: [{ kty: "EC", crv: "P-256", kid: "1", alg: "ES256", x: "f83OJ3D2xF1Bg8vub9tLe1gHMzV76e8Tus9uPHvRVEU", y: "x_FEzRu9m36HLN_tue659LNpXW6pCyStikYjKIWI5a0" }] } });
    const { connectAssistant } = await import("./grants");
    const { sessionOf } = await import("@/test/assistants");
    const query = await openAuthorization(await authorizeUrl(signed), person);
    const back = new URL(await connectAssistant(await sessionOf(person), person.headers, { query, scopes: ["summary:read"] }));
    const response = await redeem(signed, back.searchParams.get("code") ?? "", { resource: MCP_URL });
    expect(response.ok).toBe(false);
    expect(await kv.keys("mcp:client:*")).toContain(`mcp:client:${signed}`);
  });
});

describe("nadie sin cuenta puede hacernos descargar fichas sin freno", () => {
  it("al canjear, renovar o retirar no se busca la de un programa desconocido, se nombre como se nombre", async () => {
    serveAny();
    const unknown = cardOf("desconocido");
    const claims = (payload: object) => `e30.${Buffer.from(JSON.stringify(payload)).toString("base64url")}.x`;
    const assertion = { client_assertion_type: "urn:ietf:params:oauth:client-assertion-type:jwt-bearer", grant_type: "refresh_token", refresh_token: "x" };
    const responses = [
      await redeem(unknown, "x"),
      await refresh(unknown, "x"),
      await form("/oauth2/revoke", { client_id: unknown, token: "x" }),
      await form("/oauth2/token", { ...assertion, client_assertion: claims({ sub: unknown }) }),
      await form("/oauth2/token", { ...assertion, client_assertion: claims({ iss: unknown }) }),
    ];
    for (const response of responses) {
      expect(response.status).toBe(401);
      expect(await response.json()).toMatchObject({ error: "invalid_client" });
    }
    const basic = await form("/oauth2/token", { grant_type: "refresh_token", refresh_token: "x" }, { authorization: `Basic ${btoa(`${encodeURIComponent(unknown)}:x`)}` });
    expect(basic.ok).toBe(false);
    expect(fetchDocument).not.toHaveBeenCalled();
    expect(await kv.get(`mcp:client:${unknown}`)).toBeNull();
  });

  it("al autorizar, cada IP tiene un tope de programas nuevos; los que ya se conocen y las demás IP siguen igual", async () => {
    serveAny();
    for (let i = 0; i < 20; i++) expect((await open(cardOf(`nuevo${i}`), "192.0.2.1")).get("error")).toBeNull();
    fetchDocument.mockClear();
    expect((await open(cardOf("nuevo20"), "192.0.2.1")).get("error")).toBe("temporarily_unavailable");
    expect(fetchDocument).not.toHaveBeenCalled();
    expect((await open(cardOf("nuevo0"), "192.0.2.1")).get("error")).toBeNull();
    expect((await open(cardOf("nuevo20"), "192.0.2.2")).get("error")).toBeNull();
  });

  it("unos pocos programas que piden su ficha sin parar no dejan sin sitio a los demás", async () => {
    serveAny();
    const noisy = [0, 1, 2, 3, 4].map((i) => cardOf(`ruido${i}`));
    for (const id of noisy) await open(id, "192.0.2.3");
    for (const id of noisy) for (let i = 0; i < 30; i++) await refresh(id, "x");
    expect(fetchDocument.mock.calls.length).toBeGreaterThan(120);
    expect((await open(cardOf("tranquilo"), "192.0.2.4")).get("error")).toBeNull();
  });

  it("un programa que nadie conecta se olvida en un día aunque se vuelva a leer su ficha; uno conectado, no", async () => {
    serveAny();
    const [idle, used] = [cardOf("suelto"), cardOf("conectado")];
    await open(idle, "192.0.2.5");
    await connect(person, ["summary:read"], new TestProvider(REDIRECT_URI, "x", used));
    for (const id of [idle, used]) await open(id, "192.0.2.5");
    await later(25 * 3600_000, async () => {
      expect(await kv.get(`mcp:client:${idle}`)).toBeNull();
      expect(await kv.get(`mcp:client:${used}`)).not.toBeNull();
    });
  });
});
