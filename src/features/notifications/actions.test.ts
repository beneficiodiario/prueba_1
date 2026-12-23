import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@/server/session";
import { setupTestDb } from "@/test/db";

const session = vi.hoisted(() => ({ user: null as SessionUser | null }));
vi.mock("@/server/session", () => ({
  requireUser: vi.fn(async () => {
    if (!session.user) throw new Error("sin sesión");
    return session.user;
  }),
}));
const broadcast = vi.hoisted(() => ({ sendNews: vi.fn(async () => ({ sent: 1, failed: 0, pending: 0 })), sendAdminTest: vi.fn(async () => ({ sent: 1, total: 1 })) }));
vi.mock("./broadcast", () => broadcast);

import { sendAdminTestAction, sendNewsAction } from "./actions";

const admin: SessionUser = { id: "jefa", name: "Jefa", email: "jefa@example.test", image: null, emailVerified: true };

beforeEach(async () => {
  await setupTestDb();
  vi.clearAllMocks();
  vi.stubEnv("PUSH_ADMIN_EMAILS", "jefa@example.test");
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("quién puede enviar desde el panel de administrador", () => {
  it.each([
    ["sin sesión", null],
    ["con el correo del administrador sin verificar", { ...admin, id: "impostora", emailVerified: false }],
    ["con otro correo verificado", { ...admin, id: "ana", email: "ana@example.test" }],
    ["con un correo que contiene el del administrador", { ...admin, id: "eva", email: "jefa@example.test.malo.com" }],
  ])("%s, el servidor no envía nada", async (_, user) => {
    session.user = user;
    for (const attempt of [() => sendAdminTestAction({}), () => sendNewsAction({}, "test"), () => sendNewsAction({}, "send")]) {
      expect(await attempt().catch(() => ({ ok: false }))).toMatchObject({ ok: false });
    }
    expect(broadcast.sendAdminTest).not.toHaveBeenCalled();
    expect(broadcast.sendNews).not.toHaveBeenCalled();
  });

  it("con la sesión y el correo verificado del administrador, sí", async () => {
    session.user = admin;
    expect(await sendAdminTestAction({ deviceId: null })).toMatchObject({ ok: true, data: { sent: 1, total: 1 } });
    expect(broadcast.sendAdminTest).toHaveBeenCalledWith("jefa", { deviceId: null });
  });
});
