import { AsyncResource } from "node:async_hooks";
import { beforeAll, describe, expect, it, vi } from "vitest";
import {
  MCP_URL,
  ORIGIN,
  REDIRECT_URI,
  VERIFIER,
  appFetch,
  authorizeUrl,
  callTool,
  form,
  newCode,
  newProgram,
  newTokens,
  openAuthorization,
  redeem,
  refresh,
  registerProgram,
  sessionOf,
  signUpPerson,
  type Person,
  type Tokens,
} from "@/test/assistants";
import { kv, setupTestDb, tables } from "@/test/db";

vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

import { auth } from "@/lib/auth";
import { MemoryKV } from "@/lib/kv/memory";
import { connectAssistant, disconnectAssistant, listAssistants, readAssistantRequest, rejectAssistant } from "./grants";

let ana: Person;
let luis: Person;

beforeAll(async () => {
  await setupTestDb();
  [ana, luis] = await Promise.all([signUpPerson("ana"), signUpPerson("luis")]);
  return () => vi.useRealTimers();
});

const errorOf = async (response: Response) => ((await response.json()) as { error?: string }).error;
const authorize = async (url: URL, person: Person | null = ana) => {
  const response = await appFetch(url, { headers: person?.headers, redirect: "manual" });
  return { status: response.status, location: new URL(response.headers.get("location") ?? "about:blank", ORIGIN), response };
};

/** Con el reloj adelantado, sin parar los temporizadores de las bibliotecas. */
async function later<T>(ms: number, run: () => Promise<T>): Promise<T> {
  vi.useFakeTimers({ now: Date.now() + ms, toFake: ["Date"] });
  try {
    return await run();
  } finally {
    vi.useRealTimers();
  }
}

describe("descubrimiento", () => {
  it("anuncia PKCE, clientes públicos y las dos formas de identificarse, y nada que no exista", async () => {
    const resource = (await (await appFetch(`${ORIGIN}/.well-known/oauth-protected-resource/mcp`)).json()) as Record<string, unknown>;
    expect(resource).toMatchObject({ resource: MCP_URL, authorization_servers: [ORIGIN] });

    const server = (await (await appFetch(`${ORIGIN}/.well-known/oauth-authorization-server`)).json()) as Record<string, unknown>;
    expect(server).toMatchObject({
      issuer: ORIGIN,
      authorization_endpoint: `${ORIGIN}/oauth2/authorize`,
      token_endpoint: `${ORIGIN}/oauth2/token`,
      registration_endpoint: `${ORIGIN}/oauth2/register`,
      revocation_endpoint: `${ORIGIN}/oauth2/revoke`,
      code_challenge_methods_supported: ["S256"],
      response_types_supported: ["code"],
      client_id_metadata_document_supported: true,
      authorization_response_iss_parameter_supported: true,
    });
    expect(server.grant_types_supported).toEqual(["authorization_code", "refresh_token"]);
    for (const [name, value] of Object.entries(server)) {
      if (name.endsWith("_endpoint")) expect([`authorize`, `token`, `register`, `revoke`].map((p) => `${ORIGIN}/oauth2/${p}`), name).toContain(value);
    }
  });
});

