import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { setupTestDb } from "@/test/db";

/**
 * Configuración de better-auth tal y como corre en producción (NODE_ENV=production,
 * URL https y detrás de un proxy): límites de intentos, cookies y orígenes de confianza.
 * Se importa una instancia nueva de `@/lib/auth` con ese entorno.
 */
const PUBLIC_URL = "https://caudal.example.com";
type Auth = (typeof import("@/lib/auth"))["auth"];
let auth: Auth;

beforeAll(async () => {
  await setupTestDb();
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("BETTER_AUTH_URL", PUBLIC_URL);
  vi.stubEnv("TRUSTED_PROXIES", "10.0.0.0/8");
  vi.resetModules();
  ({ auth } = await import("@/lib/auth"));
});

afterAll(() => {
  vi.unstubAllEnvs();
});

function post(path: string, body: unknown, headers: Record<string, string> = {}) {
  return auth.handler(
    new Request(`${PUBLIC_URL}/api/auth${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
    }),
  );
}

describe("better-auth en producción", () => {
  it("las cookies de sesión son __Secure-, Secure, HttpOnly y SameSite=Lax", async () => {
    const res = await post(
      "/sign-up/email",
      { name: "Ana", email: "ana-prod@example.test", password: "clave-segura-ana-1" },
      { "x-forwarded-for": "203.0.113.10" },
    );
    expect(res.status).toBe(200);
    const cookie = res.headers.getSetCookie().find((c) => c.includes("session_token="));
    expect(cookie).toBeDefined();
    expect(cookie).toMatch(/^__Secure-controldiario.session_token=/);
    expect(cookie).toMatch(/;\s*Secure/i);
    expect(cookie).toMatch(/;\s*HttpOnly/i);
    expect(cookie).toMatch(/;\s*SameSite=Lax/i);
  });

  it("limita los intentos de acceso por IP del cliente (customRules: /sign-in/email 8 por minuto)", async () => {
    const attempt = (xff: string) =>
      post("/sign-in/email", { email: "nadie@example.test", password: "incorrecta-123" }, { "x-forwarded-for": xff });

    // El proxy de confianza (10.x) añade su IP: el cliente es 198.51.100.7.
    const statuses: number[] = [];
    for (let i = 0; i < 9; i += 1) statuses.push((await attempt("198.51.100.7, 10.0.0.2")).status);
    expect(statuses.slice(0, 8).every((s) => s === 401)).toBe(true);
    expect(statuses[8]).toBe(429);

    // Otro cliente detrás del mismo proxy tiene su propio contador (no un cubo compartido).
    expect((await attempt("198.51.100.8, 10.0.0.2")).status).toBe(401);
  });

  it("limita la petición de restablecer contraseña (3 cada 5 minutos)", async () => {
    const ask = () =>
      post("/request-password-reset", { email: "nadie@example.test", redirectTo: "/restablecer" }, { "x-forwarded-for": "198.51.100.9" });
    const spy = vi.spyOn(console, "info").mockImplementation(() => undefined);
    try {
      const statuses = [(await ask()).status, (await ask()).status, (await ask()).status, (await ask()).status];
      expect(statuses).toEqual([200, 200, 200, 429]);
    } finally {
      spy.mockRestore();
    }
  });

  it("no confía en https://localhost ni capacitor://localhost para redirigir con el token", async () => {
    // (En Vitest better-auth desactiva su comprobación de origen por petición: se consulta el contexto.)
    const ctx = await auth.$context;
    expect(ctx.trustedOrigins).toContain(PUBLIC_URL);
    for (const url of ["https://localhost/robar", "capacitor://localhost/robar", "https://evil.example/x"]) {
      expect(ctx.isTrustedOrigin(url, { allowRelativePaths: true }), url).toBe(false);
    }
    expect(ctx.isTrustedOrigin(`${PUBLIC_URL}/restablecer`, { allowRelativePaths: true })).toBe(true);
    expect(ctx.isTrustedOrigin("/restablecer", { allowRelativePaths: true })).toBe(true);
  });

  it("vincula Google solo a cuentas locales con el correo verificado", async () => {
    const ctx = await auth.$context;
    expect(ctx.options.account?.accountLinking).toMatchObject({ trustedProviders: ["google"], requireLocalEmailVerified: true });
  });
});
