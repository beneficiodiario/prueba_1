import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { IMAGES_KEY, SETTINGS_KEY, USER_KEY_NAMES, kv, tables, userKey } from "@/lib/db";
import { ApiError, handleApi, isSameOriginRequest, parseOrThrow } from "@/server/api";
import { purgeUserData } from "@/server/purge";
import { createTestUser, setupTestDb } from "@/test/db";

const APP = "http://localhost:3000";

function req(method: string, headers: Record<string, string> = {}, url = `${APP}/api/wallets`) {
  return new Request(url, { method, headers, body: method === "GET" || method === "HEAD" ? undefined : "{}" });
}

describe("isSameOriginRequest (CSRF en Route Handlers)", () => {
  it("deja pasar siempre los métodos de lectura", () => {
    expect(isSameOriginRequest(req("GET", { origin: "https://evil.example", "sec-fetch-site": "cross-site" }))).toBe(true);
    expect(isSameOriginRequest(req("HEAD", { "sec-fetch-site": "cross-site" }))).toBe(true);
  });

  it("acepta fetch del propio origen", () => {
    expect(isSameOriginRequest(req("POST", { "sec-fetch-site": "same-origin", origin: APP }))).toBe(true);
    // Navegador antiguo sin Sec-Fetch-*: basta con que Origin coincida con el host.
    expect(isSameOriginRequest(req("DELETE", { origin: APP, host: "localhost:3000" }))).toBe(true);
    // Detrás de un proxy: el host público llega en X-Forwarded-Host.
    expect(
      isSameOriginRequest(
        new Request("http://127.0.0.1:3000/api/wallets", {
          method: "PATCH",
          headers: { origin: "https://caudal.example.com", "x-forwarded-host": "caudal.example.com", host: "127.0.0.1:3000" },
          body: "{}",
        }),
      ),
    ).toBe(true);
  });

  it("acepta los orígenes configurados (URL pública y TRUSTED_ORIGINS)", () => {
    vi.stubEnv("TRUSTED_ORIGINS", "https://otro.example.com");
    try {
      expect(isSameOriginRequest(req("POST", { origin: "https://otro.example.com", "sec-fetch-site": "cross-site" }))).toBe(true);
      expect(isSameOriginRequest(req("POST", { origin: APP, "sec-fetch-site": "same-site" }))).toBe(true);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("rechaza peticiones de otros sitios y de subdominios hermanos", () => {
    expect(isSameOriginRequest(req("POST", { origin: "https://evil.example", "sec-fetch-site": "cross-site" }))).toBe(false);
    expect(isSameOriginRequest(req("POST", { origin: "http://evil.localhost:3000", "sec-fetch-site": "same-site" }))).toBe(false);
    expect(isSameOriginRequest(req("POST", { origin: "null" }))).toBe(false);
    expect(isSameOriginRequest(req("POST", { origin: "not a url" }))).toBe(false);
    // Formulario de otro sitio sin Origin (p. ej. política de referrer estricta) pero con Sec-Fetch-Site.
    expect(isSameOriginRequest(req("POST", { "sec-fetch-site": "same-site" }))).toBe(false);
    expect(isSameOriginRequest(req("POST", { "sec-fetch-site": "cross-site" }))).toBe(false);
  });

  it("acepta clientes que no son navegador (sin Origin ni Sec-Fetch-*)", () => {
    expect(isSameOriginRequest(req("POST"))).toBe(true);
  });
});

describe("handleApi", () => {
  it("responde 403 sin ejecutar el handler si la petición viene de otro sitio", async () => {
    const fn = vi.fn(async () => ({ ok: true }));
    const handler = handleApi(fn);
    const res = await handler(req("POST", { origin: "https://evil.example", "sec-fetch-site": "cross-site" }), undefined);
    expect(res.status).toBe(403);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(fn).not.toHaveBeenCalled();
    const ok = await handler(req("POST", { origin: APP, "sec-fetch-site": "same-origin" }), undefined);
    expect(ok.status).toBe(200);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("nunca deja que se cachee una respuesta, tampoco las de error", async () => {
    const zod = handleApi(async () => z.object({ a: z.string() }).parse({}));
    const api = handleApi(async () => parseOrThrow(z.object({ a: z.string() }), {}));
    const status = handleApi(async () => {
      throw new ApiError(404, "No encontrado.");
    });
    const crash = handleApi(async () => {
      throw new Error("detalle interno: SQLITE_CONSTRAINT user_id");
    });
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      for (const [handler, code] of [
        [zod, 400],
        [api, 400],
        [status, 404],
        [crash, 500],
      ] as const) {
        const res = await handler(req("GET"), undefined);
        expect(res.status).toBe(code);
        expect(res.headers.get("Cache-Control")).toBe("no-store");
        const body = (await res.json()) as { error: string };
        expect(body.error).not.toMatch(/SQLITE|interno/);
      }
    } finally {
      spy.mockRestore();
    }
  });
});

describe("baja de la cuenta: cobertura del borrado", () => {
  it("la lista de claves del usuario incluye todas las tablas, las preferencias y las fotos", () => {
    const tableNames = Object.values(tables).map((t) => t.name);
    expect(tableNames.length).toBeGreaterThan(5);
    expect(new Set(tableNames).size).toBe(tableNames.length);
    for (const name of [...tableNames, SETTINGS_KEY, IMAGES_KEY]) expect(USER_KEY_NAMES).toContain(name);
  });

  it("purgeUserData borra TODO lo del usuario (también claves futuras) y nada de los demás", async () => {
    await setupTestDb();
    const ana = await createTestUser();
    const luis = await createTestUser();
    for (const userId of [ana, luis]) {
      for (const table of Object.values(tables)) {
        await kv.hset(userKey(userId, table.name), { fila: { id: "fila", userId } });
      }
      await kv.set(userKey(userId, SETTINGS_KEY), { userId, baseCurrency: "EUR" });
      await kv.hset(userKey(userId, IMAGES_KEY), { "foto.jpg": "AAAA" });
      // Una clave que el código todavía no conoce: el borrado debe llevársela igualmente.
      await kv.set(userKey(userId, "tabla-futura"), { secreto: true });
    }

    await purgeUserData(ana);

    expect(await kv.keys(`${userKey(ana, "")}*`)).toEqual([]);
    const rest = await kv.keys(`${userKey(luis, "")}*`);
    expect(rest.length).toBe(Object.values(tables).length + 3);
    // Repetir la baja no falla.
    await expect(purgeUserData(ana)).resolves.toBeUndefined();
  });

  it("las claves de usuario rechazan identificadores que podrían salirse de su espacio", () => {
    for (const bad of ["", "a:b", "*", "u 1", "../x", "a".repeat(65)]) {
      expect(() => userKey(bad, "tx"), bad).toThrow();
    }
    expect(userKey("iZOP0fwT6mCfQBRr2ZESUF5EM3S0xx10", "tx")).toBe("u:iZOP0fwT6mCfQBRr2ZESUF5EM3S0xx10:tx");
  });
});