describe("registro de un programa", () => {
  it("queda siempre como cliente público, diga lo que diga", async () => {
    const response = await registerProgram({
      client_name: "Prueba",
      redirect_uris: [REDIRECT_URI],
      token_endpoint_auth_method: "client_secret_basic",
      grant_types: ["client_credentials"],
      scope: "transactions:write",
      logo_uri: "https://ejemplo.example.test/logo.png",
      skip_consent: true,
    });
    const client = (await response.json()) as Record<string, unknown>;
    expect(response.ok).toBe(true);
    expect(client).toMatchObject({ token_endpoint_auth_method: "none", grant_types: ["authorization_code", "refresh_token"] });
    expect(client.client_secret).toBeUndefined();
    expect(JSON.stringify(client)).not.toContain("logo.png");
  });

  it("rechaza direcciones de retorno peligrosas, de más o que faltan, y lo que no es JSON", async () => {
    for (const redirects of [["javascript:alert(1)"], ["http://ejemplo.example.test/cb"], [REDIRECT_URI, "data:text/html,x"], [], Array(11).fill(REDIRECT_URI), [`https://x.example.test/${"a".repeat(500)}`], "x", undefined]) {
      const response = await registerProgram({ client_name: "Prueba", redirect_uris: redirects });
      expect(response.status, String(redirects)).toBe(400);
    }
    const raw = (body: string) => appFetch(`${ORIGIN}/oauth2/register`, { method: "POST", body });
    expect((await raw("no es json")).status).toBe(400);
    expect((await raw("[]")).status).toBe(400);
    expect((await raw(JSON.stringify({ client_name: "x".repeat(20_000), redirect_uris: [REDIRECT_URI] }))).status).toBe(413);
  });
});

describe("petición de acceso", () => {
  it("una dirección de retorno que no es la registrada nunca recibe nada", async () => {
    const clientId = await newProgram();
    for (const uri of ["https://malo.example.test/callback", `${REDIRECT_URI}/otra`, `${REDIRECT_URI}?x=1`, REDIRECT_URI.replace("https", "http"), REDIRECT_URI.toUpperCase()]) {
      const { status, location } = await authorize(await authorizeUrl(clientId, { redirect_uri: uri }));
      expect(status, uri).toBe(302);
      expect(location.pathname, uri).toBe("/app/asistentes/autorizar");
      expect(location.searchParams.get("error"), uri).toBeTruthy();
    }
  });

  it("sin PKCE, con PKCE sin cifrar, con otro destinatario o con un programa desconocido no llega a la pantalla de permiso", async () => {
    const clientId = await newProgram();
    const cases: Record<string, string | null>[] = [{ code_challenge: null }, { code_challenge_method: "plain" }, { resource: "https://otro.example.test/mcp" }, { response_type: "token" }, { client_id: "no-existe" }];
    for (const changes of cases) {
      const { location } = await authorize(await authorizeUrl(clientId, changes));
      // Tampoco se manda a nadie a la web del programa: cualquiera puede registrar uno.
      expect(location.origin + location.pathname, JSON.stringify(changes)).toBe(`${ORIGIN}/app/asistentes/autorizar`);
      expect(location.searchParams.get("error"), JSON.stringify(changes)).toBeTruthy();
    }
    const repeated = await authorizeUrl(clientId);
    repeated.searchParams.append("redirect_uri", "https://malo.example.test/callback");
    expect((await authorize(repeated)).location.searchParams.get("error")).toBe("invalid_request");
  });

  it("no concede nada por sí sola, ni con prompt=none ni si ya se aceptó antes", async () => {
    const clientId = await newProgram();
    await newTokens(ana, ["summary:read"], clientId);
    for (const prompt of ["none", "login", "consent"]) {
      const { location } = await authorize(await authorizeUrl(clientId, { prompt }));
      expect(location.pathname, prompt).toBe("/app/asistentes/autorizar");
      expect(location.searchParams.get("code")).toBeNull();
    }
  });

  it("sin sesión lleva a la misma pantalla, que tras entrar sirve igual, y no cambia cookies", async () => {
    const clientId = await newProgram();
    const { location, response } = await authorize(await authorizeUrl(clientId), null);
    expect(location.pathname).toBe("/app/asistentes/autorizar");
    expect(response.headers.getSetCookie()).toEqual([]);
    const query = location.search.slice(1);
    expect(await readAssistantRequest(query)).toMatchObject({ name: "Asistente de prueba", host: "asistente.example.test", kind: "unknown", known: null });
    const back = new URL(await connectAssistant(await sessionOf(ana), ana.headers, { query, scopes: ["summary:read"] }));
    expect(back.origin + back.pathname).toBe(REDIRECT_URI);
    expect(back.searchParams.get("state")).toBe("estado");
    expect(back.searchParams.get("iss")).toBe(ORIGIN);
    expect((await redeem(clientId, back.searchParams.get("code") ?? "")).ok).toBe(true);
  });

  it("si se toca cualquier parte de la petición, o pasa su plazo, deja de valer", async () => {
    const clientId = await newProgram();
    const query = await openAuthorization(await authorizeUrl(clientId, { scope: "summary:read" }), ana);
    const changed = (name: string, value: string) => {
      const params = new URLSearchParams(query);
      params.set(name, value);
      return params.toString();
    };
    const session = await sessionOf(ana);
    for (const bad of [changed("redirect_uri", "https://malo.example.test/cb"), changed("scope", "transactions:write"), changed("client_id", await newProgram()), "", "x=1"]) {
      expect(await readAssistantRequest(bad)).toBeNull();
      await expect(connectAssistant(session, ana.headers, { query: bad, scopes: ["summary:read"] })).rejects.toMatchObject({ status: 410 });
      await expect(rejectAssistant(ana.headers, bad)).rejects.toMatchObject({ status: 410 });
    }
    await later(31 * 60_000, async () => expect(await readAssistantRequest(query)).toBeNull());
  });

  it("solo se conceden permisos que se pidieron y se marcaron", async () => {
    const clientId = await newProgram();
    const query = await openAuthorization(await authorizeUrl(clientId, { scope: "summary:read" }), ana);
    const session = await sessionOf(ana);
    for (const scopes of [[], ["transactions:write"], ["admin"], ["offline_access"]]) {
      await expect(connectAssistant(session, ana.headers, { query, scopes })).rejects.toMatchObject({ status: 400 });
    }
    const tokens = await newTokens(ana, ["summary:read"], clientId);
    expect(tokens.scope.split(" ").sort()).toEqual(["offline_access", "summary:read"]);
    // Lo que no se marcó, aunque se pidiera, no entra.
    expect((await callTool(tokens.access_token, "add_transaction", { kind: "expense", amount: 1 })).status).toBe(403);
  });

  it("al decir que no, el programa lo sabe y no se guarda nada", async () => {
    const person = await signUpPerson("eva");
    const query = await openAuthorization(await authorizeUrl(await newProgram()), person);
    const back = new URL(await rejectAssistant(person.headers, query));
    expect(back.origin + back.pathname).toBe(REDIRECT_URI);
    expect(back.searchParams.get("error")).toBe("access_denied");
    expect(back.searchParams.get("code")).toBeNull();
    expect(await listAssistants(person.userId)).toEqual([]);
  });
});

