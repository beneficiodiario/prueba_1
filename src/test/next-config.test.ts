import { afterEach, describe, expect, it, vi } from "vitest";

async function headersFor(nodeEnv: string) {
  vi.stubEnv("NODE_ENV", nodeEnv);
  vi.resetModules();
  const { default: config } = await import("../../next.config");
  const rules = (await config.headers?.()) ?? [];
  // Las que valen para todo el sitio: la CSP va en su propia regla, que deja fuera las guías (ver ads.test.ts).
  const all = rules.filter((r) => r.source === "/:path*" || r.source.startsWith("/((?!"));
  return new Map(all.flatMap((r) => r.headers).map((h) => [h.key, h.value]));
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("cabeceras de seguridad (next.config.ts)", () => {
  it("producción: HSTS, CORP, sin 'unsafe-eval' ni websockets", async () => {
    const h = await headersFor("production");
    expect(h.get("Strict-Transport-Security")).toMatch(/max-age=\d{8}/);
    expect(h.get("Cross-Origin-Resource-Policy")).toBe("same-origin");
    expect(h.get("X-Frame-Options")).toBe("DENY");
    const csp = h.get("Content-Security-Policy") ?? "";
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).not.toContain("'unsafe-eval'");
    expect(csp).not.toMatch(/connect-src[^;]*ws:/);
  });

  it("solo los recursos públicos (y la foto de un perfil público) se pueden cargar desde otro origen", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.resetModules();
    const { default: config } = await import("../../next.config");
    const rules = (await config.headers?.()) ?? [];
    const crossOrigin = rules
      .filter((r) => r.headers.some((h) => h.key === "Cross-Origin-Resource-Policy" && h.value === "cross-origin"))
      .map((r) => r.source);
    expect(crossOrigin).toContain("/api/public/avatar/:handle");
    expect(crossOrigin.filter((s) => s.startsWith("/api/"))).toEqual(["/api/public/avatar/:handle"]);
  });

  it("el enlace de un gasto dividido no sale como Referer ni se indexa: su regla va después de la general y la pisa", async () => {
    vi.resetModules();
    const { default: config } = await import("../../next.config");
    const rules = (await config.headers?.()) ?? [];
    const own = rules.findIndex((r) => r.source === "/reparto/:path*");
    expect(own).toBeGreaterThan(rules.findIndex((r) => r.source === "/:path*"));
    expect(rules[own].headers).toEqual([
      { key: "Referrer-Policy", value: "no-referrer" },
      { key: "X-Robots-Tag", value: "noindex, nofollow" },
    ]);
  });

  it("desarrollo: no envía HSTS (fijaría HTTPS para localhost en el navegador)", async () => {
    const h = await headersFor("development");
    expect(h.has("Strict-Transport-Security")).toBe(false);
    expect(h.get("Content-Security-Policy")).toBeDefined();
  });
});
