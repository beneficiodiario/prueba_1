import { beforeAll, describe, expect, it, vi } from "vitest";
import { auth } from "@/lib/auth";
import { isDemoOutboxEnabled, mailTransport, readDemoOutbox } from "@/server/mailer";
import { assertRateLimit, rateLimit } from "@/server/rate-limit";
import { countUserFiles, deleteFile, readStoredFile, saveFile, storageKey } from "@/server/storage";
import { MAIN_CURRENCIES, SUPPORTED_CURRENCIES, formatMoney, formatPercent, parseAmountToCents, rescaleCents } from "@/lib/money";
import { addMonths, endOfMonth, isISODate, periodRange } from "@/lib/dates";
import { purgeUserData } from "@/server/purge";
import { getUserSettings, updateUserSettings } from "@/server/settings";
import {
  createTransaction,
  deleteTransaction,
  getTransaction,
  listTransactions,
  updateTransaction,
} from "@/server/transactions";
import { createTestUser, kv, setupTestDb } from "./db";

beforeAll(async () => {
  await setupTestDb();
});

describe("dinero", () => {
  it("las monedas no se repiten, tienen nombre en los dos idiomas y ninguna usa más decimales de los que se guardan", () => {
    const codes = SUPPORTED_CURRENCIES.map((c): string => c.code);
    expect(new Set(codes).size).toBe(codes.length);
    expect(MAIN_CURRENCIES.every((code) => codes.includes(code))).toBe(true);
    for (const { code, name, nameEn } of SUPPORTED_CURRENCIES) {
      expect(name && nameEn, code).toBeTruthy();
      const { maximumFractionDigits = 0 } = new Intl.NumberFormat("es-ES", { style: "currency", currency: code }).resolvedOptions();
      expect(maximumFractionDigits, code).toBeLessThanOrEqual(2);
    }
  });

  it("cambiar la moneda de un importe conserva el número escrito", () => {
    expect(rescaleCents(1250, "EUR", "JPY")).toBe(13);
    expect(rescaleCents(1250, "JPY", "EUR")).toBe(125000);
    expect(rescaleCents(1250, "EUR", "USD")).toBe(1250);
    expect(rescaleCents(null, "EUR", "JPY")).toBeNull();
  });

  it("interpreta importes en formato español e inglés", () => {
    expect(parseAmountToCents("12,50")).toBe(1250);
    expect(parseAmountToCents("1.234,56")).toBe(123456);
    expect(parseAmountToCents("1,234.56")).toBe(123456);
    expect(parseAmountToCents("12.5")).toBe(1250);
    expect(parseAmountToCents("1.234")).toBe(123400);
    expect(parseAmountToCents("0,99 €")).toBe(99);
    expect(parseAmountToCents("-3,20")).toBe(-320);
    expect(parseAmountToCents("abc")).toBeNull();
    expect(parseAmountToCents("19,99")).toBe(1999);
  });

  it("formatea importes y porcentajes", () => {
    expect(formatMoney(123456, "EUR").replace(/\s/g, " ")).toBe("1.234,56 €");
    expect(formatMoney(-500, "EUR").replace(/\s/g, " ")).toContain("5,00");
    expect(formatPercent(0.1234).replace(/\s/g, " ")).toBe("+12,34 %");
  });
});

describe("fechas", () => {
  it("valida y opera con fechas ISO", () => {
    expect(isISODate("2026-02-28")).toBe(true);
    expect(isISODate("2026-02-30")).toBe(false);
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(endOfMonth("2024-02-10")).toBe("2024-02-29");
    expect(periodRange("this-month", "2026-12-02")).toEqual({ from: "2026-12-01", to: "2026-12-31" });
    expect(periodRange("last-month", "2026-01-15")).toEqual({ from: "2025-12-01", to: "2025-12-31" });
  });
});