describe("canje del código", () => {
  it("exige el mismo programa, la misma dirección, su PKCE y el mismo destinatario", async () => {
    const clientId = await newProgram();
    const other = await newProgram();
    const cases: Record<string, string>[] = [
      { code_verifier: VERIFIER.replace("0", "1") },
      { redirect_uri: "https://malo.example.test/callback" },
      { client_id: other },
      { resource: "https://otro.example.test/mcp" },
    ];
    for (const changes of cases) {
      const response = await redeem(clientId, await newCode(ana, clientId), changes);
      expect(response.status, JSON.stringify(changes)).toBeGreaterThanOrEqual(400);
      expect(await response.json()).not.toHaveProperty("access_token");
    }
    const code = await newCode(ana, clientId);
    const noVerifier = await form("/oauth2/token", { grant_type: "authorization_code", client_id: clientId, code, redirect_uri: REDIRECT_URI, resource: MCP_URL });
    expect(noVerifier.ok).toBe(false);
  });

  it("un código solo sirve una vez y durante dos minutos", async () => {
    const clientId = await newProgram();
    const code = await newCode(ana, clientId);
    const first = (await (await redeem(clientId, code)).json()) as Tokens;
    expect(await errorOf(await redeem(clientId, code))).toBe("invalid_grant");
    // Que alguien lo repita es señal de robo: también cae lo que se sacó con él.
    expect((await callTool(first.access_token, "get_overview")).status).toBe(401);

    const late = await newCode(ana, clientId);
    expect((await later(3 * 60_000, () => redeem(clientId, late))).ok).toBe(false);
  });

  it("dos canjes a la vez del mismo código: como mucho uno pasa", async () => {
    const clientId = await newProgram();
    const code = await newCode(ana, clientId);
    const results = await Promise.all([redeem(clientId, code), redeem(clientId, code), redeem(clientId, code)]);
    expect(results.filter((r) => r.ok).length).toBeLessThanOrEqual(1);
  });

  it("si se retira el acceso antes del canje, no hay token", async () => {
    const person = await signUpPerson("mar");
    const clientId = await newProgram();
    const code = await newCode(person, clientId);
    const [grant] = await listAssistants(person.userId);
    await disconnectAssistant(person.userId, grant.id);
    expect(await errorOf(await redeem(clientId, code))).toBe("invalid_grant");
  });
});

