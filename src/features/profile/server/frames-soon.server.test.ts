import { beforeAll, describe, expect, it } from "vitest";
import { ApiError } from "@/server/api";
import { createTransaction } from "@/server/transactions";
import { createTestUser, kv, setupTestDb } from "@/test/db";
import { FRAMES, FRAME_UNLOCKS_OPEN, frameState, shownFrame } from "../catalog";
import { profileKey } from "./keys";
import { findReferrer } from "./referrals";
import { claimFrame, getHeaderProfile, getProfileOverview, getPublicProfile, updateProfile } from "./service";

const account = { name: "Ana Pérez", email: "ana@example.test" };

beforeAll(async () => {
  await setupTestDb();
});

async function statusOf(promise: Promise<unknown>): Promise<number | null> {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  return error instanceof ApiError ? error.status : null;
}

describe("marcos sin lanzar: todo lo que no es gratis sale como «Próximamente»", () => {
  it("el interruptor está apagado", () => {
    expect(FRAME_UNLOCKS_OPEN).toBe(false);
  });

  it("ningún marco que no sea gratis está disponible, ni aunque ya se tenga o su evento esté abierto", () => {
    const everything = new Set<string>(FRAMES.map((f) => f.id));
    for (const frame of FRAMES) {
      const expected = frame.unlock.type === "free" ? "disponible" : "proximamente";
      expect(frameState(frame, everything, "2026-12-18", false)).toBe(expected);
      expect(frameState(frame, new Set(), "2026-12-18", false)).toBe(expected);
    }
    expect(shownFrame("navidad", false)).toBe("cian");
    expect(shownFrame("oceano", false)).toBe("oceano");
    expect(shownFrame("ninguno", false)).toBe("ninguno");
    expect(shownFrame("navidad", true)).toBe("navidad");
  });

  it("no se puede reclamar ni poner, y un hito conseguido no se celebra pero se guarda", async () => {
    const userId = await createTestUser();
    await createTransaction(userId, { kind: "expense", amountCents: 1250, date: "2026-11-02", categoryId: "ocio" });

    const overview = await getProfileOverview(userId, account);
    expect(overview.newlyUnlocked).toEqual([]);
    expect(overview.milestones.find((m) => m.id === "primer-movimiento")?.done).toBe(true);
    for (const f of overview.frames) {
      const free = FRAMES.find((c) => c.id === f.id)?.unlock.type === "free";
      expect(f.state).toBe(free ? "disponible" : "proximamente");
    }
    const stored = await kv.get<{ unlocked: string[] }>(profileKey(userId));
    expect(stored?.unlocked).toContain("primer-paso");

    expect(await statusOf(claimFrame(userId, "navidad"))).toBe(409);
    expect(await statusOf(updateProfile(userId, account, { frameId: "primer-paso" }))).toBe(400);
    expect((await updateProfile(userId, account, { frameId: "oceano" })).frameId).toBe("oceano");
  });

  it("quien ya llevaba puesto un marco conseguido ve el de por defecto, sin perder el suyo", async () => {
    const userId = await createTestUser();
    await getProfileOverview(userId, account);
    await updateProfile(userId, account, { handle: "con-navidad", isPublic: true });
    const key = profileKey(userId);
    const before = await kv.get<Record<string, unknown>>(key);
    await kv.set(key, { ...before, frameId: "navidad", unlocked: ["navidad"] });

    expect((await getHeaderProfile(userId)).frameId).toBe("cian");
    expect((await getProfileOverview(userId, account)).profile.frameId).toBe("cian");
    expect((await getPublicProfile("con-navidad"))?.frameId).toBe("cian");
    expect((await findReferrer("con-navidad"))?.profile?.frameId).toBe("cian");
    expect((await kv.get<{ frameId: string }>(key))?.frameId).toBe("navidad");
  });
});