describe("autenticación con correo y contraseña", () => {
  it("registra, inicia sesión y rechaza contraseñas incorrectas", async () => {
    const email = "ana@example.test";
    const signUp = await auth.api.signUpEmail({ body: { name: "Ana", email, password: "una-clave-segura-1" } });
    expect(signUp.user.email).toBe(email);

    const signIn = await auth.api.signInEmail({ body: { email, password: "una-clave-segura-1" } });
    expect(signIn.user.id).toBe(signUp.user.id);

    await expect(auth.api.signInEmail({ body: { email, password: "incorrecta" } })).rejects.toBeTruthy();

    // La contraseña nunca se guarda en claro.
    const [accountId] = await kv.smembers(`ba:account:by:userId:${signUp.user.id.toLowerCase()}`);
    const account = await kv.get<{ password?: string; providerId: string }>(`ba:account:${accountId}`);
    expect(account?.providerId).toBe("credential");
    expect(account?.password).toBeTruthy();
    expect(account?.password).not.toContain("una-clave-segura-1");

    // El mismo correo no puede registrarse dos veces (tampoco con otras mayúsculas).
    await expect(
      auth.api.signUpEmail({ body: { name: "Otra", email: "ANA@example.test", password: "otra-clave-segura-2" } }),
    ).rejects.toBeTruthy();
  });

  it("la sesión se valida contra la base de datos y deja de valer al cerrarla", async () => {
    const res = await auth.api.signInEmail({
      body: { email: "ana@example.test", password: "una-clave-segura-1" },
      asResponse: true,
    });
    const cookie = res.headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .join("; ");
    const headers = new Headers({ cookie });
    const session = await auth.api.getSession({ headers });
    expect(session?.user.email).toBe("ana@example.test");

    await auth.api.signOut({ headers });
    expect(await auth.api.getSession({ headers })).toBeNull();
  });
});

describe("acceso con código por correo", () => {
  const email = "codigo@example.test";

  async function requestCode(): Promise<string> {
    const spy = vi.spyOn(console, "info").mockImplementation(() => undefined);
    try {
      await auth.api.sendVerificationOTP({ body: { email, type: "sign-in" } });
    } finally {
      spy.mockRestore();
    }
    const mail = await readDemoOutbox(email);
    expect(mail?.subject).toMatch(/^\d{6} es tu código/);
    return /(\d{6})/.exec(mail!.subject)![1];
  }

  it("envía un código de 6 cifras, crea la cuenta al entrar y deja el correo verificado", async () => {
    const code = await requestCode();
    const signedIn = await auth.api.signInEmailOTP({ body: { email, otp: code } });
    expect(signedIn.user.email).toBe(email);
    expect(signedIn.user.emailVerified).toBe(true);

    // El código es de un solo uso.
    await expect(auth.api.signInEmailOTP({ body: { email, otp: code } })).rejects.toBeTruthy();

    // Una segunda vez entra en la MISMA cuenta (no crea otra).
    const again = await auth.api.signInEmailOTP({ body: { email, otp: await requestCode() } });
    expect(again.user.id).toBe(signedIn.user.id);
  });

  it("rechaza un código incorrecto y el código no se guarda en claro", async () => {
    const code = await requestCode();
    const wrong = code === "000000" ? "111111" : "000000";
    await expect(auth.api.signInEmailOTP({ body: { email, otp: wrong } })).rejects.toBeTruthy();
    // Con almacenamiento secundario, las verificaciones viven en ba:ss:verification:* (no en ba:verification:*).
    const keys = [...(await kv.keys("ba:verification:*")), ...(await kv.keys("ba:ss:verification:*"))];
    expect(keys.some((k) => k.startsWith("ba:ss:verification:"))).toBe(true);
    const stored = JSON.stringify(await Promise.all(keys.map((k) => kv.get(k).catch(() => null))));
    expect(stored).not.toContain(code);
  });

  it("el buzón de demostración no existe en el despliegue de producción", () => {
    expect(isDemoOutboxEnabled({ DEMO_OUTBOX: "1", VERCEL_ENV: "production" } as unknown as NodeJS.ProcessEnv)).toBe(false);
    expect(isDemoOutboxEnabled({ DEMO_OUTBOX: "1", NODE_ENV: "development" } as unknown as NodeJS.ProcessEnv)).toBe(true);
    // Sin saber en qué entorno se está (NODE_ENV sin definir), apagado.
    expect(isDemoOutboxEnabled({ DEMO_OUTBOX: "1" } as unknown as NodeJS.ProcessEnv)).toBe(false);
    expect(isDemoOutboxEnabled({ NODE_ENV: "production" } as unknown as NodeJS.ProcessEnv)).toBe(false);
    expect(mailTransport({ BREVO_API_KEY: "x" } as unknown as NodeJS.ProcessEnv)).toBe("brevo");
    expect(mailTransport({ SMTP_URL: "smtp://x" } as unknown as NodeJS.ProcessEnv)).toBe("smtp");
    expect(mailTransport({} as NodeJS.ProcessEnv)).toBe("log");
    expect(mailTransport({ BREVO_API_KEY: "x", MAIL_TRANSPORT: "log" } as unknown as NodeJS.ProcessEnv)).toBe("log");
  });
});