describe("renovación", () => {
  it("cambia los dos tokens y el anterior de renovación ya no vale; reutilizarlo corta la conexión", async () => {
    const person = await signUpPerson("sol");
    const first = await newTokens(person);
    expect(first.expires_in).toBe(3600);
    const second = (await (await refresh(first.clientId, first.refresh_token)).json()) as Tokens;
    expect(second.refresh_token).not.toBe(first.refresh_token);
    expect(second.access_token).not.toBe(first.access_token);
    expect((await callTool(second.access_token, "get_overview")).status).toBe(200);

    // Un reintento inmediato se rechaza sin castigar a quien va bien.
    expect(await errorOf(await refresh(first.clientId, first.refresh_token))).toBe("invalid_grant");
    expect((await callTool(second.access_token, "get_overview")).status).toBe(200);

    // Pasado el margen es un robo: ni el ladrón ni la copia buena siguen.
    await later(60_000, async () => {
      expect(await errorOf(await refresh(first.clientId, first.refresh_token))).toBe("invalid_grant");
      expect((await callTool(second.access_token, "get_overview")).status).toBe(401);
      expect((await refresh(first.clientId, second.refresh_token)).ok).toBe(false);
    });
  });

  it("no vale con otro programa, ni para pedir más permisos u otro destinatario, ni caducado", async () => {
    const person = await signUpPerson("rio");
    const tokens = await newTokens(person);
    expect((await refresh(await newProgram(), tokens.refresh_token)).ok).toBe(false);
    expect((await refresh(tokens.clientId, tokens.refresh_token, { scope: "summary:read transactions:write" })).ok).toBe(false);
    expect((await refresh(tokens.clientId, tokens.refresh_token, { resource: "https://otro.example.test/mcp" })).ok).toBe(false);
    // Uno por otro: el de acceso no renueva.
    expect((await refresh(tokens.clientId, tokens.access_token)).ok).toBe(false);
    // Nada de eso ha gastado el bueno.
    const renewed = (await (await refresh(tokens.clientId, tokens.refresh_token)).json()) as Tokens;
    expect(renewed.refresh_token).toBeTruthy();
    expect((await later(31 * 24 * 3600_000, () => refresh(tokens.clientId, renewed.refresh_token))).ok).toBe(false);
  });

  it("dos renovaciones a la vez: solo una pasa", async () => {
    const tokens = await newTokens(await signUpPerson("dos"));
    const results = await Promise.all([1, 2, 3].map(() => refresh(tokens.clientId, tokens.refresh_token)));
    expect(results.filter((r) => r.ok)).toHaveLength(1);
  });

  it("aplaza la fecha en la que la conexión caduca sola", async () => {
    const person = await signUpPerson("ale");
    const tokens = await newTokens(person);
    const [before] = await listAssistants(person.userId);
    await later(10 * 24 * 3600_000, async () => {
      expect((await refresh(tokens.clientId, tokens.refresh_token)).ok).toBe(true);
      const [after] = await listAssistants(person.userId);
      expect(after.expiresAt).toBeGreaterThan(before.expiresAt + 9 * 24 * 3600_000);
    });
    await later(45 * 24 * 3600_000, async () => expect(await listAssistants(person.userId)).toEqual([]));
  });
});

