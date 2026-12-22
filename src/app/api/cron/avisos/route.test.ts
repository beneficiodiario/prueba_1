import { beforeEach, describe, expect, it, vi } from "vitest";
import { kv, setupTestDb } from "@/test/db";

const { runDailyNotifications, pushEnabled } = vi.hoisted(() => ({ runDailyNotifications: vi.fn(), pushEnabled: vi.fn() }));
vi.mock("@/features/notifications/daily", () => ({ runDailyNotifications }));
vi.mock("@/features/notifications/config", () => ({ pushEnabled }));

import { GET } from "./route";

const SECRET = "secreto-de-prueba-0123456789";
const call = (authorization?: string) => GET(new Request("http://localhost/api/cron/avisos", { headers: authorization ? { authorization } : {} }));

beforeEach(async () => {
  await setupTestDb();
  vi.stubEnv("CRON_SECRET", SECRET);
  vi.spyOn(console, "info").mockImplementation(() => undefined);
  pushEnabled.mockReturnValue(true);
  runDailyNotifications.mockReset().mockResolvedValue({ users: 1, sent: 1, failed: 0, pending: 0 });
});

describe("GET /api/cron/avisos", () => {
  it("solo entra Vercel con el secreto; sin secreto configurado no entra nadie", async () => {
    for (const bad of [undefined, "Bearer ", "Bearer otra-cosa", SECRET]) expect((await call(bad)).status).toBe(401);
    vi.stubEnv("CRON_SECRET", "");
    expect((await call("Bearer ")).status).toBe(401);
    expect(runDailyNotifications).not.toHaveBeenCalled();
  });

  it("hace la revisión y suelta el cerrojo, también si falla", async () => {
    expect(await (await call(`Bearer ${SECRET}`)).json()).toMatchObject({ sent: 1 });
    runDailyNotifications.mockRejectedValueOnce(new Error("caído"));
    await expect(call(`Bearer ${SECRET}`)).rejects.toThrow("caído");
    expect(await kv.get("lock:push-daily")).toBeNull();
  });

  it("no hace dos a la vez ni trabaja sin claves", async () => {
    await kv.set("lock:push-daily", 1);
    expect(await (await call(`Bearer ${SECRET}`)).json()).toEqual({ skipped: "en curso" });
    pushEnabled.mockReturnValue(false);
    expect(await (await call(`Bearer ${SECRET}`)).json()).toEqual({ skipped: "sin claves" });
    expect(runDailyNotifications).not.toHaveBeenCalled();
  });
});