describe("movimientos", () => {
  it("crea, lista, edita y borra aislando por usuario", async () => {
    const ana = await createTestUser();
    const luis = await createTestUser();

    const tx = await createTransaction(ana, {
      kind: "expense",
      amountCents: 4590,
      currency: "eur",
      date: "2026-11-30",
      categoryId: "supermercado",
      merchant: "  Mercadona ",
    });
    expect(tx.currency).toBe("EUR");
    expect(tx.merchant).toBe("Mercadona");

    await createTransaction(ana, { kind: "income", amountCents: 200000, date: "2026-11-28", categoryId: "nomina" });
    await createTransaction(luis, { kind: "expense", amountCents: 100, date: "2026-11-30", categoryId: "ocio" });

    expect(await listTransactions(ana)).toHaveLength(2);
    expect(await listTransactions(ana, { kind: "expense" })).toHaveLength(1);
    expect(await listTransactions(ana, { search: "merca" })).toHaveLength(1);
    // Los comodines de LIKE se buscan como texto literal.
    expect(await listTransactions(ana, { search: "%" })).toHaveLength(0);
    expect(await listTransactions(ana, { search: "_ercadona" })).toHaveLength(0);
    const promo = await createTransaction(ana, {
      kind: "expense",
      amountCents: 100,
      date: "2026-11-01",
      categoryId: "compras",
      note: "Rebajas 50% en zapatos",
    });
    expect(await listTransactions(ana, { search: "50%" })).toHaveLength(1);
    await deleteTransaction(ana, promo.id);

    // La búsqueda no distingue mayúsculas tampoco en letras acentuadas.
    const cafe = await createTransaction(ana, {
      kind: "expense",
      amountCents: 250,
      date: "2026-11-02",
      categoryId: "restaurantes",
      merchant: "Café Álvaro",
    });
    expect(await listTransactions(ana, { search: "álvaro" })).toHaveLength(1);
    expect(await listTransactions(ana, { search: "CAFÉ ÁLVARO" })).toHaveLength(1);
    expect(await listTransactions(ana, { search: "café á" })).toHaveLength(1);
    // … ni las tildes: "cafe alvaro" encuentra "Café Álvaro".
    expect(await listTransactions(ana, { search: "cafe alvaro" })).toHaveLength(1);
    await deleteTransaction(ana, cafe.id);

    // El IVA incluido no puede superar el importe, ni al crear ni al editar.
    await expect(
      createTransaction(ana, { kind: "expense", amountCents: 500, taxCents: 501, date: "2026-11-30", categoryId: "ocio" }),
    ).rejects.toThrow();
    await expect(updateTransaction(ana, tx.id, { taxCents: 999_999 })).rejects.toThrow();
    expect((await updateTransaction(ana, tx.id, { taxCents: 400 })).taxCents).toBe(400);
    await expect(updateTransaction(ana, tx.id, { amountCents: 300 })).rejects.toThrow();
    expect(await listTransactions(ana, { from: "2026-11-29", to: "2026-11-30" })).toHaveLength(1);

    // Otro usuario no puede ver, editar ni borrar.
    expect(await getTransaction(luis, tx.id)).toBeNull();
    await expect(updateTransaction(luis, tx.id, { amountCents: 1 })).rejects.toThrow();
    await expect(deleteTransaction(luis, tx.id)).rejects.toThrow();

    const updated = await updateTransaction(ana, tx.id, { amountCents: 5000, note: "Compra semanal" });
    expect(updated.amountCents).toBe(5000);
    expect(updated.currency).toBe("EUR");
    expect(updated.note).toBe("Compra semanal");

    await expect(
      createTransaction(ana, { kind: "expense", amountCents: -5, date: "2026-11-30", categoryId: "ocio" }),
    ).rejects.toThrow();
    await expect(
      createTransaction(ana, { kind: "expense", amountCents: 500, date: "30/11/2026", categoryId: "ocio" }),
    ).rejects.toThrow();

    await deleteTransaction(ana, tx.id);
    expect(await listTransactions(ana)).toHaveLength(1);
  });
});