describe("retirar el acceso", () => {
  it("corta al momento ese asistente y no toca los demás ni los de otra persona", async () => {
    const person = await signUpPerson("ines");
    const [one, two, foreign] = [await newTokens(person), await newTokens(person), await newTokens(luis)];
    const grant = (await listAssistants(person.userId)).find((g) => g.clientId === one.clientId);
    if (!grant) throw new Error("sin permiso");
    await expect(disconnectAssistant(luis.userId, grant.id)).rejects.toMatchObject({ status: 404 });
    expect((await callTool(one.access_token, "get_overview")).status).toBe(200);

    await disconnectAssistant(person.userId, grant.id);
    expect((await callTool(one.access_token, "get_overview")).status).toBe(401);
    expect((await refresh(one.clientId, one.refresh_token)).ok).toBe(false);
    expect((await callTool(two.access_token, "get_overview")).status).toBe(200);
    expect((await callTool(foreign.access_token, "get_overview")).status).toBe(200);
    await expect(disconnectAssistant(person.userId, grant.id)).rejects.toMatchObject({ status: 404 });
  });

  it("al volver a conectarlo hay un solo asistente, con los permisos nuevos, y el token antiguo no conserva los que se quitaron", async () => {
    const person = await signUpPerson("noa");
    const clientId = await newProgram();
    const before = await newTokens(person, ["summary:read", "transactions:read"], clientId);
    expect((await callTool(before.access_token, "list_transactions")).status).toBe(200);
    await newTokens(person, ["summary:read"], clientId);
    expect(await listAssistants(person.userId)).toMatchObject([{ clientId, scopes: ["summary:read"] }]);
    expect((await callTool(before.access_token, "list_transactions")).status).toBe(403);
  });

  it("el propio programa puede renunciar a su token", async () => {
    const tokens = await newTokens(await signUpPerson("pau"));
    expect((await form("/oauth2/revoke", { token: tokens.refresh_token, client_id: tokens.clientId })).ok).toBe(true);
    expect((await refresh(tokens.clientId, tokens.refresh_token)).ok).toBe(false);
  });

  it("hay un tope de asistentes a la vez, y volver a conectar uno que ya está no lo gasta", async () => {
    const person = await signUpPerson("tope");
    const now = Date.now();
    const clientId = await newProgram();
    await newTokens(person, ["summary:read"], clientId);
    for (let i = 0; i < 19; i++) {
      await tables.assistantGrants.put(person.userId, { id: `g${i}`, userId: person.userId, name: "x", clientId: `c${i}`, host: "x.example.test", scopes: ["summary:read"], createdAt: now, lastUsedAt: null, expiresAt: now + 60_000 });
    }
    await expect(newCode(person, await newProgram())).rejects.toMatchObject({ status: 409 });
    await expect(newCode(person, clientId)).resolves.toBeTruthy();
  });
});

