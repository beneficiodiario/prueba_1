import { createHash } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { MAIL_LIMIT_CODES, MAIL_SEND_FAILED } from "@/features/auth/errors";
import { clientIpSetupWarning } from "@/features/auth/ip-setup";
import { auth, derivedAuthSecret } from "@/lib/auth";
import { kv } from "@/lib/kv";
import {
  MAIL_IP_DAILY_LIMIT,
  MAIL_RECIPIENT_LIMITS,
  MAIL_RECIPIENT_TOTAL_LIMITS,
  MailLimitError,
  emailHash,
  readDemoOutbox,
  sendMail,
  takeSendFailure,
} from "@/server/mailer";
import { setupTestDb } from "@/test/db";

/**
 * Endurecimiento del acceso: topes de correo (A1), coste en comandos de Redis (A2),
 * buzón de demostración (A3), cota de intentos de código (A4), usuarios duplicados (A5),
 * aviso de IP (A6) y secreto derivado (A7).
 */

beforeAll(async () => {
  await setupTestDb();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

interface ThrownAPIError {
  statusCode?: number;
  body?: { code?: string };
}

async function errorOf(promise: Promise<unknown>): Promise<ThrownAPIError | null> {
  try {
    await promise;
    return null;
  } catch (error) {
    return error as ThrownAPIError;
  }
}

/** Silencia la consola (el transporte "log" escribe el correo) y devuelve lo escrito. */
function captureConsole(): unknown[][] {
  const logs: unknown[][] = [];
  for (const level of ["log", "info", "warn", "error", "debug"] as const) {
    vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
      logs.push(args);
    });
  }
  return logs;
}

type OtpType = "sign-in" | "forget-password" | "email-verification";
const sendCode = (email: string, type: OtpType = "sign-in") => auth.api.sendVerificationOTP({ body: { email, type } });

async function lastCode(email: string): Promise<string> {
  const mail = await readDemoOutbox(email);
  const match = /(\d{6})/.exec(mail?.subject ?? "");
  if (!match) throw new Error("No hay código en el buzón de demostración");
  return match[1];
}

/** Correos que se han intentado enviar (sin contar las consultas de remitentes a Brevo). */
const sends = (mock: { mock: { calls: unknown[][] } }) => mock.mock.calls.filter(([url]) => String(url).endsWith("/smtp/email")).length;

const wrongCode = (code: string, k: number) => String((Number(code) + k) % 1_000_000).padStart(6, "0");

// ── A1 · Topes de envío de correo ────────────────────────────────────────────

