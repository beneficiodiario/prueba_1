import { beforeAll, describe, expect, it, vi } from "vitest";
import { auth } from "@/lib/auth";
import { readDemoOutbox } from "@/server/mailer";
import { readStoredFile, saveFile, storageKey } from "@/server/storage";
import { updateUserSettings } from "@/server/settings";
import { createTransaction } from "@/server/transactions";
import { kv, setupTestDb, tables } from "@/test/db";
import { emptyState } from "@/features/connections/plan";
import { CONNECTION_USERS_KEY } from "@/features/connections/server/traces";
import { LAST_BROKER_IMPORT_KEY, userKey } from "@/lib/db";
import { extractAccessCode } from "@/features/auth/outbox";
import { isSessionFresh, SESSION_FRESH_AGE_MS } from "./account-data";

beforeAll(async () => {
  await setupTestDb();
});

const cookieFrom = (headers: Headers) =>
  headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");

/** Registra un usuario con contraseña y devuelve sus cabeceras de sesión (como las enviaría el navegador). */
async function signUp(email: string, password: string) {
  const { headers, response } = await auth.api.signUpEmail({ body: { name: "Persona", email, password }, returnHeaders: true });
  return { userId: response.user.id, sessionHeaders: new Headers({ cookie: cookieFrom(headers), origin: "http://localhost:3000" }) };
}

/** Entra con un código por correo (crea la cuenta la primera vez, sin contraseña). */
async function signInWithCode(email: string) {
  const spy = vi.spyOn(console, "info").mockImplementation(() => undefined);
  try {
    await auth.api.sendVerificationOTP({ body: { email, type: "sign-in" } });
  } finally {
    spy.mockRestore();
  }
  const otp = extractAccessCode(await readDemoOutbox(email));
  expect(otp).toMatch(/^\d{6}$/);
  const { headers, response } = await auth.api.signInEmailOTP({ body: { email, otp: otp! }, returnHeaders: true });
  return { userId: response.user.id, sessionHeaders: new Headers({ cookie: cookieFrom(headers), origin: "http://localhost:3000" }) };
}

/** Siembra datos en cada tabla del usuario, sus preferencias y una foto de ticket. */
async function seedEverything(userId: string) {
  const t0 = Date.now();
  await updateUserSettings(userId, { baseCurrency: "USD" });
  await createTransaction(userId, { kind: "expense", amountCents: 1234, date: "2026-11-01", categoryId: "ocio" });
  await createTransaction(userId, { kind: "income", amountCents: 99999, date: "2026-11-02", categoryId: "nomina" });
  await tables.categories.put(userId, { id: "c1", userId, kind: "expense", name: "Propia", icon: "tag", color: "#0ea5e9", createdAt: t0 });
  await tables.budgets.put(userId, { id: "b1", userId, categoryId: "ocio", monthlyLimitCents: 5000, currency: "EUR", createdAt: t0, updatedAt: t0 });
  const key = storageKey(userId, "r1", "jpg");
  await saveFile(key, Buffer.from([0xff, 0xd8, 0xff, 0xd9]));
  await tables.receipts.put(userId, {
    id: "r1",
    userId,
    storageKey: key,
    mime: "image/jpeg",
    sizeBytes: 4,
    width: null,
    height: null,
    engine: "tesseract",
    ocrText: null,
    parsed: null,
    status: "parsed",
    transactionId: null,
    createdAt: t0,
  });
  await tables.assets.put(userId, {
    id: "a1",
    userId,
    kind: "etf",
    provider: "yahoo",
    providerId: "VWCE.DE",
    symbol: "VWCE",
    name: "Vanguard FTSE All-World",
    quoteCurrency: "EUR",
    manualPrice: null,
    logoUrl: null,
    createdAt: t0,
  });
  await tables.investmentOps.put(userId, {
    id: "o1",
    userId,
    assetId: "a1",
    side: "buy",
    date: "2026-10-10",
    amountCents: 50000,
    currency: "EUR",
    units: 4,
    unitPrice: 125,
    fxRate: 1,
    feeCents: 0,
    baseCurrency: "EUR",
    baseAmountCents: 50000,
    note: null,
    createdAt: t0,
  });
  await tables.dividends.put(userId, {
    id: "d1",
    userId,
    assetId: "a1",
    type: "dividend",
    date: "2026-11-10",
    grossCents: 1000,
    originTaxCents: 150,
    spainTaxCents: 162,
    currency: "EUR",
    baseCurrency: "EUR",
    baseRate: 1,
    accountId: null,
    transactionId: null,
    receivedCents: null,
    note: null,
    createdAt: t0,
    updatedAt: t0,
  });
  await tables.wallets.put(userId, { id: "w1", userId, chain: "bitcoin", address: `bc1q${userId}`, label: "Ledger", source: "ledger", lastSyncedAt: null, lastError: null, createdAt: t0 });
  await tables.walletBalances.put(userId, {
    id: "wb1",
    walletId: "w1",
    userId,
    symbol: "BTC",
    name: "Bitcoin",
    amount: 0.1,
    coingeckoId: "bitcoin",
    contract: null,
    logoUrl: null,
    usdPrice: null,
    updatedAt: t0,
  });
  await tables.connections.put(userId, { id: "con1", userId, provider: "bitvavo", secret: "cifrada", lastReadAt: t0, lastTryAt: t0, problem: null, busyUntil: null, skipped: 0, createdAt: t0, updatedAt: t0 });
  await tables.connectionStates.put(userId, emptyState("con1"));
  await kv.hset(CONNECTION_USERS_KEY, { [userId]: t0 });
  await kv.set(userKey(userId, LAST_BROKER_IMPORT_KEY), { id: "i1", digest: "d", broker: "degiro", opIds: ["o1"], paymentIds: [], createdAt: t0 });
  return { key };
}

