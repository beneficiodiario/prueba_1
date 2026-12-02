import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { auth } from "@/lib/auth";
import { isDemoOutboxEnabled, readDemoOutbox } from "@/server/mailer";
import { setupTestDb } from "@/test/db";
import { DELETE, GET, HEAD, OPTIONS, PATCH, POST, PUT } from "@/app/api/dev/outbox/route";

beforeAll(async () => {
  await setupTestDb();
});

const saved = { DEMO_OUTBOX: process.env.DEMO_OUTBOX, VERCEL_ENV: process.env.VERCEL_ENV };
afterEach(() => {
  for (const [name, value] of Object.entries(saved)) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
  vi.restoreAllMocks();
});

let ip = 0;
/** Cada llamada usa una IP distinta para no chocar con el límite de uso (salvo que se pida una). */
const call = (email: string | null, fromIp = `10.0.0.${++ip}`) =>
  POST(
    new Request("http://localhost:3000/api/dev/outbox", {
      method: "POST",
      headers: { "x-forwarded-for": fromIp, "content-type": "application/json" },
      body: JSON.stringify(email === null ? {} : { email }),
    }),
    undefined,
  );

/** Pide un código (como la pantalla de acceso) sin ensuciar la salida de los tests. */
async function requestCode(email: string) {
  vi.spyOn(console, "info").mockImplementation(() => undefined);
  await auth.api.sendVerificationOTP({ body: { email, type: "sign-in" } });
  vi.mocked(console.info).mockRestore();
}

describe("cuándo está encendido el buzón de demostración", () => {
  const env = (vars: Record<string, string>) => vars as unknown as NodeJS.ProcessEnv;

  it("en desarrollo (y tests) sin correo real, encendido por defecto; DEMO_OUTBOX=0 lo apaga", () => {
    expect(isDemoOutboxEnabled(env({ NODE_ENV: "development" }))).toBe(true);
    expect(isDemoOutboxEnabled(env({ NODE_ENV: "test" }))).toBe(true);
    expect(isDemoOutboxEnabled(env({ NODE_ENV: "development", DEMO_OUTBOX: "0" }))).toBe(false);
  });

  it("nunca con correo real configurado", () => {
    expect(isDemoOutboxEnabled(env({ NODE_ENV: "development", DEMO_OUTBOX: "1", BREVO_API_KEY: "clave-de-prueba" }))).toBe(false);
    expect(isDemoOutboxEnabled(env({ NODE_ENV: "development", MAIL_TRANSPORT: "smtp", SMTP_URL: "smtp://x" }))).toBe(false);
  });

  it("en producción (next start) solo con DEMO_OUTBOX=1 y la app en localhost", () => {
    const local = { NODE_ENV: "production", DEMO_OUTBOX: "1", BETTER_AUTH_URL: "http://localhost:3100" };
    expect(isDemoOutboxEnabled(env(local))).toBe(true);
    expect(isDemoOutboxEnabled(env({ ...local, BETTER_AUTH_URL: "", NEXT_PUBLIC_APP_URL: "http://127.0.0.1:3000" }))).toBe(true);
    expect(isDemoOutboxEnabled(env({ ...local, BETTER_AUTH_URL: "http://[::1]:3000" }))).toBe(true);
    expect(isDemoOutboxEnabled(env({ ...local, BETTER_AUTH_URL: "http://caudal.localhost" }))).toBe(true);
    // Servidor público propio con DEMO_OUTBOX=1 copiado: apagado.
    expect(isDemoOutboxEnabled(env({ ...local, BETTER_AUTH_URL: "https://caudal.example.com" }))).toBe(false);
    expect(isDemoOutboxEnabled(env({ ...local, BETTER_AUTH_URL: "http://localhost.example.com" }))).toBe(false);
    expect(isDemoOutboxEnabled(env({ NODE_ENV: "production", BETTER_AUTH_URL: "http://localhost:3100" }))).toBe(false);
    expect(isDemoOutboxEnabled(env({ NODE_ENV: "production", DEMO_OUTBOX: "1" }))).toBe(false);
  });

  it("en producción nunca con la base de datos en la nube, aunque la dirección sea local (un .env.local copiado a un servidor)", () => {
    const copied = {
      NODE_ENV: "production",
      DEMO_OUTBOX: "1",
      BETTER_AUTH_URL: "http://localhost:3000",
      BD_DB_KV_REST_API_URL: "https://ejemplo.upstash.io",
      BD_DB_KV_REST_API_TOKEN: "token-de-prueba",
    };
    expect(isDemoOutboxEnabled(env(copied))).toBe(false);
    // Con el almacén en fichero (pruebas e2e), sí.
    expect(isDemoOutboxEnabled(env({ ...copied, KV_DRIVER: "file" }))).toBe(true);
    // En desarrollo, con la base en la nube, sigue encendido: es la demo local.
    expect(isDemoOutboxEnabled(env({ ...copied, NODE_ENV: "development" }))).toBe(true);
  });

  it("con cualquier otro NODE_ENV (o sin él) está apagado", () => {
    expect(isDemoOutboxEnabled(env({}))).toBe(false);
    expect(isDemoOutboxEnabled(env({ NODE_ENV: "staging", DEMO_OUTBOX: "1" }))).toBe(false);
  });
});

