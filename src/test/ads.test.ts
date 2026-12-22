import { readFileSync } from "node:fs";
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NATIVE_UA_MARKER } from "@/components/pwa/platform";
import { ADS_NONCE_HEADER, ADSENSE_CLIENT, adSlot, isAdPath } from "@/lib/ads";
import { AUTH_COOKIE_PREFIX } from "@/lib/auth-shared";
import { APP_CSP } from "@/lib/csp";
import { routes } from "@/lib/site";
import { config, proxy } from "@/proxy";
import nextConfig from "../../next.config";

/** Anuncios solo en las guías públicas, sin sesión y fuera de la app nativa. */

const GUIDE = routes.guides.expenses;
const SLOT = "1234567890";
const visit = (path: string, headers: Record<string, string> = {}) => proxy(new NextRequest(`http://localhost:3000${path}`, { headers }));
/** Cabecera que recibe la página (Next la devuelve con este prefijo). */
const nonceOf = (response: Response) => response.headers.get(`x-middleware-request-${ADS_NONCE_HEADER}`);
const cspOf = (response: Response) => response.headers.get("content-security-policy");

afterEach(() => vi.unstubAllEnvs());

describe("interruptor", () => {
  it("apagado sin variable o con un valor que no es un número de bloque", () => {
    for (const value of ["", "  ", "on", "ca-pub-123", "12 34"]) {
      vi.stubEnv("ADSENSE_SLOT", value);
      expect(adSlot(), value).toBeNull();
      expect(cspOf(visit(GUIDE))).toBe(APP_CSP);
      expect(nonceOf(visit(GUIDE))).toBeNull();
    }
  });

  it("el editor de ads.txt es el del código", () => {
    expect(readFileSync("public/ads.txt", "utf8").trim()).toBe(`google.com, ${ADSENSE_CLIENT.replace("ca-", "")}, DIRECT, f08c47fec0942fa0`);
  });
});

describe("con los anuncios encendidos", () => {
  it("la guía recibe un nonce nuevo en cada visita y la política que pide Google", () => {
    vi.stubEnv("ADSENSE_SLOT", SLOT);
    const [a, b] = [visit(GUIDE), visit(GUIDE)];
    const nonce = nonceOf(a);
    expect(nonce).toBeTruthy();
    expect(nonceOf(b)).not.toBe(nonce);
    expect(cspOf(a)).toContain(`script-src 'nonce-${nonce}' 'unsafe-inline' 'unsafe-eval' 'strict-dynamic' https: http:`);
    expect(cspOf(a)).toContain("frame-ancestors 'none'");
  });

  it("nunca con la sesión iniciada ni dentro de la app nativa, aunque la cabecera llegue de fuera", () => {
    vi.stubEnv("ADSENSE_SLOT", SLOT);
    const visits: Record<string, string>[] = [
      { cookie: `${AUTH_COOKIE_PREFIX}.session_token=abc.def` },
      { cookie: `__Secure-${AUTH_COOKIE_PREFIX}.session_token=abc.def` },
      { "user-agent": `Mozilla/5.0 (Linux; Android 16) ${NATIVE_UA_MARKER}` },
    ];
    for (const headers of visits) {
      const response = visit(GUIDE, { ...headers, [ADS_NONCE_HEADER]: "inventado" });
      expect(cspOf(response), JSON.stringify(headers)).toBe(APP_CSP);
      expect(nonceOf(response)).toBeNull();
    }
  });
});

describe("política de seguridad de cada página", () => {
  it("el proxy cubre todas las guías", () => {
    for (const path of Object.values(routes.guides)) {
      expect(isAdPath(path)).toBe(true);
      expect(config.matcher).toContain(path);
    }
    for (const path of [routes.home, routes.login, routes.app, routes.legal.privacy]) expect(isAdPath(path)).toBe(false);
  });

  it("next.config pone la de la app en todo lo demás, y nada en las guías", async () => {
    const rules = (await nextConfig.headers?.()) ?? [];
    const withCsp = rules.filter((rule) => rule.headers.some((h) => h.key === "Content-Security-Policy"));
    expect(withCsp).toHaveLength(1);
    const source = new RegExp(`^${withCsp[0].source}$`);
    for (const path of ["/", "/login", "/app", "/app/movimientos", "/legal/cookies", "/u/ana", "/api/wallets", `${GUIDE}/otra`]) expect(source.test(path), path).toBe(true);
    for (const path of Object.values(routes.guides)) expect(source.test(path), path).toBe(false);
  });
});
