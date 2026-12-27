import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const visitor = vi.hoisted(() => ({ ip: "203.0.113.1" }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-forwarded-for": visitor.ip }), cookies: async () => new Map() }));
const notify = vi.hoisted(() => vi.fn());
vi.mock("@/features/notifications/splits", () => ({ notifySplitClaim: notify }));

import { createTestUser, setupTestDb } from "@/test/db";
import { claimPaidAction } from "./public-actions";
import { saveSplit } from "./service";
import { createSplitLink } from "./share";

const UNKNOWN = "B".repeat(32);

beforeAll(async () => {
  await setupTestDb();
  // El límite va por ventanas fijas: con el reloj parado, ninguna prueba cae entre dos.
  vi.useFakeTimers({ now: Date.now(), toFake: ["Date"] });
  return () => vi.useRealTimers();
});
beforeEach(() => notify.mockClear());

async function shared() {
  const userId = await createTestUser();
  const split = await saveSplit(userId, null, { title: "Cena", totalCents: 30_00, date: "2026-12-10", mode: "equal", people: [{ name: "Ana" }, { name: "Luis" }] });
  const { token } = await createSplitLink(userId, { splitId: split.id });
  const [ana, luis] = ["Ana", "Luis"].map((name) => split.participants.find((p) => p.name === name)!.id);
  return { userId, split, token, ana, luis };
}

describe("«ya he pagado», sin sesión", () => {
  it("avisa a quien creó el reparto, una sola vez y sin importes", async () => {
    visitor.ip = "203.0.113.10";
    const { userId, split, token, ana } = await shared();
    expect(await claimPaidAction(token, ana)).toEqual({ ok: true, data: undefined });
    expect(await claimPaidAction(token, ana)).toEqual({ ok: true, data: undefined });
    expect(notify.mock.calls).toEqual([[{ ownerId: userId, splitId: split.id, title: "Cena", person: { id: ana, name: "Ana" } }]]);
  });

  it("el límite por IP salta igual con un enlace bueno que con uno inventado", async () => {
    const { token, ana } = await shared();
    const until429 = async (ip: string, code: string) => {
      visitor.ip = ip;
      const errors: string[] = [];
      for (let i = 0; i < 41; i++) {
        const result = await claimPaidAction(code, "nadie");
        errors.push(result.ok ? "ok" : result.error);
      }
      return errors;
    };
    const good = await until429("203.0.113.20", token);
    expect(good).toEqual(await until429("203.0.113.21", UNKNOWN));
    expect(good[39]).toContain("ya no vale");
    expect(good[40]).not.toBe(good[39]);
    // Quien lo ha agotado no deja sin avisar a las demás personas del reparto.
    visitor.ip = "203.0.113.22";
    expect(await claimPaidAction(token, ana)).toMatchObject({ ok: true });
  });

  it("también hay límite por enlace, venga de donde venga, y no afecta a otros", async () => {
    const [one, two] = [await shared(), await shared()];
    for (let i = 0; i < 300; i++) {
      visitor.ip = `198.51.100.${i % 250}`;
      await claimPaidAction(one.token, "nadie");
    }
    visitor.ip = "192.0.2.1";
    expect(await claimPaidAction(one.token, one.ana)).toMatchObject({ ok: false });
    expect(await claimPaidAction(two.token, two.luis)).toMatchObject({ ok: true });
  });
});
