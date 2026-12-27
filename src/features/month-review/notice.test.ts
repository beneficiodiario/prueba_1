import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { RECURRING_STATE_KEY, userKey } from "@/lib/db";
import type { Transaction } from "@/lib/db/schema";
import { createTestUser, kv, setupTestDb } from "@/test/db";
import { monthReviewMessage, monthReviewNotice } from "./notice";

const november = [{ date: "2026-11-10" }] as Transaction[];
let ana: string;

/** La tarea diaria corre a las 8:00 UTC. */
const cronOn = (day: string) => vi.setSystemTime(new Date(`${day}T08:00:00Z`));

beforeEach(async () => {
  await setupTestDb();
  vi.useFakeTimers({ toFake: ["Date"] });
  ana = await createTestUser();
});
afterEach(() => void vi.useRealTimers());

describe("aviso del cierre", () => {
  it("dice el mes y abre su cierre, sin ninguna cifra", () => {
    expect(monthReviewMessage("2026-11", "es")).toEqual({ title: "Ya puedes repasar noviembre", body: "Mira qué ha cambiado y qué ha quedado por revisar.", url: "/app/cierre?mes=2026-11", tag: "summary" });
    expect(monthReviewMessage("2026-11", "en").title).toBe("November is ready to review");
    for (const lang of ["es", "en"] as const) {
      const { title, body } = monthReviewMessage("2026-11", lang);
      expect(`${title} ${body}`).not.toMatch(/\d|€|\$/);
    }
  });

  it("los tres primeros días, una vez por mes y solo si hubo movimientos", async () => {
    for (const day of ["2026-12-01", "2026-12-03"]) {
      cronOn(day);
      expect(await monthReviewNotice(ana, day, undefined, november)).toMatchObject({ month: "2026-11", message: expect.any(Function) });
      expect(await monthReviewNotice(ana, day, "2026-11", november)).toBeNull();
      expect(await monthReviewNotice(ana, day, "2026-10", [])).toEqual({ month: "2026-11", message: null });
    }
    cronOn("2026-12-04");
    expect(await monthReviewNotice(ana, "2026-12-04", undefined, november)).toBeNull();
  });

  it("espera a que el mes haya terminado también donde vive la persona", async () => {
    await kv.set(userKey(ana, RECURRING_STATE_KEY), { timeZone: "Pacific/Honolulu" });
    cronOn("2026-12-01");
    expect(await monthReviewNotice(ana, "2026-12-01", "2026-10", november)).toBeNull();
    cronOn("2026-12-02");
    expect(await monthReviewNotice(ana, "2026-12-02", "2026-10", november)).toMatchObject({ month: "2026-11", message: expect.any(Function) });
    await kv.set(userKey(ana, RECURRING_STATE_KEY), { timeZone: "Pacific/Auckland" });
    cronOn("2026-12-01");
    expect(await monthReviewNotice(ana, "2026-12-01", "2026-10", november)).not.toBeNull();
  });
});
