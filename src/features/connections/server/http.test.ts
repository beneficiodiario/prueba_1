import { afterEach, describe, expect, it, vi } from "vitest";
import { ConnectionError, providerGet } from "./http";

const stub = (respond: (url: string, init: RequestInit) => Response | Promise<Response>) => {
  const mock = vi.fn(async (url: URL | string, init: RequestInit = {}) => respond(String(url), init));
  vi.stubGlobal("fetch", mock);
  return mock;
};
const problem = (run: Promise<unknown>) => run.then(() => null, (e: unknown) => (e instanceof ConnectionError ? { problem: e.problem, text: `${e.message}${String(e.cause ?? "")}${e.stack}` } : e));

afterEach(() => vi.unstubAllGlobals());

describe("peticiones a los proveedores", () => {
  it("solo lee, sin seguir redirecciones y con tiempo máximo", async () => {
    const mock = stub(() => new Response("{}"));
    await providerGet("bitvavo", "/v2/balance", { "Bitvavo-Access-Key": "x" });
    const [url, init] = mock.mock.calls[0];
    expect(String(url)).toBe("https://api.bitvavo.com/v2/balance");
    expect(init).toMatchObject({ method: "GET", redirect: "manual", cache: "no-store" });
    expect(init?.signal).toBeInstanceOf(AbortSignal);
    expect(init?.body).toBeUndefined();
  });

  it("no sale del servidor del proveedor aunque la ruta lo intente", async () => {
    const mock = stub(() => new Response("{}"));
    for (const path of ["https://otro.example/v2", "//otro.example/v2", "http://api.bitvavo.com/v2"]) {
      expect(await problem(providerGet("bitvavo", path))).toMatchObject({ problem: "format" });
    }
    expect(mock).not.toHaveBeenCalled();
  });

  it("una redirección es un error, no otra petición", async () => {
    const mock = stub(() => new Response(null, { status: 302, headers: { location: "https://otro.example/" } }));
    expect(await problem(providerGet("indexa", "/users/me"))).toMatchObject({ problem: "format" });
    expect(mock).toHaveBeenCalledTimes(1);
  });

  it("un fallo de red no cuenta la dirección, que puede llevar la clave", async () => {
    stub((url) => Promise.reject(new TypeError(`fetch failed ${url}`)));
    const failed = await problem(providerGet("ibkr", "/x?t=CODIGO-SECRETO"));
    expect(failed).toMatchObject({ problem: "down" });
    expect(JSON.stringify(failed)).not.toContain("CODIGO-SECRETO");
  });

  it("corta una respuesta enorme", async () => {
    const chunk = new Uint8Array(1024 * 1024);
    let sent = 0;
    stub(() => new Response(new ReadableStream({ pull: (c) => (sent++ < 40 ? c.enqueue(chunk) : c.close()) })));
    expect(await problem(providerGet("bit2me", "/v1/x"))).toMatchObject({ problem: "format" });
    expect(sent).toBeLessThan(20);
  });
});
