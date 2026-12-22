import sharp from "sharp";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { USER_KEY_NAMES, userKey } from "@/lib/db";
import type { KV } from "@/lib/kv";
import { ApiError } from "@/server/api";
import { purgeUserData } from "@/server/purge";
import { createTransaction, deleteTransaction } from "@/server/transactions";
import { collectUserData } from "@/features/settings/export-data";
import { buildExportJson } from "@/features/settings/export";
import { createTestUser, kv, setupTestDb } from "@/test/db";
import { FRAMES } from "../catalog";
import { legal } from "@/lib/site";
import {
  AVATAR_SIZE,
  MAX_AVATAR_BYTES,
  avatarStorageBudgetBytes,
  normalizeAvatar,
  resetAvatarBudgetWarning,
  warnIfAvatarBudgetHigh,
} from "./avatar";
import { GLOBAL_AVATAR_BYTES_KEY, handleKey, profileKey, referralCodeKey } from "./keys";
import { PUBLIC_CACHE_TTL_MS, clearPublicCaches } from "./public-cache";
import { REFERRAL_MAX_ACCOUNT_AGE_MS } from "./referrals";
import {
  applyReferral,
  claimFrame,
  claimInvite,
  findReferrer,
  getAvatar,
  getHeaderProfile,
  getProfileOverview,
  getPublicAvatar,
  getPublicProfile,
  removeAvatar,
  setAvatar,
  updateProfile,
} from "./service";

// Aquí se prueba el comportamiento con los marcos ya lanzados; el de "Próximamente" está en
// `frames-soon.server.test.ts`.
vi.mock("../catalog", async (original) => ({ ...(await original<typeof import("../catalog")>()), FRAME_UNLOCKS_OPEN: true }));

const account = { name: "Ana Pérez", email: "ana@example.test" };

