import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { MCP_URL, ORIGIN, REDIRECT_URI, TestProvider, appFetch, authorizeUrl, connect, openAuthorization, redeem, signUpPerson, type Person } from "@/test/assistants";
import { kv, setupTestDb } from "@/test/db";

vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
const fetchDocument = vi.hoisted(() => vi.fn<(url: RequestInfo | URL) => Promise<Response>>());
vi.mock("@better-auth/cimd/node", () => ({ fetchClientMetadataResource: fetchDocument }));

import { readAssistantRequest } from "./grants";

/** Un programa que se identifica con la dirección de su ficha pública, sin registrarse. */
const CLIENT_ID = "https://asistente.example.test/oauth/client.json";
const card = { client_id: CLIENT_ID, client_name: "Asistente con ficha", redirect_uris: [REDIRECT_URI], token_endpoint_auth_method: "none", grant_types: ["authorization_code", "refresh_token"], response_types: ["code"] };
const serve = (body: unknown) => fetchDocument.mockImplementation(async () => Response.json(body));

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
