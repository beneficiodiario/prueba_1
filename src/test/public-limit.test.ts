import { NextRequest } from "next/server";
import { afterEach, describe, expect, it } from "vitest";
import { clientIpFrom } from "@/lib/client-ip";
import { LINK_HITS_PER_MINUTE, PUBLIC_HITS_PER_MINUTE, isPublicLimitedPath, resetPublicLimit, takePublicHit } from "@/server/public-limit";
import { config, proxy } from "@/proxy";

const env = (vars: Record<string, string>) => vars as unknown as NodeJS.ProcessEnv;

afterEach(() => resetPublicLimit());

describe("IP del visitante (mismo criterio que el acceso)", () => {
  it("en Vercel solo se fía de su cabecera propia, no de X-Forwarded-For", () => {
    const h = new Headers({ "x-forwarded-for": "6.6.6.6", "x-vercel-forwarded-for": "203.0.113.5" });
    expect(clientIpFrom(h, env({ VERCEL: "1" }))).toBe("203.0.113.5");
    expect(clientIpFrom(new Headers({ "x-forwarded-for": "6.6.6.6" }), env({ VERCEL: "1" }))).toBe("desconocida");
    expect(clientIpFrom(new Headers({ "x-forwarded-for": "6.6.6.6", "x-real-ip": "198.51.100.1" }), env({ VERCEL: "1" }))).toBe(
      "198.51.100.1",
    );
  });

  it("IP_ADDRESS_HEADERS manda; fuera de Vercel sin configurar, la primera de X-Forwarded-For", () => {
    const h = new Headers({ "cf-connecting-ip": "192.0.2.7", "x-forwarded-for": "6.6.6.6, 10.0.0.1" });
    expect(clientIpFrom(h, env({ IP_ADDRESS_HEADERS: "cf-connecting-ip" }))).toBe("192.0.2.7");
    expect(clientIpFrom(h, env({}))).toBe("6.6.6.6");
  });
});

describe("límite por IP de las páginas públicas (en memoria)", () => {
  it("cubre perfil, invitación, sus imágenes y la foto pública; no el resto", () => {
    for (const path of ["/u/ana", "/u/ana/opengraph-image", "/u/ana/twitter-image", "/r/abcdefgh", "/r/abcdefgh/opengraph-image", "/unirse/abc", "/reparto/abc", "/api/public/avatar/ana"]) {
      expect(isPublicLimitedPath(path)).toBe(true);
    }
    for (const path of ["/", "/app", "/login", "/api/profile/avatar", "/registro"]) expect(isPublicLimitedPath(path)).toBe(false);
    expect(config.matcher).toEqual(expect.arrayContaining(["/app/:path*", "/u/:path*", "/r/:path*", "/unirse/:path*", "/reparto/:path*", "/api/public/:path*"]));
  });

  it(`${PUBLIC_HITS_PER_MINUTE} por minuto e IP; después 429 hasta que pasa la ventana`, () => {
    const now = 1_000_000;
    for (let i = 0; i < PUBLIC_HITS_PER_MINUTE; i++) expect(takePublicHit("1.1.1.1", now).ok).toBe(true);
    const blocked = takePublicHit("1.1.1.1", now + 1000);
    expect(blocked.ok).toBe(false);
    expect(blocked.retryAfterSec).toBe(59);
    expect(takePublicHit("2.2.2.2", now).ok).toBe(true);
    expect(takePublicHit("1.1.1.1", now + 60_001).ok).toBe(true);
  });

  it("un gasto dividido se cuenta además por enlace, y una sola IP no lo agota para las demás", () => {
    const get = (path: string, ip: string) => proxy(new NextRequest(`http://localhost:3000${path}`, { headers: { "x-forwarded-for": ip } })).status;
    for (let i = 0; i < PUBLIC_HITS_PER_MINUTE * 3; i++) get("/reparto/uno", "203.0.113.1");
    expect(get("/reparto/uno", "203.0.113.1")).toBe(429);
    expect(get("/reparto/uno?quien=a", "203.0.113.2")).toBe(200);
    // Ya van 121: muchas direcciones distintas sí llegan al tope del enlace, y solo de ese.
    for (let i = PUBLIC_HITS_PER_MINUTE + 1; i < LINK_HITS_PER_MINUTE; i++) expect(get("/reparto/uno", `198.51.100.${i}`)).toBe(200);
    expect(get("/reparto/uno", "192.0.2.1")).toBe(429);
    expect(get("/reparto/dos", "192.0.2.1")).toBe(200);
  });

  it("el proxy corta con 429 antes de llegar a la página, por IP", () => {
    const get = (path: string, ip: string) =>
      proxy(new NextRequest(`http://localhost:3000${path}`, { headers: { "x-forwarded-for": ip } }));
    const paths = ["/u/ana", "/u/ana/opengraph-image", "/r/abcdefgh", "/api/public/avatar/ana?v=1"];
    for (let i = 0; i < PUBLIC_HITS_PER_MINUTE; i++) expect(get(paths[i % paths.length]!, "203.0.113.9").status).toBe(200);
    const res = get("/u/otra", "203.0.113.9");
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toMatch(/^\d+$/);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(get("/u/otra", "203.0.113.10").status).toBe(200);
    // La zona privada sigue igual: sin cookie, al login (y no cuenta para el límite).
    const app = get("/app/ajustes", "203.0.113.9");
    expect(app.status).toBe(307);
    expect(app.headers.get("location")).toContain("/login?next=%2Fapp%2Fajustes");
  });
});