describe("topes de envío de correo", () => {
  it("cada dirección recibe como mucho 5 correos cada 15 minutos (sin contar dos veces cada envío)", async () => {
    captureConsole();
    const email = "tope@example.test";
    for (let i = 0; i < MAIL_RECIPIENT_LIMITS.short.max; i += 1) await sendCode(i % 2 ? email : "TOPE@Example.test");
    expect(await kv.get(`mail:to:15m:${emailHash(email)}`)).toBe(5);
    const capped = await errorOf(sendCode(email));
    expect(capped?.statusCode).toBe(429);
    expect(capped?.body?.code).toBe(MAIL_LIMIT_CODES.recipient);
    // La clave lleva la huella del correo, nunca la dirección.
    expect((await kv.keys("mail:to:*")).some((k) => k.includes("tope@"))).toBe(false);
  });

  it("vale igual exista o no la cuenta, y también para el enlace de restablecer contraseña", async () => {
    captureConsole();
    // Sin cuenta: no se envía nada, pero cuenta (si no, el tope revelaría qué correos existen).
    for (let i = 0; i < 5; i += 1) await sendCode("fantasma@example.test", "forget-password");
    expect((await errorOf(sendCode("fantasma@example.test", "forget-password")))?.body?.code).toBe(MAIL_LIMIT_CODES.recipient);

    await auth.api.signUpEmail({ body: { name: "Rita", email: "rita@example.test", password: "clave-segura-rita-1" } });
    const ask = () => auth.api.requestPasswordReset({ body: { email: "rita@example.test", redirectTo: "/restablecer" } });
    for (let i = 0; i < 5; i += 1) await ask();
    const capped = await errorOf(ask());
    expect(capped?.statusCode).toBe(429);
    expect(capped?.body?.code).toBe(MAIL_LIMIT_CODES.recipient);
  });

  it("con correo real, el tope diario global corta los envíos y avisa una sola vez", async () => {
    vi.stubEnv("MAIL_TRANSPORT", "brevo");
    vi.stubEnv("BREVO_API_KEY", "clave-de-prueba");
    vi.stubEnv("MAIL_FROM", "Velora <hola@example.test>");
    vi.stubEnv("MAIL_DAILY_LIMIT", "3");
    const fetchMock = vi.fn(async () => new Response("{}", { status: 201, headers: { "content-type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);
    const logs = captureConsole();
    try {
      await kv.del(`mail:day:${new Date().toISOString().slice(0, 10)}`);
      for (let i = 0; i < 3; i += 1) await sendCode(`global-${i}@example.test`);
      expect(sends(fetchMock)).toBe(3);

      const capped = await errorOf(sendCode("global-3@example.test"));
      expect(capped?.statusCode).toBe(429);
      expect(capped?.body?.code).toBe(MAIL_LIMIT_CODES.daily);
      await expect(sendMail({ to: "global-4@example.test", subject: "x", text: "x" })).rejects.toBeInstanceOf(MailLimitError);
      expect(sends(fetchMock)).toBe(3);
      // Con correo real no hay buzón de demostración.
      expect(await kv.get("outbox:global-0@example.test")).toBeNull();
      const warnings = logs.filter((args) => String(args[0]).includes("tope diario"));
      expect(warnings).toHaveLength(1);
    } finally {
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
    }
  });
});

// ── Topes por conexión (IP) ──────────────────────────────────────────────────

describe("topes de correo cuando se conoce la conexión (IP)", () => {
  const from = (ip: string) => new Headers({ "x-forwarded-for": ip });
  const sendFrom = (ip: string, email: string) =>
    auth.api.sendVerificationOTP({ body: { email, type: "sign-in" }, headers: from(ip) });

  it("desde una sola conexión no se puede dejar a otra persona sin códigos", async () => {
    captureConsole();
    const victim = "victima@example.test";
    // El atacante agota SU parte (5 cada 15 minutos) y, a partir de ahí, ya no gasta la de la víctima.
    for (let i = 0; i < 5; i += 1) await sendFrom("203.0.113.10", victim);
    for (let i = 0; i < 4; i += 1) {
      expect((await errorOf(sendFrom("203.0.113.10", victim)))?.body?.code).toBe(MAIL_LIMIT_CODES.recipient);
    }
    expect(await kv.get(`mail:to:15m:${emailHash(victim)}`)).toBe(5);
    // La víctima, desde su propia conexión, sigue recibiendo códigos.
    for (let i = 0; i < 5; i += 1) await sendFrom("198.51.100.20", victim);
    // Aun así nadie recibe una avalancha: el buzón tiene su tope sumando todas las conexiones (10 cada 15 minutos).
    expect(await kv.get(`mail:to:15m:${emailHash(victim)}`)).toBe(MAIL_RECIPIENT_TOTAL_LIMITS.short.max);
    const flooded = await errorOf(sendFrom("192.0.2.30", victim));
    expect(flooded?.statusCode).toBe(429);
    expect(flooded?.body?.code).toBe(MAIL_LIMIT_CODES.recipient);
    // Ni la IP ni el correo aparecen en claro en las claves.
    const keys = await kv.keys("mail:*");
    expect(keys.some((k) => k.includes("203.0.113") || k.includes("victima"))).toBe(false);
  });

  it("con correo real, una sola conexión no puede gastar el cupo de todos pidiendo códigos para direcciones distintas", async () => {
    vi.stubEnv("MAIL_TRANSPORT", "brevo");
    vi.stubEnv("BREVO_API_KEY", "clave-de-prueba");
    vi.stubEnv("MAIL_FROM", "Velora <hola@example.test>");
    const fetchMock = vi.fn(async () => new Response("{}", { status: 201, headers: { "content-type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);
    captureConsole();
    try {
      await kv.del(`mail:day:${new Date().toISOString().slice(0, 10)}`);
      for (let i = 0; i < MAIL_IP_DAILY_LIMIT; i += 1) await sendFrom("203.0.113.77", `inventado-${i}@example.test`);
      expect(sends(fetchMock)).toBe(MAIL_IP_DAILY_LIMIT);
      const capped = await errorOf(sendFrom("203.0.113.77", "inventado-otro@example.test"));
      expect(capped?.statusCode).toBe(429);
      expect(capped?.body?.code).toBe(MAIL_LIMIT_CODES.ip);
      expect(sends(fetchMock)).toBe(MAIL_IP_DAILY_LIMIT);
      // El resto del mundo sigue pudiendo pedir su código.
      expect(await errorOf(sendFrom("198.51.100.99", "otra-persona@example.test"))).toBeNull();
    } finally {
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
    }
  });

  it("un envío sin reserva previa se cuenta una vez y no deja reservas de más", async () => {
    captureConsole();
    const email = "directo@example.test";
    for (let i = 0; i < 4; i += 1) await sendMail({ to: email, subject: "x", text: "x" });
    expect(await kv.get(`mail:to:15m:${emailHash(email)}`)).toBe(4);
  });
});

// ── A3 · Buzón de demostración ───────────────────────────────────────────────

describe("buzón de demostración en un servidor público", () => {
  it("con NODE_ENV=production y una URL pública ni se guarda el correo ni se escribe el código", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("BETTER_AUTH_URL", "https://caudal.example.com");
    vi.stubEnv("DEMO_OUTBOX", "1");
    const logs = captureConsole();
    try {
      // Sin correo real ni buzón, el código no llega a nadie: se responde con un error, no con «enviado».
      const failed = await errorOf(sendCode("publico@example.test"));
      expect(failed?.statusCode).toBe(503);
      expect(failed?.body?.code).toBe(MAIL_SEND_FAILED);
      expect(await kv.get("outbox:publico@example.test")).toBeNull();
      expect(logs.some((args) => /\b\d{6}\b/.test(JSON.stringify(args)))).toBe(false);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

// ── Fallo del envío ──────────────────────────────────────────────────────────

describe("si el correo con el código no sale, la pantalla se entera", () => {
  it("un fallo de Brevo responde 503 EMAIL_SEND_FAILED; al recuperarse, vuelve a responder bien", async () => {
    vi.stubEnv("MAIL_TRANSPORT", "brevo");
    vi.stubEnv("BREVO_API_KEY", "clave-de-prueba");
    vi.stubEnv("MAIL_FROM", "Velora <hola@example.test>");
    const json = { "content-type": "application/json" };
    const fetchMock = vi.fn(
      async () => new Response(JSON.stringify({ code: "unauthorized", message: "Key not found" }), { status: 401, headers: json }),
    );
    vi.stubGlobal("fetch", fetchMock);
    captureConsole();
    try {
      await kv.del(`mail:day:${new Date().toISOString().slice(0, 10)}`);
      const failed = await errorOf(sendCode("caido@example.test"));
      expect(sends(fetchMock)).toBe(1);
      expect(failed?.statusCode).toBe(503);
      expect(failed?.body?.code).toBe(MAIL_SEND_FAILED);
      // El aviso se consume: no contamina la siguiente petición.
      expect(takeSendFailure("caido@example.test")).toBeNull();

      // Al restablecer la contraseña no se avisa del fallo: revelaría si la cuenta existe.
      await auth.api.signUpEmail({ body: { name: "Caída", email: "caida@example.test", password: "clave-segura-caida-1" } });
      expect(await errorOf(sendCode("caida@example.test", "forget-password"))).toBeNull();
      expect(await errorOf(sendCode("nadie-caido@example.test", "forget-password"))).toBeNull();

      fetchMock.mockImplementation(async () => new Response("{}", { status: 201, headers: json }));
      expect(await errorOf(sendCode("caido@example.test"))).toBeNull();
    } finally {
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
    }
  });
});

// ── A4 · Cota de intentos de código por correo ───────────────────────────────

describe("cota de intentos de código por correo y día", () => {
  it("como mucho 12 códigos al día y 5 fallos por código: 60 intentos y ninguno acierta", async () => {
    captureConsole();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-02T08:00:00Z"));
    const email = "objetivo@example.test";
    const signIn = (otp: string) => auth.api.signInEmailOTP({ body: { email, otp } });

    let codes = 0;
    let guesses = 0;
    async function burnOneCode() {
      await sendCode(email);
      codes += 1;
      const code = await lastCode(email);
      for (let k = 1; k <= 5; k += 1) {
        expect((await errorOf(signIn(wrongCode(code, k))))?.body?.code).toBe("INVALID_OTP");
        guesses += 1;
      }
      // Tras 5 fallos el código muere: ni siquiera el correcto sirve.
      expect((await errorOf(signIn(code)))?.body?.code).toBe("TOO_MANY_ATTEMPTS");
    }

    for (const window of [0, 1]) {
      for (let i = 0; i < 5; i += 1) await burnOneCode();
      expect((await errorOf(sendCode(email)))?.body?.code).toBe(MAIL_LIMIT_CODES.recipient);
      vi.setSystemTime(new Date(Date.now() + 16 * 60_000 + window));
    }
    await burnOneCode();
    await burnOneCode();
    // 12 códigos en 24 h: el siguiente ya no se envía, aunque hayan pasado los 15 minutos.
    expect((await errorOf(sendCode(email)))?.body?.code).toBe(MAIL_LIMIT_CODES.recipientDay);
    expect((await errorOf(sendCode(email, "forget-password")))?.body?.code).toBe(MAIL_LIMIT_CODES.recipientDay);

    expect(codes).toBe(MAIL_RECIPIENT_LIMITS.day.max);
    expect(guesses).toBe(60);

    // Al día siguiente se puede volver a pedir.
    vi.setSystemTime(new Date(Date.now() + 24 * 60 * 60_000));
    await sendCode(email);
  });
});

// ── A5 · Un solo usuario por correo ──────────────────────────────────────────

async function usersWithEmail(email: string) {
  const ids = await kv.smembers("ba:user:ids");
  const records = await kv.mget<{ id: string; email: string }>(ids.map((id) => `ba:user:${id}`));
  return records.filter((r) => r?.email === email);
}

async function orphanAccounts(): Promise<number> {
  const ids = await kv.smembers("ba:account:ids");
  const accounts = await kv.mget<{ userId: string }>(ids.map((id) => `ba:account:${id}`));
  let orphans = 0;
  for (const account of accounts) if (account && !(await kv.exists(`ba:user:${account.userId}`))) orphans += 1;
  return orphans;
}

describe("un solo usuario por correo, aunque las altas lleguen a la vez", () => {
  it("dos registros simultáneos: uno entra y el otro recibe «ya existe»", async () => {
    const email = "carrera@example.test";
    const spy = countKvCalls();
    let results: PromiseSettledResult<unknown>[];
    try {
      results = await Promise.allSettled([
        auth.api.signUpEmail({ body: { name: "Uno", email, password: "clave-segura-uno-1" } }),
        auth.api.signUpEmail({ body: { name: "Dos", email: "CARRERA@example.test", password: "clave-segura-dos-2" } }),
      ]);
    } finally {
      spy.restore();
    }
    // Las dos pasaron la comprobación previa de better-auth y llegaron a crear el usuario:
    // es la reclamación (SET NX) la que frena a la segunda.
    expect(spy.calls.filter((c) => c === `set ba:user:uniq:email:${email}`)).toHaveLength(2);
    const ok = results.filter((r) => r.status === "fulfilled");
    const failed = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
    expect(ok).toHaveLength(1);
    expect(failed).toHaveLength(1);
    expect((failed[0].reason as ThrownAPIError).body?.code).toBe("USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL");
    expect(await kv.smembers(`ba:user:by:email:${email}`)).toHaveLength(1);
    expect(await usersWithEmail(email)).toHaveLength(1);
    expect(await orphanAccounts()).toBe(0);
  });

  it("registro con contraseña a la vez que la primera entrada con código: una sola cuenta", async () => {
    captureConsole();
    let claims = 0;
    for (let i = 0; i < 4; i += 1) {
      const email = `doble-${i}@example.test`;
      await sendCode(email);
      const code = await lastCode(email);
      const spy = countKvCalls();
      let results: PromiseSettledResult<unknown>[];
      try {
        results = await Promise.allSettled([
          auth.api.signUpEmail({ body: { name: "Doble", email, password: "clave-segura-doble-1" } }),
          auth.api.signInEmailOTP({ body: { email, otp: code } }),
        ]);
      } finally {
        spy.restore();
      }
      claims += spy.calls.filter((c) => c === `set ba:user:uniq:email:${email}`).length;
      const ids = await kv.smembers(`ba:user:by:email:${email}`);
      expect(ids).toHaveLength(1);
      expect(await usersWithEmail(email)).toHaveLength(1);
      for (const result of results) {
        if (result.status === "fulfilled") expect((result.value as { user: { id: string } }).user.id).toBe(ids[0]);
        else expect((result.reason as ThrownAPIError).body?.code).toBe("USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL");
      }
      expect(results.some((r) => r.status === "fulfilled")).toBe(true);
    }
    // En alguna vuelta las dos altas llegaron a crear el usuario a la vez (la carrera ocurrió
    // de verdad; en la práctica, en las cuatro).
    expect(claims).toBeGreaterThan(4);
    expect(await orphanAccounts()).toBe(0);
  });

  it("cambiar o borrar el correo libera la dirección anterior", async () => {
    const ctx = await auth.$context;
    const { user } = await auth.api.signUpEmail({ body: { name: "Eva", email: "eva@example.test", password: "clave-segura-eva-1" } });
    await ctx.internalAdapter.updateUser(user.id, { email: "eva.nueva@example.test" });
    // El correo nuevo ya está ocupado; el antiguo vuelve a estar libre.
    expect((await errorOf(auth.api.signUpEmail({ body: { name: "X", email: "eva.nueva@example.test", password: "clave-segura-x-1" } })))?.body?.code).toBe(
      "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL",
    );
    const reused = await auth.api.signUpEmail({ body: { name: "Otra Eva", email: "eva@example.test", password: "clave-segura-eva-2" } });
    expect(reused.user.id).not.toBe(user.id);

    await ctx.internalAdapter.deleteUser(reused.user.id);
    const again = await auth.api.signUpEmail({ body: { name: "Eva 3", email: "eva@example.test", password: "clave-segura-eva-3" } });
    expect(await kv.smembers("ba:user:by:email:eva@example.test")).toEqual([again.user.id]);
  });
});

// ── A6 · Aviso de IP del cliente ─────────────────────────────────────────────

describe("aviso de IP del cliente al arrancar", () => {
  const env = (vars: Record<string, string>) => vars as unknown as NodeJS.ProcessEnv;
  it("avisa solo en producción fuera de Vercel y sin TRUSTED_PROXIES ni IP_ADDRESS_HEADERS", () => {
    expect(clientIpSetupWarning(env({ NODE_ENV: "production" }))).toMatch(/TRUSTED_PROXIES/);
    expect(clientIpSetupWarning(env({ NODE_ENV: "production", VERCEL: "1" }))).toBeNull();
    expect(clientIpSetupWarning(env({ NODE_ENV: "production", TRUSTED_PROXIES: "10.0.0.0/8" }))).toBeNull();
    expect(clientIpSetupWarning(env({ NODE_ENV: "production", IP_ADDRESS_HEADERS: "cf-connecting-ip" }))).toBeNull();
    expect(clientIpSetupWarning(env({ NODE_ENV: "development" }))).toBeNull();
  });
});

// ── A7 · Secreto derivado ────────────────────────────────────────────────────

describe("secreto derivado del token de Upstash", () => {
  it("depende del prefijo de claves: producción, vistas previas y local no comparten secreto", () => {
    const token = "token-de-prueba";
    expect(derivedAuthSecret(token, "caudal:")).toBe(createHash("sha256").update(`caudal-auth-secret:v1:caudal::${token}`).digest("hex"));
    expect(derivedAuthSecret(token, "caudal:")).not.toBe(derivedAuthSecret(token, "caudal:preview:"));
    expect(derivedAuthSecret(token, "caudal:")).not.toBe(derivedAuthSecret(token, "caudal:local:"));
    expect(derivedAuthSecret(token, "caudal:")).not.toBe(derivedAuthSecret("otro-token", "caudal:"));
  });
});

// ── A2 · Coste en comandos de Redis de /api/auth ─────────────────────────────

/** Cuenta las llamadas al almacén (cada una es, como mucho, una petición a Upstash). */
function countKvCalls() {
  const target = (globalThis as unknown as { __caudalKV: { kv: Record<string, unknown> } }).__caudalKV.kv;
  const calls: string[] = [];
  const originals = new Map<string, (...args: unknown[]) => unknown>();
  for (const [name, value] of Object.entries(target)) {
    if (typeof value !== "function") continue;
    const original = value as (...args: unknown[]) => unknown;
    originals.set(name, original);
    target[name] = (...args: unknown[]) => {
      calls.push(`${name}${typeof args[0] === "string" ? ` ${args[0]}` : ""}`);
      return original(...args);
    };
  }
  return {
    calls,
    restore: () => {
      for (const [name, original] of originals) target[name] = original;
    },
  };
}

describe("comandos de Redis por petición a /api/auth (producción, con límites activos)", () => {
  const BASE = "http://localhost:3100";
  type Auth = (typeof import("@/lib/auth"))["auth"];
  let prod: Auth;

  beforeAll(async () => {
    await kv.get("calentar"); // crea el almacén antes de espiarlo
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("BETTER_AUTH_URL", BASE);
    vi.stubEnv("NEXT_PUBLIC_APP_URL", BASE);
    vi.stubEnv("DEMO_OUTBOX", "1");
    vi.resetModules();
    ({ auth: prod } = await import("@/lib/auth"));
  });

  afterAll(() => {
    vi.unstubAllEnvs();
  });

  const request = (path: string, ip: string, body?: unknown, cookie?: string) =>
    prod.handler(
      new Request(`${BASE}/api/auth${path}`, {
        method: body === undefined ? "GET" : "POST",
        headers: {
          "x-forwarded-for": ip,
          ...(body === undefined ? {} : { "content-type": "application/json" }),
          ...(cookie ? { cookie } : {}),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
    );

  it("una visita anónima (get-session) y las rutas generales no cuestan ningún comando", async () => {
    const spy = countKvCalls();
    try {
      for (let i = 0; i < 3; i += 1) {
        const res = await request("/get-session", "198.51.100.20");
        expect(res.status).toBe(200);
        expect(await res.json()).toBeNull();
      }
      for (let i = 0; i < 5; i += 1) expect((await request("/ok", "198.51.100.20")).status).toBe(200);
      expect(spy.calls).toEqual([]);
    } finally {
      spy.restore();
    }
  });

  it("una IP que insiste por encima del límite deja de gastar comandos en cuanto se la bloquea", async () => {
    const spy = countKvCalls();
    const counts: number[] = [];
    const statuses: number[] = [];
    try {
      for (let i = 0; i < 40; i += 1) {
        const res = await request("/sign-in/email", "198.51.100.21", { email: "nadie@example.test", password: "incorrecta-123" });
        statuses.push(res.status);
        counts.push(spy.calls.length);
      }
    } finally {
      spy.restore();
    }
    expect(statuses.slice(0, 8).every((s) => s === 401)).toBe(true);
    expect(statuses.slice(8).every((s) => s === 429)).toBe(true);
    // La 9.ª petición pregunta a Redis (y descubre el bloqueo); de la 10.ª a la 40.ª, cero comandos.
    expect(counts[39]).toBe(counts[8]);
    console.info(`[medida] 8 intentos permitidos: ${counts[7]} comandos; 9.º (bloqueado): ${counts[8] - counts[7]}; 31 más: ${counts[39] - counts[8]}`);
  });

  it("el tope por destinatario llega a la pantalla como un 429 con su propio código", async () => {
    vi.spyOn(console, "info").mockImplementation(() => undefined);
    const email = "http-tope@example.test";
    const statuses: number[] = [];
    let last: { code?: string } | null = null;
    // Cada petición llega desde una conexión distinta: ninguna agota su parte, pero el buzón
    // tiene su tope sumando todas (10 cada 15 minutos).
    const total = MAIL_RECIPIENT_TOTAL_LIMITS.short.max;
    for (let i = 0; i <= total; i += 1) {
      const res = await request("/email-otp/send-verification-otp", `198.51.100.${40 + i}`, { email, type: "sign-in" });
      statuses.push(res.status);
      last = (await res.json()) as { code?: string };
    }
    expect(statuses).toEqual([...Array.from({ length: total }, () => 200), 429]);
    expect(last?.code).toBe(MAIL_LIMIT_CODES.recipient);
  });

  it("entrar con código: comandos de un acceso normal", async () => {
    const email = "medida@example.test";
    const ip = "198.51.100.30";
    vi.spyOn(console, "info").mockImplementation(() => undefined);
    const spy = countKvCalls();
    let sendCalls: string[];
    let signInCalls: string[];
    let sessionCalls: string[];
    try {
      expect((await request("/email-otp/send-verification-otp", ip, { email, type: "sign-in" })).status).toBe(200);
      sendCalls = spy.calls.splice(0);
      const code = await lastCode(email);
      spy.calls.splice(0);
      const res = await request("/sign-in/email-otp", ip, { email, otp: code });
      expect(res.status).toBe(200);
      signInCalls = spy.calls.splice(0);
      const cookie = res.headers
        .getSetCookie()
        .map((c) => c.split(";")[0])
        .join("; ");
      const session = await request("/get-session", ip, undefined, cookie);
      expect(((await session.json()) as { user: { email: string } }).user.email).toBe(email);
      sessionCalls = spy.calls.splice(0);
    } finally {
      spy.restore();
    }
    const demo = sendCalls.filter((c) => c.includes("outbox:")).length;
    vi.restoreAllMocks();
    console.info(
      `[medida] pedir código: ${sendCalls.length} llamadas (${demo} del buzón de demostración) → ${sendCalls.join(", ")}\n` +
        `[medida] entrar con el código (cuenta nueva): ${signInCalls.length} → ${signInCalls.join(", ")}\n` +
        `[medida] get-session con sesión: ${sessionCalls.length} → ${sessionCalls.join(", ")}`,
    );
    expect(sendCalls.length).toBeGreaterThan(0);
  });
});
