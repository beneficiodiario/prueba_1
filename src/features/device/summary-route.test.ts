import { beforeAll, describe, expect, it, vi } from "vitest";
import { createTestUser, setupTestDb } from "@/test/db";
import { todayISO, addMonths, startOfMonth } from "@/lib/dates";
import { saveAccount } from "@/features/accounts/service";
import { saveProperty } from "@/features/property/service";
import { CHART_COLORS } from "@/components/charts/palette";
import { ApiError } from "@/server/api";
import { createTransaction } from "@/server/transactions";
import type { DeviceSummary } from "./types";

// La sesión real necesita el contexto de petición de Next: aquí se sustituye por un usuario fijo.
const current: { id: string | null } = { id: null };
vi.mock("@/server/session", () => ({
  requireApiUser: async () => {
    if (!current.id) throw new ApiError(401, "Inicia sesión para continuar.");
    return { id: current.id, name: "Ana", email: "ana@example.test", image: null, emailVerified: true };
  },
}));

vi.mock("@/features/property/house-price-index", () => ({ getHousePriceIndexes: vi.fn(async () => new Map()) }));

const ACCOUNT = { name: "Banco", kind: "bank", currency: "EUR", balanceCents: 100_000, color: CHART_COLORS[0] };
const PROPERTY = { name: "Mi casa", kind: "home", region: "MD", currency: "EUR", purchaseCents: 20_000_000, purchaseCostsCents: 0, purchaseDate: "2020-02-10", ownershipPercent: 100 };

const { GET } = await import("@/app/api/device/summary/route");
const call = () => GET(new Request("http://localhost:3000/api/device/summary"), undefined);
const read = async () => (await (await call()).json()) as DeviceSummary;

beforeAll(async () => {
  await setupTestDb();
});

describe("GET /api/device/summary", () => {
  it("exige sesión y no se guarda en ninguna caché", async () => {
    current.id = null;
    expect((await call()).status).toBe(401);
    current.id = await createTestUser();
    const response = await call();
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toContain("no-store");
  });

  it("solo cuenta lo de quien pregunta y lo de este mes", async () => {
    const today = todayISO();
    const ana = await createTestUser();
    const berta = await createTestUser();
    await createTransaction(ana, { kind: "expense", amountCents: 1999, date: today, categoryId: "ocio" });
    await createTransaction(ana, { kind: "income", amountCents: 5000, date: today, categoryId: "nomina" });
    await createTransaction(ana, { kind: "expense", amountCents: 7777, date: addMonths(startOfMonth(today), -1), categoryId: "ocio" });
    await createTransaction(berta, { kind: "expense", amountCents: 300, date: today, categoryId: "ocio" });

    current.id = ana;
    expect(await read()).toMatchObject({
      currency: "EUR",
      month: startOfMonth(today),
      spentCents: 1999,
      balance: { kind: "month", cents: 3001, approximate: false },
    });
    current.id = berta;
    expect(await read()).toMatchObject({ spentCents: 300, balance: { kind: "month", cents: -300 } });
  });

  it("la segunda cifra es la que encabeza el inicio", async () => {
    current.id = await createTestUser();
    await saveAccount(current.id, null, ACCOUNT);
    expect((await read()).balance).toEqual({ kind: "money", cents: 100_000, approximate: false });
    await saveProperty(current.id, null, PROPERTY);
    expect((await read()).balance).toMatchObject({ kind: "netWorth", cents: 100_000 + 20_000_000 });
  });

  it("limita la frecuencia", async () => {
    current.id = await createTestUser();
    const statuses: number[] = [];
    for (let i = 0; i < 31; i += 1) statuses.push((await call()).status);
    expect(statuses.slice(0, 30).every((status) => status === 200)).toBe(true);
    expect(statuses[30]).toBe(429);
  });
});