describe("preferencias y supresión de datos", () => {
  it("crea preferencias por defecto y borra todo al purgar", async () => {
    const userId = await createTestUser();
    const settings = await getUserSettings(userId);
    expect(settings.baseCurrency).toBe("EUR");
    expect((await updateUserSettings(userId, { baseCurrency: "USD" })).baseCurrency).toBe("USD");

    await createTransaction(userId, { kind: "expense", amountCents: 999, date: "2026-10-01", categoryId: "ocio" });
    await purgeUserData(userId);

    expect(await listTransactions(userId)).toHaveLength(0);
    expect(await kv.keys(`u:${userId}:*`)).toEqual([]);
    // Tras el borrado, las preferencias vuelven a ser las de fábrica.
    expect((await getUserSettings(userId)).baseCurrency).toBe("EUR");
  });

  it("las preferencias por defecto no escriben nada hasta que cambian", async () => {
    const userId = await createTestUser();
    await getUserSettings(userId);
    expect(await kv.keys(`u:${userId}:*`)).toEqual([]);
  });
});

describe("fotos de tickets en la base de datos", () => {
  it("guarda, lee y borra por usuario, y valida las rutas", async () => {
    const ana = await createTestUser();
    const luis = await createTestUser();
    const key = storageKey(ana, "ticket-1");
    const bytes = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);

    await saveFile(key, bytes);
    expect((await readStoredFile(key))?.equals(bytes)).toBe(true);
    expect(await countUserFiles(ana)).toBe(1);
    // La misma foto no existe para otra persona.
    expect(await readStoredFile(storageKey(luis, "ticket-1"))).toBeNull();

    await expect(saveFile("../fuera.jpg", bytes)).rejects.toThrow();
    await expect(readStoredFile(`${ana}/../../x.jpg`)).rejects.toThrow();
    await expect(saveFile(key, Buffer.alloc(800 * 1024))).rejects.toThrow();
    // Tope por foto guardada: 400 KB.
    await expect(saveFile(key, Buffer.alloc(400 * 1024 + 1))).rejects.toMatchObject({ status: 413 });

    await deleteFile(key);
    expect(await readStoredFile(key)).toBeNull();
    expect(await countUserFiles(ana)).toBe(0);
  });
});

describe("límites de uso", () => {
  it("cuenta en la base de datos (vale para todas las instancias) y avisa cuánto esperar", async () => {
    const key = `prueba:${Date.now()}`;
    expect((await rateLimit(key, { limit: 2, windowMs: 60_000 })).ok).toBe(true);
    expect((await rateLimit(key, { limit: 2, windowMs: 60_000 })).ok).toBe(true);
    const blocked = await rateLimit(key, { limit: 2, windowMs: 60_000 });
    expect(blocked.ok).toBe(false);
    expect(blocked.retryAfterSec).toBeGreaterThan(0);
    await expect(assertRateLimit(key, { limit: 2, windowMs: 60_000 })).rejects.toThrow(/Demasiadas peticiones/);
    // Otra clave no se ve afectada.
    expect((await rateLimit(`${key}:otra`, { limit: 2, windowMs: 60_000 })).ok).toBe(true);
  });
});
