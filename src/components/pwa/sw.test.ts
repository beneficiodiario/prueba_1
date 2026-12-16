import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { describe, expect, it } from "vitest";
import { stampServiceWorker } from "./sw-source";

/**
 * Carga la parte pura de src/components/pwa/sw.js (entre los marcadores @classify) en un
 * contexto aislado y prueba la regla "nunca guardar datos privados".
 */
type Kind = "bypass" | "navigate" | "static" | "ocr";
interface SwPolicy {
  classifyRequest(req: {
    url: string;
    method: string;
    mode?: string;
    origin: string;
    headers?: Record<string, string | null | undefined>;
  }): Kind;
  isCacheableResponse(res: { status: number; type?: string; headers: { get(name: string): string | null } }): boolean;
  staleCaches(names: string[]): string[];
  cacheName(kind: string): string;
  CACHE_LIMITS: Record<string, number>;
}

const source = readFileSync(path.resolve(process.cwd(), "src/components/pwa/sw.js"), "utf8");

function loadPolicy(): SwPolicy {
  const start = source.indexOf("/* @classify:start");
  const end = source.indexOf("/* @classify:end */");
  if (start === -1 || end === -1) throw new Error("Faltan los marcadores @classify en src/components/pwa/sw.js");
  const code = source.slice(start, end);
  const sandbox: Record<string, unknown> = { URL };
  vm.createContext(sandbox);
  vm.runInContext(
    `${code}\nthis.policy = { classifyRequest, isCacheableResponse, staleCaches, cacheName, CACHE_LIMITS };`,
    sandbox,
  );
  return sandbox.policy as SwPolicy;
}

const sw = loadPolicy();
const ORIGIN = "https://caudal.example.com";
const get = (url: string, extra: Partial<Parameters<SwPolicy["classifyRequest"]>[0]> = {}) =>
  sw.classifyRequest({ url: `${ORIGIN}${url}`, method: "GET", mode: "cors", origin: ORIGIN, ...extra });

function headers(map: Record<string, string>) {
  const lower = Object.fromEntries(Object.entries(map).map(([k, v]) => [k.toLowerCase(), v]));
  return { get: (name: string) => lower[name.toLowerCase()] ?? null };
}

describe("sw.js · classifyRequest", () => {
  it("nunca intercepta la API (ni siquiera navegaciones como el callback OAuth)", () => {
    expect(get("/api/transactions")).toBe("bypass");
    expect(get("/api/receipts/abc/image")).toBe("bypass");
    expect(get("/api")).toBe("bypass");
    expect(get("/api/auth/callback/google?code=x", { mode: "navigate" })).toBe("bypass");
  });

  it("ignora todo lo que no sea GET", () => {
    for (const method of ["POST", "PUT", "PATCH", "DELETE", "post"]) {
      expect(get("/_next/static/chunks/app.js", { method })).toBe("bypass");
      expect(get("/app", { method, mode: "navigate" })).toBe("bypass");
    }
  });

  it("ignora otros orígenes y esquemas de extensiones", () => {
    expect(sw.classifyRequest({ url: "https://cdn.other.com/_next/static/x.js", method: "GET", origin: ORIGIN })).toBe("bypass");
    expect(sw.classifyRequest({ url: "chrome-extension://abc/script.js", method: "GET", origin: ORIGIN })).toBe("bypass");
    expect(sw.classifyRequest({ url: "moz-extension://abc/x.js", method: "GET", origin: ORIGIN })).toBe("bypass");
    expect(sw.classifyRequest({ url: "no es una url", method: "GET", origin: ORIGIN })).toBe("bypass");
  });

  it("las navegaciones son solo red (nunca caché)", () => {
    expect(get("/app", { mode: "navigate" })).toBe("navigate");
    expect(get("/app/movimientos?nuevo=gasto", { mode: "navigate" })).toBe("navigate");
    expect(get("/", { mode: "navigate" })).toBe("navigate");
  });

  it("no toca las peticiones RSC ni el HTML de la app pedido por fetch", () => {
    expect(get("/app", { headers: { rsc: "1" } })).toBe("bypass");
    expect(get("/app/inversiones?_rsc=abc")).toBe("bypass");
    expect(get("/app")).toBe("bypass");
    expect(get("/app/ajustes")).toBe("bypass");
  });

  it("cachea solo estáticos inmutables, OCR, iconos y fuentes", () => {
    expect(get("/_next/static/chunks/main-abc123.js")).toBe("static");
    expect(get("/_next/static/media/outfit.woff2")).toBe("static");
    expect(get("/icons/icon-192.png")).toBe("static");
    expect(get("/fonts/inter.woff2")).toBe("static");
    expect(get("/tesseract/tesseract-core-simd.wasm")).toBe("ocr");
    expect(get("/tesseract/lang/spa.traineddata.gz")).toBe("ocr");
    expect(get("/fonts/readme.txt")).toBe("bypass");
    expect(get("/manifest.webmanifest")).toBe("bypass");
    expect(get("/_next/image?url=%2Fx.png&w=64&q=75")).toBe("bypass");
  });

  it("no cachea peticiones parciales (Range)", () => {
    expect(get("/tesseract/tesseract-core.wasm", { headers: { range: "bytes=0-100" } })).toBe("bypass");
  });
});

