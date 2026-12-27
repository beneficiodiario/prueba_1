import { beforeEach, describe, expect, it, vi } from "vitest";
import { kv, setupTestDb } from "@/test/db";

const { runConnectionTasks, runDailyNotifications, runPlanTasks, runRecurringTasks, pushEnabled } = vi.hoisted(() => ({
  runConnectionTasks: vi.fn(),
  runDailyNotifications: vi.fn(),
  runPlanTasks: vi.fn(),
  runRecurringTasks: vi.fn(),
  pushEnabled: vi.fn(),
}));
vi.mock("@/features/connections/server/daily", () => ({ runConnectionTasks }));
vi.mock("@/features/notifications/daily", () => ({ runDailyNotifications }));
vi.mock("@/features/investor/daily", () => ({ runPlanTasks }));
vi.mock("@/features/recurring/daily", () => ({ runRecurringTasks }));
vi.mock("@/features/notifications/config", () => ({ pushEnabled }));

import { GET } from "./route";

const SECRET = "secreto-de-prueba-0123456789";
const call = (authorization?: string) => GET(new Request("http://localhost/api/cron/avisos", { headers: authorization ? { authorization } : {} }));

beforeEach(async () => {
  await setupTestDb();
  vi.stubEnv("CRON_SECRET", SECRET);
  vi.spyOn(console, "info").mockImplementation(() => undefined);
  pushEnabled.mockReturnValue(true);
  runConnectionTasks.mockReset().mockResolvedValue(null);
  runPlanTasks.mockReset().mockResolvedValue({ investors: 0, ending: 0, pending: 0 });
  runRecurringTasks.mockReset().mockResolvedValue({ users: 0, posted: 0, pending: 0 });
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

  it("no hace dos a la vez; sin claves apunta los recurrentes y revisa los planes, pero no avisa", async () => {
    await kv.set("lock:push-daily", 1);
    expect(await (await call(`Bearer ${SECRET}`)).json()).toEqual({ skipped: "en curso" });
    expect(runPlanTasks).not.toHaveBeenCalled();
    expect(runRecurringTasks).not.toHaveBeenCalled();
    await kv.del("lock:push-daily");
    pushEnabled.mockReturnValue(false);
    expect(await (await call(`Bearer ${SECRET}`)).json()).toEqual({ skipped: "sin claves", recurring: { users: 0, posted: 0, pending: 0 }, plans: { investors: 0, ending: 0, pending: 0 }, connections: null });
    expect(runDailyNotifications).not.toHaveBeenCalled();
  });

  it("si los planes tardan, los avisos generales acaban antes de que Vercel corte la función", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    runPlanTasks.mockImplementationOnce(async () => void vi.setSystemTime(Date.now() + 100_000));
    await call(`Bearer ${SECRET}`);
    await call(`Bearer ${SECRET}`);
    vi.useRealTimers();
    expect(runDailyNotifications.mock.calls.map(([, budget]) => budget)).toEqual([180_000, 240_000]);
  });

  it("apunta los recurrentes antes de avisar, y si falla los avisos salen igual", async () => {
    const order: string[] = [];
    runRecurringTasks.mockImplementationOnce(async () => void order.push("recurrentes"));
    runDailyNotifications.mockImplementationOnce(async () => void order.push("avisos"));
    await call(`Bearer ${SECRET}`);
    expect(order).toEqual(["recurrentes", "avisos"]);

    vi.spyOn(console, "error").mockImplementation(() => undefined);
    runRecurringTasks.mockRejectedValueOnce(new Error("caído"));
    expect(await (await call(`Bearer ${SECRET}`)).json()).toMatchObject({ sent: 1, recurring: null });
  });

  it("si fallan los planes, los demás reciben sus avisos", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    runPlanTasks.mockRejectedValueOnce(new Error("caído"));
    expect(await (await call(`Bearer ${SECRET}`)).json()).toMatchObject({ sent: 1, plans: null });
  });

  it("si fallan las conexiones con brókers, también", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    runConnectionTasks.mockRejectedValueOnce(new Error("caído"));
    expect(await (await call(`Bearer ${SECRET}`)).json()).toMatchObject({ sent: 1, connections: null });
  });
});
