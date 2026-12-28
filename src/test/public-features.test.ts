import { existsSync } from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { NATIVE_UA_MARKER } from "@/components/pwa/platform";
import { AUTH_COOKIE_PREFIX } from "@/lib/auth-shared";
import { FEATURE_PATHS, featureRoute, featureSlug, isFeaturePath } from "@/lib/public-features";
import { routes } from "@/lib/site";
import { config, proxy } from "@/proxy";

/** Quién ve el resumen público de una pantalla de la aplicación, quién la pantalla y quién tiene que entrar. */

const ORIGIN = "http://localhost:3000";
const SESSION = { cookie: `${AUTH_COOKIE_PREFIX}.session_token=inventada` };
const visit = (to: string, headers: Record<string, string> = {}, method = "GET") => proxy(new NextRequest(`${ORIGIN}${to}`, { headers, method }));
const rewrittenTo = (response: Response) => response.headers.get("x-middleware-rewrite")?.replace(ORIGIN, "") ?? null;
const redirectedTo = (response: Response) => response.headers.get("location")?.replace(ORIGIN, "") ?? null;
const loginFor = (to: string) => `${routes.login}?next=${encodeURIComponent(to)}`;

describe("enlaces a pantallas de la aplicación", () => {
  it("cada dirección es una pantalla de verdad", () => {
    for (const to of FEATURE_PATHS) expect(existsSync(path.join("src/app/(app)", to, "page.tsx")), to).toBe(true);
  });

  it("sin sesión enseñan su resumen sin cambiar de dirección", () => {
    for (const to of FEATURE_PATHS) {
      const response = visit(to);
      expect(rewrittenTo(response), to).toBe(featureRoute(to));
      expect(redirectedTo(response), to).toBeNull();
    }
  });

  it("también a los robots de las redes, y con lo que estas y las invitaciones añaden al enlace", () => {
    const to = routes.assistants;
    expect(rewrittenTo(visit(to, { "user-agent": "WhatsApp/2.24" }))).toBe(featureRoute(to));
    // Los que usan `fetch` de Node mandan `cors` sin decir de dónde vienen.
    expect(rewrittenTo(visit(to, { "sec-fetch-mode": "cors" }))).toBe(featureRoute(to));
    expect(rewrittenTo(visit(to, {}, "HEAD"))).toBe(featureRoute(to));
    for (const query of ["ref=abcd2345", "fbclid=x", "utm_source=x&utm_medium=y", "igsh=x", "gclid=x", "mc_cid=x&mc_eid=y"]) {
      expect(rewrittenTo(visit(`${to}?${query}`)), query).toBe(`${featureRoute(to)}?${query}`);
    }
  });

  it("con sesión son la pantalla de siempre", () => {
    for (const to of FEATURE_PATHS) {
      const response = visit(to, SESSION);
      expect(rewrittenTo(response), to).toBeNull();
      expect(redirectedTo(response), to).toBeNull();
    }
  });

  it("llevan al acceso si vienen de un aviso o un acceso directo, de la app del móvil o de la aplicación abierta con la sesión caducada", () => {
    const to = routes.transactions;
    for (const query of ["nuevo=gasto", "editar=1", "ref=abcd2345&mes=2026-12"]) {
      expect(redirectedTo(visit(`${to}?${query}`)), query).toBe(loginFor(`${to}?${query}`));
    }
    expect(redirectedTo(visit(to, { "user-agent": `Mozilla/5.0 ${NATIVE_UA_MARKER}` }))).toBe(loginFor(to));
    expect(redirectedTo(visit(to, { "sec-fetch-site": "same-origin", "sec-fetch-mode": "cors", "sec-fetch-dest": "empty" }))).toBe(loginFor(to));
    expect(redirectedTo(visit(to, {}, "POST"))).toBe(loginFor(to));
    // Pulsar un enlace en la portada es navegar, aunque pase por el service worker (que borra el destino).
    expect(rewrittenTo(visit(to, { "sec-fetch-site": "same-origin", "sec-fetch-mode": "navigate", "sec-fetch-dest": "empty" }))).toBe(featureRoute(to));
  });

  it("el resto de la zona privada sigue pidiendo entrar", () => {
    for (const to of [routes.settings, routes.plan, `${routes.accounts}/casa`, `${routes.investments}/btc`, `${routes.assistants}/autorizar`, `${routes.links}/wise`]) {
      expect(isFeaturePath(to), to).toBe(false);
      expect(redirectedTo(visit(to)), to).toBe(loginFor(to));
    }
    expect(redirectedTo(visit(routes.app))).toBe(routes.login);
  });

  it("la ruta interna no se ve: lleva a la dirección de la pantalla", () => {
    expect(config.matcher).toContain("/funciones/:path+");
    for (const to of FEATURE_PATHS) {
      const response = visit(`/funciones/${featureSlug(to)}?ref=abcd2345`);
      expect(response.status).toBe(308);
      expect(redirectedTo(response)).toBe(`${to}?ref=abcd2345`);
    }
    // Las que no existen dan la 404 de siempre.
    expect(redirectedTo(visit("/funciones/ajustes"))).toBeNull();
    expect(rewrittenTo(visit("/funciones/ajustes"))).toBeNull();
  });
});
