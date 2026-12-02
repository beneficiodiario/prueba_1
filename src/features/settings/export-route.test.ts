import { beforeAll, describe, expect, it, vi } from "vitest";
import { createTestUser, setupTestDb } from "@/test/db";
import { createTransaction } from "@/server/transactions";
import { ApiError } from "@/server/api";

// La sesión real necesita el contexto de petición de Next: aquí se sustituye por un usuario fijo.
const current: { id: string | null } = { id: null };
vi.mock("@/server/session", () => ({
  requireApiUser: async () => {
    if (!current.id) throw new ApiError(401, "Inicia sesión para continuar.");
    return { id: current.id, name: "Ana", email: "ana@example.test", image: null, emailVerified: true };
  },
}));

const { GET } = await import("@/app/api/export/route");

beforeAll(async () => {
  await setupTestDb();
});

const call = (format?: string) =>
  GET(new Request(`http://localhost:3000/api/export${format ? `?format=${format}` : ""}`), undefined);

describe("GET /api/export", () => {
  it("exige sesión", async () => {
    current.id = null;
    const res = await call("json");
    expect(res.status).toBe(401);
  });

  it("descarga JSON y CSV con las cabeceras correctas", async () => {
    current.id = await createTestUser();
    await createTransaction(current.id, { kind: "expense", amountCents: 1999, date: "2026-11-30", categoryId: "ocio", merchant: "=Cine" });

    const json = await call("json");
    expect(json.status).toBe(200);
    expect(json.headers.get("Cache-Control")).toContain("no-store");
    expect(json.headers.get("Content-Type")).toBe("application/json; charset=utf-8");
    expect(json.headers.get("Content-Disposition")).toMatch(/^attachment; filename="controldiario-datos-\d{4}-\d{2}-\d{2}\.json"$/);
    const body = (await json.json()) as { account: { id: string }; transactions: unknown[] };
    expect(body.account.id).toBe(current.id);
    expect(body.transactions).toHaveLength(1);

    const csv = await call("csv");
    expect(csv.status).toBe(200);
    expect(csv.headers.get("Content-Type")).toBe("text/csv; charset=utf-8");
    expect(csv.headers.get("Content-Disposition")).toMatch(/filename="controldiario-movimientos-\d{4}-\d{2}-\d{2}\.csv"/);
    const bytes = new Uint8Array(await csv.arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]); // BOM UTF-8
    const text = new TextDecoder().decode(bytes);
    expect(text).toContain("19,99");
    expect(text).toContain("'=Cine");
  });

  it("rechaza formatos desconocidos y limita la frecuencia", async () => {
    current.id = await createTestUser();
    expect((await call("xml")).status).toBe(400);
    const statuses: number[] = [];
    for (let i = 0; i < 11; i += 1) statuses.push((await call("csv")).status);
    expect(statuses.slice(0, 10).every((s) => s === 200)).toBe(true);
    expect(statuses[10]).toBe(429);
  });
});