describe("sw.js · isCacheableResponse", () => {
  const ok = (h: Record<string, string> = {}, extra: { status?: number; type?: string } = {}) =>
    sw.isCacheableResponse({
      status: extra.status ?? 200,
      type: extra.type ?? "basic",
      headers: headers({ "content-type": "application/javascript", ...h }),
    });

  it("acepta estáticos públicos e inmutables", () => {
    expect(ok({ "cache-control": "public, max-age=31536000, immutable" })).toBe(true);
    expect(ok()).toBe(true);
  });

  it("rechaza respuestas privadas, con cookies o no almacenables", () => {
    expect(ok({ "cache-control": "private, max-age=0" })).toBe(false);
    expect(ok({ "cache-control": "no-store" })).toBe(false);
    expect(ok({ "Cache-Control": "max-age=0, No-Store" })).toBe(false);
    expect(ok({ "set-cookie": "session=abc" })).toBe(false);
    expect(ok({ vary: "Cookie" })).toBe(false);
    expect(ok({ vary: "Accept-Encoding, Authorization" })).toBe(false);
  });

  it("rechaza HTML y RSC aunque parezcan públicos", () => {
    expect(ok({ "content-type": "text/html; charset=utf-8" })).toBe(false);
    expect(ok({ "content-type": "text/x-component" })).toBe(false);
  });

  it("rechaza errores, redirecciones y respuestas opacas o de otro origen", () => {
    expect(ok({}, { status: 404 })).toBe(false);
    expect(ok({}, { status: 206 })).toBe(false);
    expect(ok({}, { status: 0, type: "opaque" })).toBe(false);
    expect(ok({}, { type: "cors" })).toBe(false);
    expect(ok({}, { type: "opaqueredirect" })).toBe(false);
  });

  it("no confunde no-store con otras directivas", () => {
    expect(ok({ "cache-control": "public, no-transform" })).toBe(true);
  });
});

describe("sw.js · versiones de caché", () => {
  it("borra solo cachés propias de otras versiones", () => {
    const current = [sw.cacheName("static"), sw.cacheName("ocr"), sw.cacheName("shell")];
    const stale = sw.staleCaches([...current, "controldiario-static-v0", "controldiario-ocr-old", "otra-app-cache"]);
    expect(stale).toEqual(["controldiario-static-v0", "controldiario-ocr-old"]);
  });

  it("limita el tamaño de cada caché", () => {
    expect(sw.CACHE_LIMITS.static).toBeGreaterThan(0);
    expect(sw.CACHE_LIMITS.ocr).toBeGreaterThan(0);
  });

  it("el fichero no usa importScripts ni eval", () => {
    expect(source).not.toMatch(/importScripts\s*\(/);
    expect(source).not.toMatch(/\beval\s*\(/);
    expect(source).not.toMatch(/new Function/);
  });
});

describe("sw.js · aviso de versión nueva", () => {
  it("cambia con cada despliegue y no toca el código", () => {
    const a = stampServiceWorker(source, "aaa111");
    expect(a).not.toBe(stampServiceWorker(source, "bbb222"));
    expect(a.endsWith(source)).toBe(true);
    expect(stampServiceWorker(source, "aaa111")).toBe(a);
    expect(stampServiceWorker(source, undefined)).toBe(stampServiceWorker(source, " "));
  });
});
