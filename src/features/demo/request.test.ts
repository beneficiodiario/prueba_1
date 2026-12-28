import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { AUTH_COOKIE_PREFIX } from "@/lib/auth-shared";
import { LANG_COOKIE } from "@/lib/i18n";
import { routes } from "@/lib/site";
import { config, proxy } from "@/proxy";

const SESSION = `${AUTH_COOKIE_PREFIX}.session_token=inventada`;
const visit = (to: string, headers: Record<string, string> = {}) => proxy(new NextRequest(`http://localhost:3000${to}`, { headers }));
/** Cabecera que recibe la página (Next la devuelve con este prefijo). */
const received = (response: Response, name: string) => response.headers.get(`x-middleware-request-${name}`);

describe("la petición de la demo", () => {
  it("llega sin la sesión de quien la tenga: solo con el idioma", () => {
    expect(config.matcher).toContain(routes.demo);
    const response = visit(routes.demo, { cookie: `${SESSION}; ${LANG_COOKIE}=en; otra=1`, authorization: "Bearer x", "accept-language": "es-ES" });
    expect(received(response, "cookie")).toBe(`${LANG_COOKIE}=en`);
    expect(received(response, "authorization")).toBeNull();
    expect(response.headers.get("location")).toBeNull();
    expect(response.headers.get("set-cookie")).toBeNull();
  });

  it("sin idioma elegido va con el del navegador, así que nadie mira el de la cuenta", () => {
    expect(received(visit(routes.demo, { cookie: SESSION, "accept-language": "en-GB" }), "cookie")).toBe(`${LANG_COOKIE}=en`);
    expect(received(visit(routes.demo), "cookie")).toBe(`${LANG_COOKIE}=es`);
  });

  it("no abre nada de la zona privada", () => {
    for (const to of [routes.app, routes.sample, routes.settings, `${routes.accounts}/casa`]) {
      expect(new URL(visit(to, { referer: `http://localhost:3000${routes.demo}` }).headers.get("location") ?? "").pathname, to).toBe(routes.login);
    }
    // Las que se pueden compartir enseñan su resumen público, no la pantalla.
    expect(visit(routes.transactions).headers.get("x-middleware-rewrite")).toMatch(/\/funciones\/movimientos$/);
  });
});
