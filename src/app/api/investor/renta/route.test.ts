import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/server/api";
import { getPlanAccessById, writePlanRecord } from "@/features/plans/access";
import { createTestUser, setupTestDb } from "@/test/db";

const EMAIL = "renta@example.test";
let userId: string | null = null;
vi.mock("@/server/session", () => ({
  requireApiUser: async () => {
    if (!userId) throw new ApiError(401, "Inicia sesión para continuar.");
    return { id: userId, name: "Ana", email: EMAIL, image: null, emailVerified: true };
  },
}));
const { GET } = await import("./route");
const call = (year: string) => GET(new Request(`http://localhost:3000/api/investor/renta?ejercicio=${year}`), undefined);
const payment = { id: "c1", paymentIntent: "pi_1", amountCents: 499, paidAt: Date.now() };

beforeAll(async () => {
  await setupTestDb();
});
afterEach(() => vi.unstubAllEnvs());

describe("GET /api/investor/renta", () => {
  it("pide sesión y haber comprado ese ejercicio", async () => {
    expect((await call("2026")).status).toBe(401);
    userId = await createTestUser({ email: EMAIL });
    expect((await call("2026")).status).toBe(403);
    await writePlanRecord(userId, { payments: [payment], taxReports: [{ ...payment, id: "c2", year: 2025 }] });
    expect((await call("2026")).status).toBe(403);
    expect((await call("1999")).status).toBe(400);

    const response = await call("2025");
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store, private");
    expect(response.headers.get("Content-Disposition")).toMatch(/filename="velora-renta-2025-\d{4}-\d{2}-\d{2}\.csv"/);
  });

  it("lo comprado se sigue pudiendo descargar cuando acaba el plan", async () => {
    userId = await createTestUser({ email: "acabado@example.test" });
    const old = { ...payment, paidAt: Date.UTC(2024, 0, 1) };
    await writePlanRecord(userId, { payments: [old], taxReports: [{ ...old, id: "c2", year: 2023 }] });
    expect((await getPlanAccessById(userId)).plan).toBe("free");
    expect((await call("2023")).status).toBe(200);
    expect((await call("2024")).status).toBe(403);
  });
});