describe("a la vez que la persona cambia algo", () => {
  const pause = () => new Promise((done) => setTimeout(done, 300));

  /** Justo antes de la primera escritura en una clave con `part`, deja que `other` avance todo lo que pueda. */
  function meanwhile(method: "hsetIfExists" | "atomic", part: string, other: () => Promise<unknown>) {
    const { hsetIfExists, atomic } = MemoryKV.prototype;
    // Es otra petición: no hereda el contexto de la que se interrumpe.
    const start = AsyncResource.bind(other);
    let started: Promise<unknown> | null = null;
    const interrupt = async (keys: string[]) => {
      if (started || !keys.some((key) => key.includes(part))) return;
      started = start();
      await Promise.race([started, pause()]);
    };
    const spy =
      method === "atomic"
        ? vi.spyOn(MemoryKV.prototype, "atomic").mockImplementation(async function (this: MemoryKV, ops) {
            await interrupt(ops.map((op) => op.key));
            return atomic.call(this, ops);
          })
        : vi.spyOn(MemoryKV.prototype, "hsetIfExists").mockImplementation(async function (this: MemoryKV, key, field, value) {
            await interrupt([key]);
            return hsetIfExists.call(this, key, field, value);
          });
    return async () => {
      expect(started).not.toBeNull();
      await started;
      spy.mockRestore();
    };
  }

  it.each(["una consulta", "una renovación"])("un permiso que se está quitando no vuelve por culpa de %s", async (what) => {
    const person = await signUpPerson("carrera");
    const clientId = await newProgram();
    const tokens = await newTokens(person, ["summary:read", "transactions:write"], clientId);
    const narrowed = meanwhile("hsetIfExists", person.userId, () => newCode(person, clientId, ["summary:read"]));
    const response = await (what === "una consulta" ? callTool(tokens.access_token, "get_overview") : refresh(clientId, tokens.refresh_token));
    expect(response.ok).toBe(true);
    await narrowed();
    expect(await listAssistants(person.userId)).toMatchObject([{ scopes: ["summary:read"] }]);
  });

  it("restablecer la contraseña también corta lo que se estaba conectando en ese momento", async () => {
    const person = await signUpPerson("robo");
    const clientId = await newProgram();
    const user = await (await auth.$context).internalAdapter.findUserById(person.userId);
    if (!user) throw new Error("sin cuenta");
    const put = tables.assistantGrants.put.bind(tables.assistantGrants);
    let reset: Promise<void> | undefined;
    const spy = vi.spyOn(tables.assistantGrants, "put").mockImplementation(async (...args) => {
      reset = Promise.resolve(auth.options.emailAndPassword.onPasswordReset({ user }));
      await Promise.race([reset, pause()]);
      return put(...args);
    });
    const code = await newCode(person, clientId);
    await reset;
    spy.mockRestore();
    expect(await listAssistants(person.userId)).toEqual([]);
    expect(await errorOf(await redeem(clientId, code))).toBe("invalid_grant");
  });

  it("borrar la cuenta durante una renovación no deja tokens sueltos", async () => {
    const person = await signUpPerson("adios");
    const tokens = await newTokens(person);
    const deleted = meanwhile("atomic", "mcp:rt:", () => auth.api.deleteUser({ body: { password: "una-clave-larga-1" }, headers: person.headers }));
    await refresh(tokens.clientId, tokens.refresh_token);
    await deleted();
    expect(await kv.keys(`mcp:user:${person.userId}`)).toEqual([]);
    for (const key of [...(await kv.keys("mcp:rt:*")), ...(await kv.keys("mcp:at:*"))]) expect(await kv.get(key)).not.toMatchObject({ userId: person.userId });
  });
});

describe("lo que se guarda", () => {
  it("ni códigos ni tokens aparecen en claro en ninguna parte de la base de datos", async () => {
    const person = await signUpPerson("hash");
    const clientId = await newProgram();
    const code = await newCode(person, clientId);
    const secrets = [code];
    const dump = async () => {
      const parts: string[] = [];
      for (const key of await kv.keys("*")) {
        parts.push(key);
        for (const read of [() => kv.get(key), () => kv.hgetall(key), () => kv.smembers(key)]) parts.push(JSON.stringify(await read().catch(() => null)));
      }
      return parts.join("\n");
    };
    expect(await dump()).not.toContain(code);
    const tokens = (await (await redeem(clientId, code)).json()) as Tokens;
    const renewed = (await (await refresh(clientId, tokens.refresh_token)).json()) as Tokens;
    for (const t of [tokens, renewed]) secrets.push(t.access_token, t.refresh_token, t.access_token.slice("velora_at_".length), t.refresh_token.slice("velora_rt_".length));
    const all = await dump();
    expect(all).toContain(person.userId);
    for (const secret of secrets) expect(all.includes(secret)).toBe(false);
  });
});