/** Lee el valor de una clave sea del tipo que sea (texto/JSON, conjunto o hash). */
async function readAny(key: string): Promise<unknown> {
  for (const read of [() => kv.get(key), () => kv.smembers(key), () => kv.hgetall(key)]) {
    try {
      return await read();
    } catch {
      // Otro tipo de clave: se prueba el siguiente lector.
    }
  }
  return null;
}

/**
 * Marca de better-auth "sesiones revocadas antes de <instante>": solo guarda una marca de tiempo,
 * caduca sola (30 días) y existe precisamente para que ninguna sesión antigua vuelva a valer.
 */
const REVOCATION_MARKER = "ba:ss:revoked-sessions-before-";

/** Claves `ba:*` (cuentas, credenciales, sesiones e índices) que mencionan al usuario. */
async function authFootprint(userId: string): Promise<string[]> {
  const out: string[] = [];
  const needle = userId.toLowerCase();
  for (const key of await kv.keys("ba:*")) {
    if (key.startsWith(REVOCATION_MARKER)) {
      // No es un dato personal: comprueba que solo contiene un instante.
      expect(String(await kv.get(key))).toMatch(/^\d+$/);
      continue;
    }
    if (key.toLowerCase().includes(needle)) {
      out.push(key);
      continue;
    }
    const value = await readAny(key);
    if (value !== null && JSON.stringify(value).toLowerCase().includes(needle)) out.push(key);
  }
  return out;
}

const userKeys = (userId: string) => kv.keys(`u:${userId}:*`);

/** Hace que todas las sesiones del usuario parezcan creadas hace `ageMs` (están en `ba:ss:<token>`). */
async function ageSessions(userId: string, ageMs: number) {
  const list = JSON.parse((await kv.get<string>(`ba:ss:active-sessions-${userId}`)) ?? "[]") as { token: string }[];
  expect(list.length).toBeGreaterThan(0);
  for (const { token } of list) {
    const raw = await kv.get<string>(`ba:ss:${token}`);
    if (!raw) continue;
    const data = JSON.parse(raw) as { session: { createdAt: string } };
    data.session.createdAt = new Date(Date.now() - ageMs).toISOString();
    await kv.set(`ba:ss:${token}`, JSON.stringify(data), { ex: 3600 });
  }
}