describe("POST /api/dev/outbox (modo demo)", () => {
  it("devuelve el último código enviado a ese correo, sin caché", async () => {
    await requestCode("demo@example.test");
    const res = await call("Demo@Example.test");
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const { code } = (await res.json()) as { code: string };
    expect(code).toMatch(/^\d{6}$/);
    expect((await readDemoOutbox("demo@example.test"))?.subject).toContain(code);
    // Es el código de verdad: sirve para entrar.
    const signedIn = await auth.api.signInEmailOTP({ body: { email: "demo@example.test", otp: code } });
    expect(signedIn.user.email).toBe("demo@example.test");
  });

  it("responde 404 con un mensaje si aún no hay código, y 400 si el correo no es válido", async () => {
    const none = await call("nadie@example.test");
    expect(none.status).toBe(404);
    expect(((await none.json()) as { error: string }).error).toMatch(/Aún no hay ningún código/);
    expect((await call("no-es-un-correo")).status).toBe(400);
    expect((await call(null)).status).toBe(400);
  });

  it("fuera del modo demo responde 404 sin cuerpo ni pistas", async () => {
    await requestCode("apagado@example.test");
    process.env.DEMO_OUTBOX = "0";
    expect(isDemoOutboxEnabled()).toBe(false);
    const res = await call("apagado@example.test");
    expect(res.status).toBe(404);
    expect(await res.text()).toBe("");
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });

  it("es imposible activarlo en Vercel (producción o vista previa), aunque se fuerce DEMO_OUTBOX=1", async () => {
    await requestCode("prod@example.test");
    process.env.DEMO_OUTBOX = "1";
    process.env.VERCEL_ENV = "production";
    expect(isDemoOutboxEnabled()).toBe(false);
    expect(isDemoOutboxEnabled({ DEMO_OUTBOX: "1", VERCEL_ENV: "production", NODE_ENV: "development" } as unknown as NodeJS.ProcessEnv)).toBe(false);
    expect(isDemoOutboxEnabled({ DEMO_OUTBOX: "1", VERCEL_ENV: "preview", NODE_ENV: "production" } as unknown as NodeJS.ProcessEnv)).toBe(false);
    expect(isDemoOutboxEnabled({ DEMO_OUTBOX: "1", VERCEL: "1", NODE_ENV: "development" } as unknown as NodeJS.ProcessEnv)).toBe(false);
    const res = await call("prod@example.test");
    expect(res.status).toBe(404);
    expect(await res.text()).toBe("");
    // Tampoco se guardan correos nuevos en el buzón de demostración: sin correo real el código
    // no llega a nadie, y la petición responde con un error en vez de «enviado».
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    await expect(requestCode("prod-2@example.test")).rejects.toMatchObject({ body: { code: "EMAIL_SEND_FAILED" } });
    delete process.env.VERCEL_ENV;
    expect(await readDemoOutbox("prod-2@example.test")).toBeNull();
  });

  it("limita las peticiones por IP", async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 21; i += 1) statuses.push((await call(`limite-${i}@example.test`, "10.9.9.9")).status);
    expect(statuses.slice(0, 20).every((s) => s === 404)).toBe(true); // sin código, pero atendidas
    expect(statuses[20]).toBe(429);
  });

  it("limita también por correo, aunque cambie la IP (X-Forwarded-For se puede falsificar)", async () => {
    await requestCode("limite-correo@example.test");
    const statuses: number[] = [];
    for (let i = 0; i < 11; i += 1) statuses.push((await call("limite-correo@example.test")).status);
    expect(statuses.slice(0, 10).every((s) => s === 200)).toBe(true);
    expect(statuses[10]).toBe(429);
  });

  it("los demás métodos: 405 con el modo demo; 404 sin cuerpo con él apagado", async () => {
    const res = GET();
    expect(res.status).toBe(405);
    process.env.DEMO_OUTBOX = "0";
    for (const handler of [GET, HEAD, PUT, PATCH, DELETE, OPTIONS]) {
      const off = handler();
      expect(off.status).toBe(404);
      expect(await off.text()).toBe("");
    }
  });

  it("nunca escribe el código en los registros", async () => {
    const logs: unknown[][] = [];
    for (const level of ["log", "info", "warn", "error", "debug"] as const) {
      vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
        logs.push(args);
      });
    }
    await auth.api.sendVerificationOTP({ body: { email: "registro@example.test", type: "sign-in" } });
    const sendLogs = logs.length; // el transporte "log" de desarrollo imprime el correo: es el propio envío
    const res = await call("registro@example.test");
    const { code } = (await res.json()) as { code: string };
    await call("otro@example.test");
    await call("x");
    expect(logs.slice(sendLogs).some((args) => JSON.stringify(args).includes(code))).toBe(false);
  });
});
