import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { NATIVE_UA_MARKER } from "@/components/pwa/platform";
import { updateProfile } from "@/features/profile/server/service";
import { AUTH_COOKIE_PREFIX } from "@/lib/auth-shared";
import { proxy } from "@/proxy";
import { requireUser } from "@/server/session";
import { createTestUser, setupTestDb } from "./db";

const session = vi.hoisted(() => ({ user: { id: "", name: "", email: "" } }));
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => new Map() }));
vi.mock("@/lib/auth", () => ({ auth: { api: { getSession: async () => ({ session: {}, user: { ...session.user, image: null, emailVerified: true } }) } } }));

beforeAll(async () => {
  await setupTestDb();
});

describe("nombre de una cuenta creada con un código", () => {
  beforeEach(async () => {
    session.user = { id: await createTestUser(), name: "", email: "alguien@example.test" };
  });

  it("sin nombre en ningún sitio, vacío: el inicio lo pide", async () => {
    expect((await requireUser()).name).toBe("");
  });

  it("vale el que haya puesto en Mi perfil", async () => {
    await updateProfile(session.user.id, { name: "", email: session.user.email }, { displayName: "Ana Pérez" });
    expect((await requireUser()).name).toBe("Ana Pérez");
  });

  it("el de la cuenta manda sobre el público", async () => {
    await updateProfile(session.user.id, { name: "", email: session.user.email }, { displayName: "Anita" });
    session.user.name = "Ana Pérez";
    expect((await requireUser()).name).toBe("Ana Pérez");
  });
});

describe("portada desde la app del móvil", () => {
  const visit = (headers: Record<string, string>) => proxy(new NextRequest("http://localhost:3000/", { headers })).headers.get("location");
  const native = { "user-agent": `Mozilla/5.0 (Linux; Android 16) ${NATIVE_UA_MARKER}` };
  const cookie = `${AUTH_COOKIE_PREFIX}.session_token=abc.def`;

  it("con sesión va directa a la zona privada; sin ella, o en un navegador, se queda en la portada", () => {
    expect(visit({ ...native, cookie })).toBe("http://localhost:3000/app");
    expect(visit(native)).toBeNull();
    expect(visit({ cookie })).toBeNull();
  });
});