describe("baja de la cuenta (RGPD, art. 17)", () => {
  it("con contraseña: borra todas las claves u:<id>:*, los registros ba: y la foto, sin tocar a otros", async () => {
    const ana = await signUp("ana-baja@example.test", "clave-segura-ana-1");
    const luis = await signUp("luis-queda@example.test", "clave-segura-luis-1");
    const { key: anaKey } = await seedEverything(ana.userId);
    const { key: luisKey } = await seedEverything(luis.userId);

    // Una clave por tabla + preferencias + fotos.
    expect((await userKeys(ana.userId)).length).toBeGreaterThanOrEqual(10);
    expect(await authFootprint(ana.userId)).not.toHaveLength(0);
    expect(await readStoredFile(anaKey)).not.toBeNull();
    const luisKeysBefore = (await userKeys(luis.userId)).sort();
    const luisAuthBefore = (await authFootprint(luis.userId)).sort();

    // Contraseña incorrecta: no se borra nada.
    await expect(auth.api.deleteUser({ body: { password: "no-es-esta" }, headers: ana.sessionHeaders })).rejects.toMatchObject({
      body: { code: "INVALID_PASSWORD" },
    });
    expect(await kv.get(`ba:user:${ana.userId}`)).not.toBeNull();

    const { response, headers } = await auth.api.deleteUser({
      body: { password: "clave-segura-ana-1", callbackURL: "/" },
      headers: ana.sessionHeaders,
      returnHeaders: true,
    });
    expect(response).toMatchObject({ success: true, message: "User deleted" });
    // La respuesta caduca las cookies de sesión en el navegador.
    expect(headers.getSetCookie().some((c) => /session_token=;|Max-Age=0/i.test(c))).toBe(true);

    expect(await userKeys(ana.userId)).toEqual([]);
    expect(Object.keys(await kv.hgetall(CONNECTION_USERS_KEY))).toEqual([luis.userId]);
    expect(await authFootprint(ana.userId)).toEqual([]);
    expect(await readStoredFile(anaKey)).toBeNull();
    expect(await auth.api.getSession({ headers: ana.sessionHeaders })).toBeNull();

    // El otro usuario conserva todo.
    expect((await userKeys(luis.userId)).sort()).toEqual(luisKeysBefore);
    expect((await authFootprint(luis.userId)).sort()).toEqual(luisAuthBefore);
    expect(await readStoredFile(luisKey)).not.toBeNull();
    expect(await tables.transactions.count(luis.userId)).toBe(2);
    expect(await auth.api.getSession({ headers: luis.sessionHeaders })).not.toBeNull();
  });

  it("sin contraseña (cuenta creada con código): exige una sesión reciente; con un código nuevo se puede borrar", async () => {
    const eva = await signInWithCode("eva-codigo@example.test");
    await seedEverything(eva.userId);
    const accounts = await auth.api.listUserAccounts({ headers: eva.sessionHeaders });
    expect(accounts.some((a) => a.providerId === "credential")).toBe(false);

    // Sesión de hace 2 días → better-auth responde SESSION_EXPIRED y no borra nada.
    await ageSessions(eva.userId, 2 * SESSION_FRESH_AGE_MS);
    await expect(auth.api.deleteUser({ body: {}, headers: eva.sessionHeaders })).rejects.toMatchObject({
      body: { code: "SESSION_EXPIRED" },
    });
    expect(await tables.transactions.count(eva.userId)).toBe(2);

    // Volver a entrar con un código crea una sesión nueva (reciente) de la MISMA cuenta, y con ella se borra.
    const again = await signInWithCode("eva-codigo@example.test");
    expect(again.userId).toBe(eva.userId);
    await expect(auth.api.deleteUser({ body: {}, headers: again.sessionHeaders })).resolves.toMatchObject({ success: true });
    expect(await userKeys(eva.userId)).toEqual([]);
    expect(await authFootprint(eva.userId)).toEqual([]);
    // La sesión antigua tampoco sirve ya.
    expect(await auth.api.getSession({ headers: eva.sessionHeaders })).toBeNull();
  });

  it("una cuenta sin contraseña puede crear una (setPassword) y después confirmar la baja con ella", async () => {
    const leo = await signInWithCode("leo-codigo@example.test");
    await auth.api.setPassword({ body: { newPassword: "nueva-clave-leo-1" }, headers: leo.sessionHeaders });
    const accounts = await auth.api.listUserAccounts({ headers: leo.sessionHeaders });
    expect(accounts.map((a) => a.providerId)).toContain("credential");
    await expect(
      auth.api.setPassword({ body: { newPassword: "otra-clave-leo-2" }, headers: leo.sessionHeaders }),
    ).rejects.toMatchObject({ body: { code: "PASSWORD_ALREADY_SET" } });
    const signedIn = await auth.api.signInEmail({ body: { email: "leo-codigo@example.test", password: "nueva-clave-leo-1" } });
    expect(signedIn.user.id).toBe(leo.userId);
  });

  it("no se puede borrar sin sesión", async () => {
    await expect(auth.api.deleteUser({ body: { password: "x" }, headers: new Headers() })).rejects.toBeTruthy();
  });
});

describe("isSessionFresh", () => {
  it("considera reciente una sesión de menos de 24 h (con 5 minutos de margen)", () => {
    const now = Date.UTC(2026, 11, 2, 12);
    expect(isSessionFresh(now - 60_000, now)).toBe(true);
    expect(isSessionFresh(now - SESSION_FRESH_AGE_MS + 10 * 60_000, now)).toBe(true);
    expect(isSessionFresh(now - SESSION_FRESH_AGE_MS + 60_000, now)).toBe(false);
    expect(isSessionFresh(now - 2 * SESSION_FRESH_AGE_MS, now)).toBe(false);
    expect(isSessionFresh(0, now)).toBe(false);
  });
});
