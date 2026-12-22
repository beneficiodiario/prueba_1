import { execFile } from "node:child_process";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { promisify } from "node:util";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ApiError } from "@/server/api";
import { kv, setupTestDb } from "@/test/db";
import { CLICKS_KEY } from "./clicks";

// La sesión real necesita el contexto de petición de Next: aquí se sustituye por un usuario fijo.
const current: { id: string | null } = { id: null };
vi.mock("@/server/session", () => ({
  requireApiUser: async () => {
    if (!current.id) throw new ApiError(401, "Inicia sesión para continuar.");
    return { id: current.id };
  },
}));

const { POST } = await import("@/app/api/links/click/route");

const click = async (userId: string | null, body: unknown, headers: Record<string, string> = {}) => {
  current.id = userId;
  const request = new Request("http://localhost:3000/api/links/click", { method: "POST", body: JSON.stringify(body), headers });
  return (await POST(request, undefined)).status;
};

beforeEach(async () => {
  await setupTestDb();
  // 23:30 del 22 de diciembre en Madrid.
  vi.useFakeTimers({ toFake: ["Date"], now: Date.UTC(2026, 11, 22, 22, 30) });
});
afterEach(() => vi.useRealTimers());

it("suma por enlace y día (hora de Madrid), sin rastro de quién pulsa", async () => {
  expect(await click("ana", "wise")).toBe(200);
  expect(await click("bea", "wise")).toBe(200);
  expect(await click("ana", "ledger")).toBe(200);
  vi.setSystemTime(Date.UTC(2026, 11, 22, 23, 30));
  expect(await click("ana", "wise")).toBe(200);

  expect(await kv.hgetall(CLICKS_KEY)).toEqual({ "2026-12-22:wise": 2, "2026-12-22:ledger": 1, "2026-12-23:wise": 1 });
  // Ni contadores por persona ni nada más: solo esa tabla.
  expect(await kv.keys("*")).toEqual([CLICKS_KEY]);
});

it("no cuenta sin sesión, desde otra web, con enlaces inventados ni a quien pulsa sin parar", async () => {
  expect(await click(null, "wise")).toBe(401);
  expect(await click("eva", "wise", { Origin: "https://otra-web.example" })).toBe(403);
  expect(await click("eva", "no-existe")).toBe(404);
  expect(await click("eva", { slug: "wise" })).toBe(404);
  expect(await kv.exists(CLICKS_KEY)).toBe(false);

  const statuses: number[] = [];
  for (let i = 0; i < 30; i++) statuses.push(await click("leo", "wise"));
  expect(statuses).toContain(429);
  expect(await kv.hget(CLICKS_KEY, "2026-12-22:wise")).toBe(statuses.filter((s) => s === 200).length);
});

it("contar-usuarios.mjs lee esa misma tabla y solo con órdenes de lectura", async () => {
  vi.useRealTimers();
  const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toLocaleDateString("sv-SE", { timeZone: "Europe/Madrid" });
  await kv.hset(CLICKS_KEY, { [`${daysAgo(0)}:wise`]: 3, [`${daysAgo(10)}:wise`]: 4, [`${daysAgo(60)}:ledger`]: 5 });

  const commands: string[][] = [];
  const server = createServer(async (request, response) => {
    let body = "";
    for await (const chunk of request) body += chunk;
    const command = JSON.parse(body) as string[];
    commands.push(command);
    const table = command[1] === `test:${CLICKS_KEY}` ? await kv.hgetall(CLICKS_KEY) : {};
    response.setHeader("Content-Type", "application/json").end(JSON.stringify({ result: Object.entries(table).flatMap(([k, v]) => [k, String(v)]) }));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const { stdout } = await promisify(execFile)(process.execPath, ["scripts/contar-usuarios.mjs", "--prefix", "test"], {
      env: {
        ...process.env,
        BD_DB_KV_REST_API_URL: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
        BD_DB_KV_REST_API_TOKEN: "de-prueba",
        BD_DB_KV_REST_API_READ_ONLY_TOKEN: "de-prueba",
      },
    });
    expect(stdout).toMatch(/wise\s+7\s+3\s+7\n/);
    expect(stdout).toMatch(/ledger\s+5\s+0\s+0\n/);
    expect(stdout).toMatch(/total\s+12\s+3\s+7\n/);
    expect(commands.map((c) => c[0])).toEqual(["SMEMBERS", "HGETALL"]);
  } finally {
    server.close();
  }
});
