import sharp from "sharp";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { KV } from "@/lib/kv";
import { ApiError } from "@/server/api";
import { createTestUser, setupTestDb } from "@/test/db";

// La sesión real necesita el contexto de petición de Next: aquí se sustituye por un usuario fijo.
const current: { id: string | null } = { id: null };
vi.mock("@/server/session", () => ({
  requireApiUser: async () => {
    if (!current.id) throw new ApiError(401, "Inicia sesión para continuar.");
    return { id: current.id, name: "Ana", email: "ana@example.test", image: null, emailVerified: true };
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

const own = await import("@/app/api/profile/avatar/route");
const pub = await import("@/app/api/public/avatar/[handle]/route");
const { getProfileOverview, updateProfile } = await import("./service");

beforeAll(async () => {
  await setupTestDb();
});

const APP = "http://localhost:3000";

async function upload(image: Buffer, headers: Record<string, string> = {}) {
  const form = new FormData();
  form.append("image", new Blob([new Uint8Array(image)], { type: "image/png" }), "foto.png");
  const body = new Request(`${APP}/api/profile/avatar`, { method: "POST", body: form });
  return own.POST(
    new Request(`${APP}/api/profile/avatar`, {
      method: "POST",
      headers: { "content-type": body.headers.get("content-type")!, ...headers },
      body: await body.arrayBuffer(),
    }),
    undefined,
  );
}

const publicGet = (handle: string) => pub.GET(new Request(`${APP}/api/public/avatar/${handle}`), { params: Promise.resolve({ handle }) });

describe("rutas de la foto de perfil", () => {
  it("exigen sesión y rechazan envíos desde otro origen", async () => {
    current.id = null;
    expect((await own.GET(new Request(`${APP}/api/profile/avatar`), undefined)).status).toBe(401);
    current.id = await createTestUser();
    const png = await sharp({ create: { width: 300, height: 200, channels: 3, background: "#123456" } }).png().toBuffer();
    expect((await upload(png, { origin: "https://malo.example", "sec-fetch-site": "cross-site" })).status).toBe(403);
  });

  it("sube, sirve la propia (privada) y la pública solo si el perfil es público", async () => {
    current.id = await createTestUser();
    const png = await sharp({ create: { width: 300, height: 200, channels: 3, background: "#123456" } }).png().toBuffer();
    const res = await upload(png);
    expect(res.status).toBe(200);
    const { avatarVersion } = (await res.json()) as { avatarVersion: number };
    expect(avatarVersion).toBeGreaterThan(0);

    const mine = await own.GET(new Request(`${APP}/api/profile/avatar?v=${avatarVersion}`), undefined);
    expect(mine.status).toBe(200);
    expect(mine.headers.get("Content-Type")).toBe("image/webp");
    expect(mine.headers.get("Cache-Control")).toBe("private, max-age=3600");
    expect(mine.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(mine.headers.get("Content-Security-Policy")).toContain("sandbox");
    expect((await sharp(Buffer.from(await mine.arrayBuffer())).metadata()).format).toBe("webp");

    await getProfileOverview(current.id, { name: "Ana", email: "ana@example.test" });
    await updateProfile(current.id, { name: "Ana", email: "ana@example.test" }, { handle: "ruta-foto" });
    expect((await publicGet("ruta-foto")).status).toBe(404);
    await updateProfile(current.id, { name: "Ana", email: "ana@example.test" }, { isPublic: true });
    const shown = await publicGet("ruta-foto");
    expect(shown.status).toBe(200);
    expect(shown.headers.get("Cache-Control")).toBe("public, max-age=300, s-maxage=300");
    expect(shown.headers.get("Cross-Origin-Resource-Policy")).toBe("cross-origin");
    expect(shown.headers.get("Content-Security-Policy")).toContain("sandbox");
    const missing = await publicGet("no-existe");
    expect(missing.status).toBe(404);
    expect(missing.headers.get("Cache-Control")).toBe("no-store");
  });

  it("límite diario de subidas por IP (en Redis), sin frenar a cuentas nuevas desde otras IP", async () => {
    process.env.AVATAR_UPLOADS_PER_IP_DAY = "2";
    try {
      const png = await sharp({ create: { width: 300, height: 200, channels: 3, background: "#654321" } }).png().toBuffer();
      const ip = { "x-forwarded-for": "198.51.100.77" };
      // Tres cuentas recién creadas desde la misma conexión: la tercera ya no puede.
      for (let i = 0; i < 2; i++) {
        current.id = await createTestUser();
        expect((await upload(png, ip)).status).toBe(200);
      }
      current.id = await createTestUser();
      const blocked = await upload(png, ip);
      expect(blocked.status).toBe(429);
      expect(((await blocked.json()) as { error: string }).error).toMatch(/demasiadas fotos de perfil.*mañana/);
      // Desde otra conexión, una cuenta nueva sí puede.
      expect((await upload(png, { "x-forwarded-for": "198.51.100.78" })).status).toBe(200);
    } finally {
      delete process.env.AVATAR_UPLOADS_PER_IP_DAY;
    }
  });

  it("la foto pública repetida (o de una dirección desconocida) no vuelve a tocar Redis", async () => {
    current.id = await createTestUser();
    const png = await sharp({ create: { width: 300, height: 200, channels: 3, background: "#224466" } }).png().toBuffer();
    const { avatarVersion } = (await (await upload(png, { "x-forwarded-for": "198.51.100.90" })).json()) as { avatarVersion: number };
    await getProfileOverview(current.id, { name: "Ana", email: "ana@example.test" });
    await updateProfile(current.id, { name: "Ana", email: "ana@example.test" }, { handle: "cacheada", isPublic: true });
    const target = (globalThis as unknown as { __caudalKV: { kv: KV } }).__caudalKV.kv;
    const spies = [vi.spyOn(target, "get"), vi.spyOn(target, "mget")];
    const versioned = (handle: string) =>
      pub.GET(new Request(`${APP}/api/public/avatar/${handle}?v=${avatarVersion}`), { params: Promise.resolve({ handle }) });
    expect((await versioned("cacheada")).status).toBe(200);
    expect((await publicGet("desconocida-x")).status).toBe(404);
    const first = spies.reduce((n, spy) => n + spy.mock.calls.length, 0);
    expect(first).toBe(3);
    for (let i = 0; i < 30; i++) {
      expect((await versioned("cacheada")).status).toBe(200);
      expect((await publicGet("desconocida-x")).status).toBe(404);
    }
    expect(spies.reduce((n, spy) => n + spy.mock.calls.length, 0)).toBe(first);
    vi.restoreAllMocks();
  });

  it("rechaza un fichero que no es una imagen", async () => {
    current.id = await createTestUser();
    const res = await upload(Buffer.from("<html><script>alert(1)</script></html>"));
    expect(res.status).toBe(415);
  });
});