beforeAll(async () => {
  await setupTestDb();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** Cuenta las órdenes que llegan al almacén (con prefijo) mientras se ejecuta `fn`. */
async function countCommands<T>(fn: () => Promise<T>): Promise<{ result: T; calls: string[] }> {
  await kv.get("calentar");
  const target = (globalThis as unknown as { __caudalKV?: { kv: KV } }).__caudalKV?.kv;
  if (!target) throw new Error("El almacén aún no se ha creado.");
  const record = target as unknown as Record<string, unknown>;
  const calls: string[] = [];
  const originals = new Map<string, unknown>();
  for (const name of Object.keys(record)) {
    const original = record[name];
    if (typeof original !== "function") continue;
    originals.set(name, original);
    record[name] = (...args: unknown[]) => {
      calls.push(name);
      return (original as (...a: unknown[]) => unknown).apply(target, args);
    };
  }
  try {
    return { result: await fn(), calls };
  } finally {
    for (const [name, original] of originals) record[name] = original;
  }
}

async function expectApiError(promise: Promise<unknown>, status: number): Promise<ApiError> {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(ApiError);
  expect((error as ApiError).status).toBe(status);
  return error as ApiError;
}

const expense = (date = "2026-11-02") => ({ kind: "expense" as const, amountCents: 1250, date, categoryId: "ocio" });

/** Usuario con perfil público en `handle`. */
async function publicUser(handle: string, name = "Ana Pérez"): Promise<string> {
  const userId = await createTestUser({ name });
  await getProfileOverview(userId, { name, email: "x@example.test" });
  await updateProfile(userId, { name, email: "x@example.test" }, { handle, isPublic: true });
  return userId;
}

async function setAccountCreatedAt(userId: string, ms: number): Promise<void> {
  const record = await kv.get<Record<string, unknown>>(`ba:user:${userId}`);
  await kv.set(`ba:user:${userId}`, { ...record, createdAt: new Date(ms).toISOString() });
}

function photoWithExif(width = 1200, height = 800): Promise<Buffer> {
  return sharp({ create: { width, height, channels: 3, background: "#3366aa" } })
    .jpeg()
    .withMetadata({ orientation: 6, exif: { IFD0: { Make: "PhoneMaker", Model: "Phone X", Copyright: "secreto" } } })
    .toBuffer();
}

function noise(width: number, height: number): Promise<Buffer> {
  const px = Buffer.alloc(width * height * 3);
  let seed = 987;
  for (let i = 0; i < px.length; i++) {
    seed = (seed * 1103515245 + 12345) >>> 0;
    px[i] = seed >>> 24;
  }
  return sharp(px, { raw: { width, height, channels: 3 } }).png().toBuffer();
}

describe("perfil público: privacidad", () => {
  it("enseña SOLO los campos de PublicProfile, sin correo, importes, contadores ni id", async () => {
    const userId = await publicUser("ana.perez");
    await createTransaction(userId, expense());
    await getProfileOverview(userId, account); // consigue "Primer paso"
    const pub = await getPublicProfile("ana.perez");
    expect(pub).not.toBeNull();
    expect(Object.keys(pub!).sort()).toEqual(["avatarVersion", "badges", "displayName", "frameId", "handle", "memberSince", "referralCode"]);
    expect(pub!.displayName).toBe("Ana Pérez");
    expect(pub!.badges).toEqual([{ id: "primer-movimiento", title: "Primer paso", description: "Apunta tu primer movimiento." }]);
    for (const badge of pub!.badges) expect(Object.keys(badge).sort()).toEqual(["description", "id", "title"]);
    expect(pub!.memberSince).toMatch(/^\d{4}-\d{2}$/);
    const json = JSON.stringify(pub);
    expect(json).not.toContain(userId);
    expect(json).not.toContain("@");
    expect(json).not.toContain("1250");
    // Sin distinguir mayúsculas ni la arroba inicial.
    expect((await getPublicProfile("@Ana.Perez"))?.handle).toBe("ana.perez");
  });

  it("privado, desconocido o con una dirección no válida → null", async () => {
    const userId = await publicUser("privado1");
    await updateProfile(userId, account, { isPublic: false });
    expect(await getPublicProfile("privado1")).toBeNull();
    expect(await getPublicProfile("nadie-por-aqui")).toBeNull();
    expect(await getPublicProfile("../../etc")).toBeNull();
    expect(await getPublicProfile("")).toBeNull();
    // Privado por defecto: tener dirección no lo hace público.
    const other = await createTestUser();
    await updateProfile(other, account, { handle: "solo-direccion" });
    expect(await getPublicProfile("solo-direccion")).toBeNull();
  });

  it("el nombre por defecto nunca sale del correo", async () => {
    const userId = await createTestUser({ name: "" });
    const overview = await getProfileOverview(userId, { name: "", email: "mi.nombre.real@example.test" });
    expect(overview.profile.displayName).toBe("Persona usuaria");
    await updateProfile(userId, { name: "", email: "mi.nombre.real@example.test" }, { handle: "sin-nombre", isPublic: true });
    expect((await getPublicProfile("sin-nombre"))?.displayName).toBe("Persona usuaria");
  });

  it("hacerlo público exige una dirección; quitar la dirección lo hace privado", async () => {
    const userId = await createTestUser();
    const error = await expectApiError(updateProfile(userId, account, { isPublic: true }), 400);
    expect(error.fieldErrors?.handle).toBeDefined();
    await updateProfile(userId, account, { handle: "temporal", isPublic: true });
    const after = await updateProfile(userId, account, { handle: null });
    expect(after.isPublic).toBe(false);
    expect(await kv.get(handleKey("temporal"))).toBeNull();
  });

  it("valida nombres y direcciones", async () => {
    const userId = await createTestUser();
    await expectApiError(updateProfile(userId, account, { handle: "admin" }), 400);
    await expectApiError(updateProfile(userId, account, { handle: "a" }), 400);
    await expectApiError(updateProfile(userId, account, { handle: "con espacio" }), 400);
    await expectApiError(updateProfile(userId, account, { displayName: "   " }), 400);
    await expectApiError(updateProfile(userId, account, { displayName: "x".repeat(41) }), 400);
    await expectApiError(updateProfile(userId, account, { displayName: "Soporte Control Diario" }), 400);
    const ok = await updateProfile(userId, account, { displayName: "  Ana   la   del   café  " });
    expect(ok.displayName).toBe("Ana la del café");
  });
});

describe("direcciones públicas: reserva y liberación", () => {
  it("dos personas a la vez por la misma dirección: solo una la consigue", async () => {
    const a = await createTestUser();
    const b = await createTestUser();
    await Promise.all([getProfileOverview(a, account), getProfileOverview(b, account)]);
    const results = await Promise.allSettled([
      updateProfile(a, account, { handle: "la-buena" }),
      updateProfile(b, account, { handle: "la-buena" }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const rejected = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
    expect((rejected.reason as ApiError).status).toBe(409);
    const owner = await kv.get<string>(handleKey("la-buena"));
    expect([a, b]).toContain(owner);
  });

  it("al cambiarla se suelta la anterior y otra persona puede usarla", async () => {
    const a = await createTestUser();
    const b = await createTestUser();
    await updateProfile(a, account, { handle: "primera" });
    await expectApiError(updateProfile(b, account, { handle: "primera" }), 409);
    await updateProfile(a, account, { handle: "segunda" });
    expect(await kv.get(handleKey("primera"))).toBeNull();
    expect(await kv.get(handleKey("segunda"))).toBe(a);
    await updateProfile(b, account, { handle: "primera" });
    expect(await kv.get(handleKey("primera"))).toBe(b);
    // Repetir la misma dirección no es un cambio.
    await updateProfile(b, account, { handle: "primera" });
    expect(await kv.get(handleKey("primera"))).toBe(b);
  });
});

describe("foto de perfil", () => {
  it("rechaza lo que no es una imagen, vacío o demasiado grande", async () => {
    await expectApiError(normalizeAvatar(new Uint8Array(0)), 400);
    await expectApiError(normalizeAvatar(Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>")), 415);
    await expectApiError(normalizeAvatar(Buffer.from("%PDF-1.7 ......................")), 415);
    // Cabecera JPEG con basura: se rechaza al decodificar.
    await expectApiError(normalizeAvatar(Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64, 7)])), 415);
    await expectApiError(normalizeAvatar(new Uint8Array(4 * 1024 * 1024 + 1)), 413);
  });

  it("recorta a 256×256 WebP y quita todos los metadatos", async () => {
    const out = await normalizeAvatar(await photoWithExif());
    const meta = await sharp(out).metadata();
    expect(meta.format).toBe("webp");
    expect(meta.width).toBe(AVATAR_SIZE);
    expect(meta.height).toBe(AVATAR_SIZE);
    expect(meta.exif).toBeUndefined();
    expect(meta.icc).toBeUndefined();
    expect(meta.xmp).toBeUndefined();
    expect(out.includes(Buffer.from("PhoneMaker"))).toBe(false);
    expect(out.includes(Buffer.from("secreto"))).toBe(false);
    expect(out.length).toBeLessThanOrEqual(MAX_AVATAR_BYTES);
  });

  it("una foto con mucho detalle queda por debajo del tope", async () => {
    const out = await normalizeAvatar(await noise(1600, 1600));
    expect(out.length).toBeLessThanOrEqual(MAX_AVATAR_BYTES);
    expect((await sharp(out).metadata()).width).toBe(AVATAR_SIZE);
  });

  it("subir, sustituir y quitar: versión, contador global y foto pública solo si el perfil es público", async () => {
    await kv.del(GLOBAL_AVATAR_BYTES_KEY);
    const userId = await publicUser("con-foto");
    const { avatarVersion: v1 } = await setAvatar(userId, await photoWithExif());
    const stored1 = Number(await kv.get(GLOBAL_AVATAR_BYTES_KEY));
    expect(stored1).toBeGreaterThan(0);
    expect((await getHeaderProfile(userId)).avatarVersion).toBe(v1);
    expect(await getAvatar(userId)).not.toBeNull();
    expect(await getPublicAvatar("con-foto")).not.toBeNull();

    const { avatarVersion: v2 } = await setAvatar(userId, await noise(400, 400));
    expect(v2).toBeGreaterThan(v1);
    const stored2 = Number(await kv.get(GLOBAL_AVATAR_BYTES_KEY));
    // Sustituir solo cuenta la diferencia.
    const raw = await getAvatar(userId);
    expect(stored2).toBe(4 * Math.ceil(raw!.length / 3));

    await updateProfile(userId, account, { isPublic: false });
    expect(await getPublicAvatar("con-foto")).toBeNull();
    await updateProfile(userId, account, { isPublic: true });
    expect(await getPublicAvatar("con-foto")).not.toBeNull();

    await removeAvatar(userId);
    expect(await getAvatar(userId)).toBeNull();
    expect(await getPublicAvatar("con-foto")).toBeNull();
    expect((await getHeaderProfile(userId)).avatarVersion).toBeNull();
    expect(Number(await kv.get(GLOBAL_AVATAR_BYTES_KEY))).toBe(0);
  });

  it("respeta el presupuesto global de fotos de perfil", async () => {
    vi.stubEnv("AVATAR_STORAGE_BUDGET_MB", "0.001");
    try {
      const userId = await createTestUser();
      await expectApiError(setAvatar(userId, await noise(400, 400)), 503);
      expect(await getAvatar(userId)).toBeNull();
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

describe("marcos: elegir y reclamar", () => {
  it("solo se puede elegir un marco 'disponible'", async () => {
    const userId = await createTestUser();
    expect((await updateProfile(userId, account, { frameId: "oceano" })).frameId).toBe("oceano");
    for (const frameId of ["primer-paso", "oro", "regalo", "navidad"] as const) {
      const error = await expectApiError(updateProfile(userId, account, { frameId }), 400);
      expect(error.fieldErrors?.frameId).toBeDefined();
    }
    await expectApiError(updateProfile(userId, account, { frameId: "inventado" as never }), 400);
    expect((await getHeaderProfile(userId)).frameId).toBe("oceano");
  });

  it("un evento solo se reclama dentro de sus fechas y después es tuyo", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-03T12:00:00Z"));
    const userId = await createTestUser();
    await claimFrame(userId, "navidad");
    await claimFrame(userId, "navidad"); // repetir no falla
    await expectApiError(claimFrame(userId, "halloween"), 409);
    await expectApiError(claimFrame(userId, "cian"), 400);
    await expectApiError(claimFrame(userId, "oro"), 400);
    await expectApiError(claimFrame(userId, "regalo"), 400);
    await expectApiError(claimFrame(userId, "nada" as never), 400);

    vi.setSystemTime(new Date("2027-03-01T12:00:00Z"));
    const overview = await getProfileOverview(userId, account);
    const state = Object.fromEntries(overview.frames.map((f) => [f.id, f.state]));
    expect(state.navidad).toBe("disponible");
    expect(state.halloween).toBe("bloqueado");
    expect(state.oro).toBe("proximamente");
    expect((await updateProfile(userId, account, { frameId: "navidad" })).frameId).toBe("navidad");
    await expectApiError(claimFrame(userId, "navidad"), 409);
  });

  it("los hitos se guardan al conseguirse y no se pierden aunque se borren los datos", async () => {
    const userId = await createTestUser();
    const first = await getProfileOverview(userId, account);
    expect(first.newlyUnlocked).toEqual([]);
    expect(first.frames).toHaveLength(FRAMES.length);
    expect(first.profile.referralCode).toMatch(/^[a-hj-np-z2-9]{8}$/);

    const tx = await createTransaction(userId, expense());
    const second = await getProfileOverview(userId, account);
    expect(second.newlyUnlocked).toEqual(["primer-paso"]);
    expect(second.milestones.find((m) => m.id === "primer-movimiento")).toMatchObject({ done: true, current: 1 });

    await deleteTransaction(userId, tx.id);
    const third = await getProfileOverview(userId, account);
    expect(third.newlyUnlocked).toEqual([]);
    expect(third.metrics.movimientos).toBe(0);
    expect(third.milestones.find((m) => m.id === "primer-movimiento")?.done).toBe(true);
    expect(third.frames.find((f) => f.id === "primer-paso")?.state).toBe("disponible");
    expect((await updateProfile(userId, account, { frameId: "primer-paso" })).frameId).toBe("primer-paso");
    // El mismo código de invitación en cada carga.
    expect(third.profile.referralCode).toBe(first.profile.referralCode);
  });

  it("métricas: días, meses y tickets salen de los movimientos", async () => {
    const userId = await createTestUser();
    await createTransaction(userId, expense("2026-10-01"));
    await createTransaction(userId, expense("2026-10-01"));
    await createTransaction(userId, { ...expense("2026-11-05"), receiptId: "r1" });
    const { metrics } = await getProfileOverview(userId, account);
    expect(metrics).toMatchObject({ movimientos: 3, dias: 2, meses: 2, tickets: 1, referidos: 0, inversiones: 0 });
  });
});

describe("invitaciones", () => {
  async function codeOf(userId: string): Promise<string> {
    return (await getProfileOverview(userId, account)).profile.referralCode;
  }

  it("nunca a uno mismo, ni con un código inexistente o mal formado", async () => {
    const userId = await createTestUser();
    const code = await codeOf(userId);
    expect(await applyReferral(userId, code)).toEqual({ applied: false });
    expect(await applyReferral(userId, "zzzzzzzz")).toEqual({ applied: false });
    expect(await applyReferral(userId, "no vale")).toEqual({ applied: false });
    expect(await findReferrer("zzzzzzzz")).toBeNull();
  });

  it("solo cuentas recién creadas, y una sola vez", async () => {
    const referrer = await createTestUser();
    const other = await createTestUser();
    const code = await codeOf(referrer);
    const otherCode = await codeOf(other);

    const old = await createTestUser();
    await setAccountCreatedAt(old, Date.now() - REFERRAL_MAX_ACCOUNT_AGE_MS - 60_000);
    expect(await applyReferral(old, code)).toEqual({ applied: false });

    const fresh = await createTestUser();
    expect(await applyReferral(fresh, code.toUpperCase())).toEqual({ applied: true });
    expect(await applyReferral(fresh, code)).toEqual({ applied: false });
    expect(await applyReferral(fresh, otherCode)).toEqual({ applied: false });
    expect((await getProfileOverview(other, account)).referrals).toBe(0);
  });

  it("cuenta cuando la persona invitada apunta su primer movimiento, y solo una vez", async () => {
    const referrer = await createTestUser();
    const code = await codeOf(referrer);
    const invitee = await createTestUser();
    expect(await applyReferral(invitee, code)).toEqual({ applied: true });
    expect((await getProfileOverview(referrer, account)).referrals).toBe(0);

    const tx = await createTransaction(invitee, expense());
    let overview = await getProfileOverview(referrer, account);
    expect(overview.referrals).toBe(1);
    expect(overview.newlyUnlocked).toEqual(["embajador"]);

    await createTransaction(invitee, expense());
    await deleteTransaction(invitee, tx.id);
    await createTransaction(invitee, expense());
    overview = await getProfileOverview(referrer, account);
    expect(overview.referrals).toBe(1);
    expect(overview.newlyUnlocked).toEqual([]);
  });

  it("si ya tenía movimientos al aplicar el código, cuenta en el momento", async () => {
    const referrer = await createTestUser();
    const code = await codeOf(referrer);
    const invitee = await createTestUser();
    await createTransaction(invitee, expense());
    expect(await applyReferral(invitee, code)).toEqual({ applied: true });
    expect((await getProfileOverview(referrer, account)).referrals).toBe(1);
  });

  it("la página de invitación dice quién invita con lo que ha elegido, nunca con el nombre de la cuenta", async () => {
    const referrer = await createTestUser({ name: "Nombre Real Completo" });
    const code = await codeOf(referrer);
    expect(await findReferrer(code)).toEqual({ ownerId: referrer, code, name: null, profile: null });
    await updateProfile(referrer, account, { handle: "invita-ana" });
    expect((await findReferrer(code))?.name).toBe("@invita-ana");
    await updateProfile(referrer, account, { displayName: "Ana" });
    // El nombre sí sale con el perfil privado; la foto, el marco y el enlace al perfil, no.
    expect(await findReferrer(code)).toEqual({ ownerId: referrer, code, name: "Ana", profile: null });
    await updateProfile(referrer, account, { isPublic: true });
    expect((await findReferrer(code))?.profile).toEqual({ handle: "invita-ana", frameId: expect.any(String), avatarVersion: null });
    // Al volver a privado se nota al momento en esta instancia (la caché se olvida).
    await updateProfile(referrer, account, { isPublic: false });
    expect((await findReferrer(code))?.profile).toBeNull();
    expect(await findReferrer("zzzzzzzz")).toBeNull();
  });

  it("quien publicó sin elegir nombre no enseña el de su cuenta al volver a privado", async () => {
    const referrer = await createTestUser();
    const code = await codeOf(referrer);
    await updateProfile(referrer, account, { handle: "sin-elegir", isPublic: true });
    expect((await findReferrer(code))?.name).toBe(account.name);
    await updateProfile(referrer, account, { isPublic: false });
    expect((await findReferrer(code))?.name).toBe("@sin-elegir");
  });

  it("una dirección que se quedó a nombre de alguien que ya no la usa no invita por nadie", async () => {
    const referrer = await createTestUser();
    await updateProfile(referrer, account, { handle: "suelta-nueva" });
    await kv.set(handleKey("suelta-vieja"), referrer);
    expect(await findReferrer("suelta-vieja")).toBeNull();
    expect(await applyReferral(await createTestUser(), "suelta-vieja")).toEqual({ applied: false });
  });

  it("la dirección pública y los enlaces enteros también invitan", async () => {
    const referrer = await createTestUser();
    const code = await codeOf(referrer);
    await updateProfile(referrer, account, { handle: "popular" });
    expect(await findReferrer("Popular")).toMatchObject({ ownerId: referrer, code });
    for (const written of ["popular", "@popular", "https://app.example.test/u/popular", "https://app.example.test/r/popular?utm=x", `app.example.test/r/${code}/`]) {
      expect(await applyReferral(await createTestUser(), written), written).toEqual({ applied: true });
    }
    expect(await getProfileOverview(referrer, account)).toMatchObject({ referrals: 0, pendingReferrals: 5 });
    // Al cambiar de dirección, la vieja deja de ser suya y el código sigue valiendo.
    await updateProfile(referrer, account, { handle: "otra-popular" });
    expect(await findReferrer("popular")).toBeNull();
    expect(await findReferrer("otra-popular")).toMatchObject({ code });
  });

  it("nadie puede quedarse como dirección el código de otra persona", async () => {
    const referrer = await createTestUser();
    const code = await codeOf(referrer);
    const thief = await createTestUser();
    await codeOf(thief);
    const error = await expectApiError(updateProfile(thief, account, { handle: code }), 409);
    expect(error.message).not.toMatch(/código/);
    expect(await findReferrer(code)).toMatchObject({ ownerId: referrer });
  });

  it("decir a mano quién te invitó: funciona una vez y explica por qué no", async () => {
    const referrer = await createTestUser();
    const code = await codeOf(referrer);
    const invitee = await createTestUser();
    expect((await getProfileOverview(invitee, account)).canClaimInvite).toBe(true);
    expect((await expectApiError(claimInvite(invitee, "nadie-se-llama-asi"), 400)).message).toMatch(/No encontramos/);
    expect((await expectApiError(claimInvite(invitee, await codeOf(invitee)), 400)).message).toMatch(/es el tuyo/);
    await claimInvite(invitee, code);
    expect((await getProfileOverview(invitee, account)).canClaimInvite).toBe(false);
    expect((await expectApiError(claimInvite(invitee, code), 409)).message).toMatch(/Ya nos habías dicho/);
    expect(await getProfileOverview(referrer, account)).toMatchObject({ referrals: 0, pendingReferrals: 1 });
    await createTransaction(invitee, expense());
    expect(await getProfileOverview(referrer, account)).toMatchObject({ referrals: 1, pendingReferrals: 0 });

    const old = await createTestUser();
    await setAccountCreatedAt(old, Date.now() - REFERRAL_MAX_ACCOUNT_AGE_MS - 60_000);
    expect((await getProfileOverview(old, account)).canClaimInvite).toBe(false);
    expect((await expectApiError(claimInvite(old, code), 400)).message).toMatch(/primera semana/);
  });

  it("carrera con la baja de quien invita (después de escribir): no deja rastro y puede usar otro código", async () => {
    const referrer = await createTestUser();
    const code = await codeOf(referrer);
    const other = await createTestUser();
    const otherCode = await codeOf(other);
    const invitee = await createTestUser();
    const target = (globalThis as unknown as { __caudalKV: { kv: KV } }).__caudalKV.kv;
    const originalHset = target.hset.bind(target);
    let purged = false;
    vi.spyOn(target, "hset").mockImplementation(async (key, entries) => {
      await originalHset(key, entries);
      if (!purged && key === userKey(referrer, "refs")) {
        purged = true;
        await purgeUserData(referrer);
      }
    });
    expect(await applyReferral(invitee, code)).toEqual({ applied: false });
    vi.restoreAllMocks();
    expect(purged).toBe(true);
    expect(await kv.keys(`${userKey(referrer, "")}*`)).toEqual([]);
    expect(await kv.get(userKey(invitee, "invitedBy"))).toBeNull();
    expect(await applyReferral(invitee, otherCode)).toEqual({ applied: true });
  });

  it("carrera con la baja de quien invita (antes de escribir): no recrea claves de la cuenta borrada", async () => {
    const referrer = await createTestUser();
    const code = await codeOf(referrer);
    const other = await createTestUser();
    const otherCode = await codeOf(other);
    const invitee = await createTestUser();
    const target = (globalThis as unknown as { __caudalKV: { kv: KV } }).__caudalKV.kv;
    const originalSet = target.set.bind(target);
    let purged = false;
    vi.spyOn(target, "set").mockImplementation(async (key, value, opts) => {
      const result = await originalSet(key, value, opts);
      if (!purged && key === userKey(invitee, "invitedBy")) {
        purged = true;
        await purgeUserData(referrer);
      }
      return result;
    });
    expect(await applyReferral(invitee, code)).toEqual({ applied: false });
    vi.restoreAllMocks();
    expect(purged).toBe(true);
    expect(await kv.keys(`${userKey(referrer, "")}*`)).toEqual([]);
    expect(await kv.get(userKey(invitee, "invitedBy"))).toBeNull();
    expect(await applyReferral(invitee, otherCode)).toEqual({ applied: true });
  });

  it("crear un movimiento: ninguna orden extra si no es el primero; una si lo es", async () => {
    const userId = await createTestUser();
    const first = await countCommands(() => createTransaction(userId, expense()));
    expect(first.calls).toEqual(["hlen", "hsetnx", "get"]);
    const next = await countCommands(() => createTransaction(userId, expense()));
    expect(next.calls).toEqual(["hlen", "hsetnx"]);
  });

  it("un fallo al contar la invitación nunca impide guardar el movimiento", async () => {
    const referrer = await createTestUser();
    const code = await codeOf(referrer);
    const invitee = await createTestUser();
    await applyReferral(invitee, code);
    const target = (globalThis as unknown as { __caudalKV: { kv: KV } }).__caudalKV.kv;
    vi.spyOn(target, "hsetIfExists").mockRejectedValue(new Error("Redis caído"));
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    await expect(createTransaction(invitee, expense())).resolves.toMatchObject({ amountCents: 1250 });
  });

  it("borrar la cuenta invitada deja de contarla; borrar la que invita limpia su rastro", async () => {
    const referrer = await createTestUser();
    const code = await codeOf(referrer);
    const invitee = await createTestUser();
    await applyReferral(invitee, code);
    await createTransaction(invitee, expense());
    expect((await getProfileOverview(referrer, account)).referrals).toBe(1);

    await purgeUserData(invitee);
    expect(await kv.hkeys(userKey(referrer, "refs"))).toEqual([]);
    const after = await getProfileOverview(referrer, account);
    expect(after.referrals).toBe(0);
    // El marco conseguido se queda.
    expect(after.frames.find((f) => f.id === "embajador")?.state).toBe("disponible");

    const invitee2 = await createTestUser();
    await applyReferral(invitee2, code);
    expect(await kv.get(userKey(invitee2, "invitedBy"))).not.toBeNull();
    await purgeUserData(referrer);
    expect(await kv.get(userKey(invitee2, "invitedBy"))).toBeNull();
    expect(await kv.get(referralCodeKey(code))).toBeNull();
    expect(await findReferrer(code)).toBeNull();
    // El primer movimiento de quien fue invitado no recrea nada de la cuenta borrada.
    await createTransaction(invitee2, expense());
    expect(await kv.keys(`${userKey(referrer, "")}*`)).toEqual([]);
  });
});

describe("baja y exportación", () => {
  it("la baja borra perfil, foto, dirección, código y devuelve los bytes de la foto", async () => {
    await kv.del(GLOBAL_AVATAR_BYTES_KEY);
    const userId = await publicUser("para-borrar");
    await setAvatar(userId, await photoWithExif());
    const code = (await getProfileOverview(userId, account)).profile.referralCode;
    expect(Number(await kv.get(GLOBAL_AVATAR_BYTES_KEY))).toBeGreaterThan(0);
    for (const name of ["profile", "avatar", "refs", "invitedBy"]) expect(USER_KEY_NAMES).toContain(name);

    await purgeUserData(userId);
    expect(await kv.keys(`${userKey(userId, "")}*`)).toEqual([]);
    expect(await kv.get(handleKey("para-borrar"))).toBeNull();
    expect(await kv.get(referralCodeKey(code))).toBeNull();
    expect(Number(await kv.get(GLOBAL_AVATAR_BYTES_KEY))).toBe(0);
    expect(await getPublicProfile("para-borrar")).toBeNull();
    // La dirección queda libre.
    const other = await createTestUser();
    await updateProfile(other, account, { handle: "para-borrar" });
    // Repetir la baja no falla ni toca la dirección de otra persona.
    await purgeUserData(userId);
    expect(await kv.get(handleKey("para-borrar"))).toBe(other);
  });

  it("la exportación incluye el perfil, sin datos de otras personas", async () => {
    const referrer = await createTestUser();
    const code = (await getProfileOverview(referrer, account)).profile.referralCode;
    const userId = await publicUser("exportable");
    await setAccountCreatedAt(userId, Date.now());
    await applyReferral(userId, code);
    const invitee = await createTestUser();
    await applyReferral(invitee, (await getProfileOverview(userId, account)).profile.referralCode);
    await setAvatar(userId, await photoWithExif());

    const json = buildExportJson(await collectUserData(userId), {
      generatedAt: new Date(),
      baseUrl: "https://app.example.test",
      appName: "Velora",
    });
    expect(json.profile).toMatchObject({
      displayName: "Ana Pérez",
      handle: "exportable",
      isPublic: true,
      publicUrl: "https://app.example.test/u/exportable",
      avatarUrl: "https://app.example.test/api/profile/avatar",
      referralCode: expect.stringMatching(/^[a-hj-np-z2-9]{8}$/),
      joinedWithInvitation: true,
      referrals: { counted: 0, total: 1 },
      publicData: { accounts: [], concepts: false, investments: false, operations: false, wallets: false },
    });
    const text = JSON.stringify(json.profile);
    expect(text).not.toContain(referrer);
    expect(text).not.toContain(invitee);
  });
});

describe("coste en órdenes", () => {
  it("cabecera: 1; perfil público: 2; foto pública: 2; página del perfil: 7 (8 en una cuenta nueva)", async () => {
    clearPublicCaches();
    const userId = await publicUser("medida");
    await setAvatar(userId, await photoWithExif());
    await getProfileOverview(userId, account);
    expect((await countCommands(() => getHeaderProfile(userId))).calls).toHaveLength(1);
    expect((await countCommands(() => getPublicProfile("medida"))).calls).toHaveLength(2);
    expect((await countCommands(() => getPublicAvatar("medida"))).calls).toHaveLength(2);
    expect((await countCommands(() => getProfileOverview(userId, account))).calls).toHaveLength(8);
    const raw = await kv.get<Record<string, unknown>>(profileKey(userId));
    await kv.set(profileKey(userId), { ...raw, memberSince: "2025-01" });
    expect((await countCommands(() => getProfileOverview(userId, account))).calls).toHaveLength(7);
    expect((await countCommands(() => getPublicProfile("no-existe"))).calls).toHaveLength(1);
    expect((await countCommands(() => getPublicProfile("NO VALE"))).calls).toHaveLength(0);
  });
});

describe("páginas públicas: caché en memoria (sin coste en Redis al repetir)", () => {
  it("repetir la misma dirección, una desconocida o un código no vuelve a tocar Redis", async () => {
    clearPublicCaches();
    const userId = await publicUser("repetida");
    await setAvatar(userId, await photoWithExif());
    const code = (await getProfileOverview(userId, account)).profile.referralCode;

    expect((await countCommands(() => getPublicProfile("repetida"))).calls).toHaveLength(2);
    expect((await countCommands(() => getPublicAvatar("repetida"))).calls).toHaveLength(2);
    expect((await countCommands(() => getPublicProfile("desconocida"))).calls).toHaveLength(1);
    expect((await countCommands(() => getPublicAvatar("desconocida"))).calls).toHaveLength(1);
    expect((await countCommands(() => findReferrer(code))).calls).toHaveLength(2);
    // Puede ser un código o una dirección: se miran los dos.
    expect((await countCommands(() => findReferrer("zzzzzzzz"))).calls).toHaveLength(2);

    // 50 visitas anónimas más de cada cosa: ninguna orden.
    const repeated = await countCommands(async () => {
      for (let i = 0; i < 50; i++) {
        await getPublicProfile("repetida");
        await getPublicProfile("REPETIDA");
        await getPublicAvatar("repetida");
        await getPublicProfile("desconocida");
        await getPublicAvatar("desconocida");
        await findReferrer(code);
        await findReferrer("zzzzzzzz");
      }
    });
    expect(repeated.calls).toEqual([]);
    expect(await getPublicProfile("repetida")).toMatchObject({ handle: "repetida" });
    expect(await getPublicProfile("desconocida")).toBeNull();
  });

  it("caduca a los 45 s y se olvida al momento al hacerlo privado, quitar la foto o borrar la cuenta", async () => {
    clearPublicCaches();
    const userId = await publicUser("olvidable");
    const version = (await setAvatar(userId, await photoWithExif())).avatarVersion;
    expect(await getPublicProfile("olvidable")).not.toBeNull();
    expect(await getPublicAvatar("olvidable")).not.toBeNull();

    // Caducidad: pasado el plazo vuelve a leer.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.now() + PUBLIC_CACHE_TTL_MS + 1000);
    expect((await countCommands(() => getPublicProfile("olvidable"))).calls).toHaveLength(2);
    vi.useRealTimers();

    // Otra versión de la foto (cambiada en otra instancia): se vuelve a leer, nunca se sirve la vieja.
    expect((await countCommands(() => getPublicAvatar("olvidable", version))).calls).toHaveLength(0);
    expect((await countCommands(() => getPublicAvatar("olvidable", version + 1))).calls).toHaveLength(2);

    await removeAvatar(userId);
    expect(await getPublicAvatar("olvidable")).toBeNull();
    await updateProfile(userId, account, { isPublic: false });
    expect(await getPublicProfile("olvidable")).toBeNull();
    await updateProfile(userId, account, { isPublic: true });
    expect(await getPublicProfile("olvidable")).not.toBeNull();
    await updateProfile(userId, account, { handle: "otra-olvidable" });
    expect(await getPublicProfile("olvidable")).toBeNull();
    expect(await getPublicProfile("otra-olvidable")).not.toBeNull();
    await purgeUserData(userId);
    expect(await getPublicProfile("otra-olvidable")).toBeNull();
  });
});

describe("moderación", () => {
  /** Lo que hace `scripts/moderar-perfil.mjs --ocultar`. */
  async function moderate(userId: string): Promise<void> {
    const raw = await kv.get<Record<string, unknown>>(profileKey(userId));
    await kv.set(profileKey(userId), { ...raw, moderated: true, isPublic: false, displayName: null });
  }

  it("un perfil retirado no vuelve a ser público, no sube foto y nunca se resuelve", async () => {
    clearPublicCaches();
    const userId = await publicUser("retirado");
    const code = (await getProfileOverview(userId, account)).profile.referralCode;
    await moderate(userId);
    clearPublicCaches();
    expect(await getPublicProfile("retirado")).toBeNull();

    const error = await expectApiError(updateProfile(userId, account, { isPublic: true }), 403);
    expect(error.message).toMatch(/normas/);
    expect(error.message).toContain(legal.email);
    const photo = await expectApiError(setAvatar(userId, await photoWithExif()), 403);
    expect(photo.message).toContain(legal.email);
    // Sí puede seguir cambiando lo demás (sigue privado).
    await updateProfile(userId, account, { displayName: "Otra" });
    expect((await getProfileOverview(userId, account)).profile.isPublic).toBe(false);

    // Aunque lo guardado diga "público" (p. ej. un dato antiguo), la marca manda.
    const raw = await kv.get<Record<string, unknown>>(profileKey(userId));
    await kv.set(profileKey(userId), { ...raw, isPublic: true, displayName: "Otra" });
    clearPublicCaches();
    expect(await getPublicProfile("retirado")).toBeNull();
    expect(await getPublicAvatar("retirado")).toBeNull();
    expect(await findReferrer(code)).toMatchObject({ name: null, profile: null });

    // Restaurado (`--restaurar`): vuelve a poder publicarlo.
    await kv.set(profileKey(userId), { ...raw, moderated: false, isPublic: false });
    await updateProfile(userId, account, { isPublic: true });
    expect(await getPublicProfile("retirado")).not.toBeNull();
  });

  it("las direcciones con la marca o que equivalen a una reservada se rechazan", async () => {
    const userId = await createTestUser();
    for (const handle of ["beneficio.diario", "control-diario", "control_diario.es", "x.beneficiodiario", "a.d.m.i.n", "so-por-te"]) {
      await expectApiError(updateProfile(userId, account, { handle }), 400);
    }
    await updateProfile(userId, account, { handle: "diario.de.ana" });
  });
});

describe("baja que falla a mitad y se repite", () => {
  it("no descuenta dos veces los bytes de la foto", async () => {
    await kv.del(GLOBAL_AVATAR_BYTES_KEY);
    const keep = await createTestUser();
    const gone = await createTestUser();
    await setAvatar(keep, await photoWithExif());
    await setAvatar(gone, await noise(300, 300));
    const keepBytes = (await kv.get<{ avatarBytes: number }>(profileKey(keep)))!.avatarBytes;
    const goneBytes = (await kv.get<{ avatarBytes: number }>(profileKey(gone)))!.avatarBytes;
    expect(Number(await kv.get(GLOBAL_AVATAR_BYTES_KEY))).toBe(keepBytes + goneBytes);

    const target = (globalThis as unknown as { __caudalKV: { kv: KV } }).__caudalKV.kv;
    const originalAtomic = target.atomic.bind(target);
    vi.spyOn(target, "atomic").mockImplementation(async (ops) => {
      // Falla el paso posterior: el borrado de todas las tablas del usuario.
      if (ops.some((o) => o.key === userKey(gone, "tx"))) throw new Error("Redis caído");
      return originalAtomic(ops);
    });
    await expect(purgeUserData(gone)).rejects.toThrow("Redis caído");
    vi.restoreAllMocks();
    expect(Number(await kv.get(GLOBAL_AVATAR_BYTES_KEY))).toBe(keepBytes);
    expect(await getAvatar(gone)).toBeNull();

    await purgeUserData(gone);
    expect(Number(await kv.get(GLOBAL_AVATAR_BYTES_KEY))).toBe(keepBytes);
    expect(await kv.keys(`${userKey(gone, "")}*`)).toEqual([]);
  });
});

describe("direcciones que quedaron reservadas por error", () => {
  it("si el perfil de quien la tiene ya no la usa (o no existe), otra persona la recupera", async () => {
    const a = await createTestUser();
    const b = await createTestUser();
    await updateProfile(a, account, { handle: "huerfana" });
    await updateProfile(a, account, { handle: "la-nueva" });
    // Simula que falló soltar la anterior.
    await kv.set(handleKey("huerfana"), a);
    await updateProfile(b, account, { handle: "huerfana" });
    expect(await kv.get(handleKey("huerfana"))).toBe(b);
    expect(await kv.get(handleKey("la-nueva"))).toBe(a);

    // De una cuenta que ya no existe.
    await kv.set(handleKey("de-nadie"), "u_ya_no_existe_0001");
    await updateProfile(a, account, { handle: "de-nadie" });
    expect(await kv.get(handleKey("de-nadie"))).toBe(a);

    // Si la usa de verdad, sigue siendo suya.
    await expectApiError(updateProfile(b, account, { handle: "de-nadie" }), 409);
    expect(await kv.get(handleKey("de-nadie"))).toBe(a);
  });
});

describe("foto de perfil: límites", () => {
  it("rechaza imágenes de más de ~25 megapíxeles sin decodificarlas", async () => {
    const huge = await sharp({ create: { width: 6000, height: 5000, channels: 3, background: "#808080" } }).png().toBuffer();
    expect(huge.length).toBeLessThan(4 * 1024 * 1024);
    await expectApiError(normalizeAvatar(huge), 415);
  });

  it("avisa UNA vez cuando las fotos pasan del 80 % del presupuesto", async () => {
    resetAvatarBudgetWarning();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    expect(warnIfAvatarBudgetHigh(80, 100)).toBe(false);
    expect(warnIfAvatarBudgetHigh(81, 100)).toBe(true);
    expect(warnIfAvatarBudgetHigh(95, 100)).toBe(false);
    expect(warn).toHaveBeenCalledTimes(1);
    resetAvatarBudgetWarning();
  });

  it("subir una foto que deja el total por encima del 80 % deja un aviso en el registro", async () => {
    resetAvatarBudgetWarning();
    await kv.set(GLOBAL_AVATAR_BYTES_KEY, Math.floor(avatarStorageBudgetBytes() * 0.8));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    await setAvatar(await createTestUser(), await photoWithExif());
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).toMatch(/80 %/);
    await kv.del(GLOBAL_AVATAR_BYTES_KEY);
    resetAvatarBudgetWarning();
  });
});
