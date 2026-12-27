import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Connection } from "@/lib/db/schema";
import { createTestUser, kv, setupTestDb, tables } from "@/test/db";

const { readStep } = vi.hoisted(() => ({ readStep: vi.fn() }));
vi.mock("./service", () => ({ readStep }));

import { runConnectionTasks } from "./daily";
import { CONNECTION_USERS_KEY } from "./traces";

const DAY = 24 * 60 * 60_000;
const step = (problem: Connection["problem"] = null) => ({ done: true, waitMs: 0, read: 1, connection: { problem } });

async function user(reviewedAt: number, ...connections: Partial<Connection>[]): Promise<string> {
  const userId = await createTestUser();
  const base = { userId, provider: "bitvavo", secret: "x", lastReadAt: null, lastTryAt: null, problem: null, busyUntil: null, skipped: 0, createdAt: 0, updatedAt: 0 } as const;
  await tables.connections.putMany(userId, connections.map((c, i): Connection => ({ ...base, id: `c${i}`, ...c })));
  await kv.hset(CONNECTION_USERS_KEY, { [userId]: reviewedAt });
  return userId;
}

beforeEach(async () => {
  await setupTestDb();
  vi.stubEnv("CONNECTIONS_KEY", `v1:${Buffer.alloc(32, 7).toString("base64")}`);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  readStep.mockReset().mockResolvedValue(step());
});

describe("lectura diaria", () => {
  it("empieza por quien lleva más sin revisarse y deja apuntado cuándo", async () => {
    const [b, a] = [await user(2, {}), await user(1, {})];
    const before = Date.now();
    expect(await runConnectionTasks()).toEqual({ users: 2, read: 2, failed: 0, pending: 0 });
    expect(readStep.mock.calls.map(([id]) => id)).toEqual([a, b]);
    expect(Number(await kv.hget(CONNECTION_USERS_KEY, a))).toBeGreaterThanOrEqual(before);
  });

  it("se salta lo leído hoy y lo que solo arregla la persona, y olvida a quien ya no tiene conexiones", async () => {
    await user(1, { lastReadAt: Date.now() }, { problem: "auth" }, { problem: "expired" }, { problem: "down", lastReadAt: Date.now() - DAY });
    const gone = await user(1);
    expect(await runConnectionTasks()).toMatchObject({ read: 1 });
    expect(readStep.mock.calls.map(([, id]) => id)).toEqual(["c3"]);
    expect(await kv.hget(CONNECTION_USERS_KEY, gone)).toBeNull();
  });

  it("un proveedor caído no impide leer los demás, y deja de intentarse", async () => {
    for (let i = 0; i < 12; i++) await user(i, { provider: "bitvavo" }, { provider: "indexa" });
    readStep.mockImplementation(async (_: string, id: string) => step(id === "c0" ? "down" : null));
    const report = await runConnectionTasks();
    expect(report).toMatchObject({ read: 12, pending: 0 });
    // Con cinco cuentas a la vez, alguna más de tres puede haber empezado ya.
    expect(report!.failed).toBeLessThanOrEqual(8);
  });

  it("si una falla sin explicación, sigue con la otra de la misma persona", async () => {
    await user(1, { provider: "bitvavo" }, { provider: "indexa" });
    readStep.mockRejectedValueOnce(new Error("roto"));
    expect(await runConnectionTasks()).toEqual({ users: 1, read: 1, failed: 1, pending: 0 });
  });

  it("no espera de más ni pasa del tope de cuentas; sin la clave maestra no hace nada", async () => {
    await user(1, {});
    readStep.mockResolvedValue({ ...step(), done: false, waitMs: 60_000 });
    expect(await runConnectionTasks()).toEqual({ users: 1, read: 0, failed: 0, pending: 0 });
    for (let i = 0; i < 44; i++) await user(i + 2);
    expect(await runConnectionTasks()).toMatchObject({ users: 40, pending: 5 });
    vi.stubEnv("CONNECTIONS_KEY", "");
    readStep.mockClear();
    expect(await runConnectionTasks()).toBeNull();
    expect(readStep).not.toHaveBeenCalled();
  });
});
