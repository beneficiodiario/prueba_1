import { randomUUID } from "node:crypto";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { AssetSearchResult, MarketData, MarketDataRequest, PricePoint, SplitEvent } from "@/server/market";
import { createTestUser, kv, setupTestDb, tables } from "@/test/db";

/** Proveedores y mercado simulados. Todo es inventado: ninguna clave, valor ni importe es de verdad. */

const market = vi.hoisted(() => ({
  prices: new Map<string, { price: number; currency: string }>(),
  fx: new Map<string, number>(),
  splits: new Map<string, SplitEvent[]>(),
  search: new Map<string, AssetSearchResult[]>(),
  down: false,
}));

vi.mock("@/server/market", async () => {
  const types = await import("@/server/market/types");
  const rate = (from: string, to: string) => (from === to ? 1 : (market.fx.get(`${from}${to}`) ?? (market.fx.has(`${to}${from}`) ? 1 / market.fx.get(`${to}${from}`)! : null)));
  const points = (price: number): PricePoint[] => [{ t: Date.parse("2020-01-01"), date: "2020-01-01", price }] as unknown as PricePoint[];
  return {
    ...types,
    getQuotes: async () => ({}),
    getHistoricalPrice: async () => null,
    getFxRate: async (from: string, to: string) => rate(from, to),
    getSplits: async () => [],
    rememberAssetSymbol: async () => undefined,
    getMarketData: async (req: MarketDataRequest): Promise<MarketData> => ({
      quotes: Object.fromEntries((req.quotes ?? []).map((r) => [types.refKey(r), market.down || !market.prices.has(r.providerId) ? null : { ...market.prices.get(r.providerId)!, change24hPct: null, asOf: 0 }])),
      fx: Object.fromEntries((req.fx ?? []).map((f) => [types.fxKey(f.from, f.to, f.date), market.down ? null : rate(f.from, f.to)])),
      splits: Object.fromEntries((req.splits ?? []).map((r) => [types.refKey(r), market.splits.get(r.providerId) ?? []])),
      series: Object.fromEntries(
        (req.series ?? []).flatMap(({ ref, range }) => {
          const found = market.prices.get(ref.providerId);
          return found && !market.down ? [[types.seriesKey(ref, range), { currency: found.currency, points: points(found.price) }]] : [];
        }),
      ),
    }) as MarketData,
  };
});
vi.mock("@/server/market/yahoo", async (original) => ({
  ...(await original<typeof import("@/server/market/yahoo")>()),
  yahooSearch: async (query: string) => {
    if (market.down) throw new Error("sin mercado");
    return market.search.get(query) ?? [];
  },
}));

const { changeKey, connect, decide, disconnect, listConnections, readStep } = await import("./service");
const { addOperation, deleteOperation, getAssetDetail } = await import("@/features/investments/service");
const { addPayment } = await import("@/features/investments/dividends/service");
const { CONNECTION_USERS_KEY } = await import("./traces");

type Reply = { status?: number; body: unknown; headers?: Record<string, string> };
let routes: Record<string, Reply | ((url: URL) => Reply | Promise<Reply>)> = {};
let asked: string[] = [];

const KEYS = { key: "clave-inventada", secret: "secreto-inventado" };
const BASE = "/api/v0/equity";
const acme = { ticker: "ACME_US_EQ", name: "Acme Inc", isin: "US0000000019", currency: "USD" };
const fill = (id: number, quantity: number, price: number, date: string, instrument: object = acme) => ({
  order: { id, side: quantity < 0 ? "SELL" : "BUY", ticker: (instrument as typeof acme).ticker, instrument, currency: "EUR" },
  // 0,8 euros por dólar.
  fill: { id, type: "TRADE", quantity, price, filledAt: `${date}T15:00:00Z`, walletImpact: { currency: "EUR", netValue: Math.abs(quantity * price * 0.8), fxRate: 0.8, taxes: [] } },
});
const page = (items: unknown[], nextPagePath: string | null = null): Reply => ({ body: { items, nextPagePath } });
const dividend = { reference: "d1", ticker: "ACME_US_EQ", instrument: acme, quantity: 10, amount: 4, currency: "EUR", grossAmountPerShare: 0.6, paidOn: "2026-06-01T08:00:00Z", type: "ORDINARY" };

/** Una cuenta de Trading 212 con dos compras, una venta y un dividendo: quedan 12 acciones. */
function account(patch: typeof routes = {}) {
  routes = {
    [`${BASE}/account/summary`]: { body: { id: 1 } },
    [`${BASE}/positions`]: { body: [{ instrument: acme, quantity: 12, averagePricePaid: 100, currentPrice: 125 }] },
    [`${BASE}/history/orders`]: page([fill(3, -3, 120, "2026-05-04"), fill(2, 5, 110, "2026-04-02"), fill(1, 10, 100, "2026-03-02")]),
    [`${BASE}/history/dividends`]: page([dividend]),
    [`${BASE}/history/transactions`]: page([]),
    ...patch,
  };
}

/** Lee hasta el final, como hace la pantalla. */
async function readAll(userId: string, id: string) {
  for (let i = 0; i < 10; i++) {
    const step = await readStep(userId, id);
    if (step.done) return step.connection;
    vi.advanceTimersByTime(step.waitMs + 1);
  }
  throw new Error("La lectura no termina");
}

let ana: string;
beforeAll(() => setupTestDb());
beforeEach(async () => {
  vi.useFakeTimers({ now: new Date("2026-12-20T10:00:00Z"), toFake: ["Date"] });
  vi.stubEnv("CONNECTIONS_KEY", `v1:${Buffer.alloc(32, 7).toString("base64")}`);
  asked = [];
  vi.stubGlobal("fetch", async (input: URL | string) => {
    const url = new URL(input);
    asked.push(url.href);
    const route = routes[url.pathname];
    if (!route) throw new Error(`Sin respuesta preparada para ${url.pathname}`);
    const { status = 200, body, headers } = typeof route === "function" ? await route(url) : route;
    return new Response(typeof body === "string" ? body : JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
  });
  market.down = false;
  market.prices = new Map([["ACME", { price: 125, currency: "USD" }], ["USDEUR=X", { price: 0.8, currency: "EUR" }]]);
  market.fx = new Map([["USDEUR", 0.8]]);
  market.splits = new Map();
  market.search = new Map([["US0000000019", [{ provider: "yahoo", providerId: "ACME", kind: "stock", symbol: "ACME", name: "Acme", exchange: "NYSE" } as unknown as AssetSearchResult]]]);
  account();
  ana = await createTestUser();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

const ops = async (userId = ana) => (await tables.investmentOps.all(userId)).sort((a, b) => (a.date < b.date ? -1 : 1));
const connected = async () => (await connect(ana, "trading212", KEYS)).id;
const byHand = (patch: object = {}) =>
  addOperation(ana, { asset: { provider: "yahoo", providerId: "ACME", kind: "stock", symbol: "ACME", name: "Acme" }, side: "buy", date: "2026-03-03", currency: "EUR", units: 10, unitPrice: 100, ...patch });

describe("conectar", () => {
  it("comprueba la clave, la guarda cifrada y no la enseña", async () => {
    const view = await connect(ana, "trading212", KEYS);
    const [stored] = await tables.connections.all(ana);
    expect(JSON.stringify(stored)).not.toContain("inventad");
    expect(JSON.stringify([view, await listConnections(ana)])).not.toMatch(/inventad|secret/);
    expect(await kv.hget(CONNECTION_USERS_KEY, ana)).not.toBeNull();
    await expect(connect(ana, "trading212", KEYS)).rejects.toMatchObject({ status: 409 });
  });

  it("si la clave no vale, no guarda nada y dice por qué", async () => {
    account({ [`${BASE}/account/summary`]: { status: 401, body: "" } });
    await expect(connect(ana, "trading212", KEYS)).rejects.toMatchObject({ status: 400, message: expect.stringContaining("no reconoce la clave") });
    await expect(connect(ana, "trading212", { key: "clave inventada", secret: "" })).rejects.toMatchObject({ fieldErrors: { key: expect.any(String), secret: expect.any(String) } });
    await expect(connect(ana, "otro", KEYS)).rejects.toMatchObject({ status: 400 });
    expect(await tables.connections.count(ana)).toBe(0);
  });

  it("sin la clave maestra no existe", async () => {
    vi.stubEnv("CONNECTIONS_KEY", "");
    await expect(connect(ana, "trading212", KEYS)).rejects.toMatchObject({ status: 404 });
    expect(await listConnections(ana)).toEqual([]);
  });
});

describe("leer", () => {
  it("apunta operaciones y dividendos, y cuadra con lo que dice el bróker", async () => {
    const view = await readAll(ana, await connected());
    expect(view).toMatchObject({ problem: null, reading: false, operations: 3, payments: 1, reviews: [], lastReadAt: Date.now() });
    expect((await ops()).map((o) => [o.side, o.date, o.units, o.amountCents, o.currency, o.baseAmountCents])).toEqual([
      ["buy", "2026-03-02", 10, 800_00, "EUR", 800_00],
      ["buy", "2026-04-02", 5, 440_00, "EUR", 440_00],
      ["sell", "2026-05-04", 3, 288_00, "EUR", 288_00],
    ]);
    const [asset] = await tables.assets.all(ana);
    expect(asset).toMatchObject({ provider: "yahoo", providerId: "ACME", kind: "stock", quoteCurrency: "USD" });
    expect((await getAssetDetail(ana, asset.id, "EUR"))!.position.units).toBe(12);
    expect(await tables.dividends.all(ana)).toEqual([expect.objectContaining({ assetId: asset.id, grossCents: 4_00, currency: "EUR", date: "2026-06-01" })]);
  });

  it("repetirla no duplica nada, ni devuelve lo que la persona borró", async () => {
    const id = await connected();
    await readAll(ana, id);
    await readAll(ana, id);
    expect(await tables.investmentOps.count(ana)).toBe(3);
    const sale = (await ops()).at(-1)!;
    await deleteOperation(ana, sale.id);
    const view = await readAll(ana, id);
    expect(await tables.investmentOps.count(ana)).toBe(2);
    // Eso sí, avisa de que ya no cuadra.
    expect(view.reviews).toMatchObject([{ type: "surplus", units: 3 }]);
  });

  it("sigue por donde iba si el proveedor hace esperar", async () => {
    let busy = false;
    account({
      [`${BASE}/history/dividends`]: () => {
        if (!busy) return page([dividend]);
        busy = false;
        return { status: 429, body: "", headers: { "x-ratelimit-reset": String(Date.now() / 1000 + 60) } };
      },
    });
    const id = await connected();
    busy = true;
    const step = await readStep(ana, id);
    expect(step).toMatchObject({ done: false, waitMs: 60_000, read: 3, connection: { reading: true, operations: 0 } });
    asked = [];
    expect((await readStep(ana, id)).connection).toMatchObject({ operations: 3, payments: 1, reading: false });
    expect(asked.some((url) => url.includes("/positions") || url.includes("/orders"))).toBe(false);
  });

  it("si fallan nuestras fuentes de precios no apunta nada a medias, y no vuelve a leer el bróker", async () => {
    const id = await connected();
    market.down = true;
    expect(await readAll(ana, id)).toMatchObject({ problem: "market", operations: 0, reading: true });
    expect(await tables.assets.count(ana)).toBe(0);
    market.down = false;
    asked = [];
    expect(await readAll(ana, id)).toMatchObject({ problem: null, operations: 3 });
    expect(asked.filter((url) => url.includes("trading212"))).toEqual([]);
  });

  it("guarda el motivo cuando la clave deja de valer, y cambiarla lo arregla", async () => {
    const id = await connected();
    account({ [`${BASE}/positions`]: { status: 401, body: "" } });
    expect(await readAll(ana, id)).toMatchObject({ problem: "auth", reading: false });
    await expect(changeKey(ana, id, KEYS)).rejects.toMatchObject({ status: 400 });
    account();
    expect(await changeKey(ana, id, { ...KEYS, key: "otra-clave" })).toMatchObject({ problem: null });
    expect(await readAll(ana, id)).toMatchObject({ problem: null, operations: 3 });
  });

  it("con otra clave maestra pide volver a ponerla; con la nueva delante, la vuelve a cifrar", async () => {
    const id = await connected();
    const old = `v1:${Buffer.alloc(32, 7).toString("base64")}`;
    const next = `v2:${Buffer.alloc(32, 9).toString("base64")}`;
    vi.stubEnv("CONNECTIONS_KEY", `${next},${old}`);
    expect(await readAll(ana, id)).toMatchObject({ problem: null, operations: 3 });
    vi.stubEnv("CONNECTIONS_KEY", next);
    expect(await readAll(ana, id)).toMatchObject({ problem: null });
    vi.stubEnv("CONNECTIONS_KEY", old);
    expect(await readAll(ana, id)).toMatchObject({ problem: "key" });
  });

  it("dos lecturas a la vez no se pisan, y no se puede leer la de otra persona", async () => {
    const id = await connected();
    let other: ReturnType<typeof readStep> | null = null;
    account({
      [`${BASE}/positions`]: () => {
        other ??= readStep(ana, id);
        return { body: [] };
      },
      [`${BASE}/history/orders`]: async () => {
        expect(await other).toMatchObject({ done: false, connection: { reading: true, operations: 0 } });
        return page([fill(3, -3, 120, "2026-05-04"), fill(2, 5, 110, "2026-04-02"), fill(1, 10, 100, "2026-03-02")]);
      },
    });
    expect(await readStep(ana, id)).toMatchObject({ done: true, connection: { operations: 3 } });
    expect(await tables.investmentOps.count(ana)).toBe(3);
    const bea = await createTestUser();
    await expect(readStep(bea, id)).rejects.toMatchObject({ status: 404 });
    await expect(changeKey(bea, id, KEYS)).rejects.toMatchObject({ status: 404 });
    await expect(decide(bea, id, [{ id: "x", action: "keep" }])).rejects.toMatchObject({ status: 404 });
    await expect(disconnect(bea, id, false)).rejects.toMatchObject({ status: 404 });
  });

  it("desconectar a mitad de una lectura no deja nada", async () => {
    const id = await connected();
    let gone: Promise<void> | null = null;
    account({
      [`${BASE}/history/transactions`]: () => {
        gone ??= disconnect(ana, id, false);
        return page([]);
      },
    });
    const reading = readStep(ana, id);
    await expect(reading).rejects.toMatchObject({ status: 404 });
    await gone;
    expect([await tables.connections.count(ana), await tables.connectionStates.count(ana), await tables.investmentOps.count(ana)]).toEqual([0, 0, 0]);
  });

  it("lo que no cotiza queda con el precio del bróker, que se actualiza en cada lectura", async () => {
    const rare = { ticker: "RARO_EQ", name: "Raro SA", isin: "ES0000000018", currency: "EUR" };
    const own = (price: number) => ({ [`${BASE}/positions`]: { body: [{ instrument: rare, quantity: 2, averagePricePaid: 10, currentPrice: price }] }, [`${BASE}/history/orders`]: page([]), [`${BASE}/history/dividends`]: page([]) });
    account(own(11));
    const id = await connected();
    // Unas unidades sin operaciones: propone apuntarlas a lo que costaron.
    const [review] = (await readAll(ana, id)).reviews;
    expect(review).toMatchObject({ type: "missing", units: 2, name: "Raro SA", cost: { amountCents: 20_00, currency: "EUR" } });
    await decide(ana, id, [{ id: review.id, action: "open", date: "2025-01-02", amountCents: 20_00 }]);
    account(own(12.5));
    await readAll(ana, id);
    expect(await tables.assets.all(ana)).toEqual([expect.objectContaining({ provider: "manual", name: "Raro SA", manualPrice: 12.5 })]);
  });

  it("cuenta los splits: las unidades quedan en acciones de hoy", async () => {
    market.splits.set("ACME", [{ date: "2026-06-10", ratio: 4 } as SplitEvent]);
    account({ [`${BASE}/positions`]: { body: [{ instrument: acme, quantity: 48, averagePricePaid: 25, currentPrice: 125 }] } });
    expect(await readAll(ana, await connected())).toMatchObject({ reviews: [], operations: 3 });
    expect((await ops()).map((o) => o.units)).toEqual([40, 20, 12]);
  });
});

describe("lo que ya estaba apuntado a mano", () => {
  it("pregunta en vez de duplicar, y se acuerda de la respuesta", async () => {
    const { assetId } = await byHand();
    const id = await connected();
    const view = await readAll(ana, id);
    expect(view.reviews).toMatchObject([{ type: "duplicate", kind: "buy", assetId, fresh: { date: "2026-03-02", units: 10 }, stored: { date: "2026-03-03", amountCents: 800_00 } }]);
    expect(await tables.investmentOps.count(ana)).toBe(3);
    expect(await decide(ana, id, [{ id: view.reviews[0].id, action: "keep" }])).toMatchObject({ reviews: [], operations: 2 });
    expect(await readAll(ana, id)).toMatchObject({ reviews: [] });
    expect(await tables.investmentOps.count(ana)).toBe(3);
    expect(await tables.assets.count(ana)).toBe(1);
  });

  it("si es otra distinta, se apunta, y avisa de que hay más de las que dice el bróker", async () => {
    await byHand();
    const id = await connected();
    const [review] = (await readAll(ana, id)).reviews;
    const view = await decide(ana, id, [{ id: review.id, action: "add" }]);
    expect(await tables.investmentOps.count(ana)).toBe(4);
    expect(view.reviews).toMatchObject([{ type: "surplus", units: 10 }]);
    expect(await decide(ana, id, [{ id: view.reviews[0].id, action: "keep" }])).toMatchObject({ reviews: [] });
    expect(await readAll(ana, id)).toMatchObject({ reviews: [] });
  });

  it("también con los dividendos", async () => {
    const { assetId } = await byHand({ date: "2025-01-02", units: 1 });
    await addPayment(ana, { id: randomUUID(), payment: { assetId, type: "dividend", date: "2026-06-03", grossCents: 4_00, originTaxCents: 0, spainTaxCents: 0, currency: "EUR" } });
    const view = await readAll(ana, await connected());
    expect(view.reviews.find((r) => r.type === "duplicate")).toMatchObject({ kind: "income", fresh: { amountCents: 4_00 } });
    expect(await tables.dividends.count(ana)).toBe(1);
  });
});

describe("ventas sin sus compras", () => {
  it("quedan aparte hasta que se apuntan las unidades que faltan", async () => {
    // El historial empieza después de comprar: solo está la venta.
    account({ [`${BASE}/history/orders`]: page([fill(3, -3, 120, "2026-05-04")]), [`${BASE}/history/dividends`]: page([]) });
    const id = await connected();
    const view = await readAll(ana, id);
    expect(view.reviews.map((r) => r.type)).toEqual(["uncovered", "missing"]);
    expect(view.reviews[1]).toMatchObject({ units: 15, date: "2026-05-03", cost: { amountCents: 1500_00, currency: "USD" } });
    expect(await tables.investmentOps.count(ana)).toBe(0);
    const after = await decide(ana, id, [{ id: view.reviews[1].id, action: "open", date: "2025-02-03", amountCents: 1500_00 }]);
    expect(after).toMatchObject({ reviews: [], operations: 2 });
    expect((await ops()).map((o) => [o.side, o.units])).toEqual([["buy", 15], ["sell", 3]]);
    expect(await readAll(ana, id)).toMatchObject({ reviews: [], operations: 2 });
  });

  it("o se dejan fuera para siempre", async () => {
    account({ [`${BASE}/positions`]: { body: [] }, [`${BASE}/history/orders`]: page([fill(3, -3, 120, "2026-05-04")]), [`${BASE}/history/dividends`]: page([]) });
    const id = await connected();
    const { reviews } = await readAll(ana, id);
    const after = await decide(ana, id, reviews.map((r) => ({ id: r.id, action: "keep" as const })));
    expect(after.reviews).toEqual([]);
    expect(await readAll(ana, id)).toMatchObject({ reviews: [], operations: 0 });
    expect(await tables.assets.count(ana)).toBe(0);
  });
});

describe("desconectar", () => {
  it("conserva lo traído si se pide, y borra la clave", async () => {
    const id = await connected();
    await readAll(ana, id);
    await disconnect(ana, id, true);
    expect([await tables.connections.count(ana), await tables.connectionStates.count(ana)]).toEqual([0, 0]);
    expect(await tables.investmentOps.count(ana)).toBe(3);
    expect(await kv.hget(CONNECTION_USERS_KEY, ana)).toBeNull();
    // Al volver a conectar no se duplica.
    const again = await readAll(ana, await connected());
    expect(await tables.investmentOps.count(ana)).toBe(3);
    expect(again).toMatchObject({ operations: 3, payments: 1, reviews: [] });
  });

  it("o lo quita, sin tocar lo apuntado a mano", async () => {
    await byHand({ date: "2025-01-02", units: 1 });
    const id = await connected();
    await readAll(ana, id);
    await disconnect(ana, id, false);
    expect(await ops()).toEqual([expect.objectContaining({ date: "2025-01-02" })]);
    expect(await tables.dividends.count(ana)).toBe(0);
    expect(await tables.assets.count(ana)).toBe(1);
  });

  it("no deja ventas sueltas: avisa y no borra nada", async () => {
    const id = await connected();
    await readAll(ana, id);
    const [asset] = await tables.assets.all(ana);
    await addOperation(ana, { assetId: asset.id, side: "sell", date: "2026-07-01", currency: "EUR", units: 12, unitPrice: 100 });
    await expect(disconnect(ana, id, false)).rejects.toMatchObject({ status: 409, message: expect.stringContaining("Acme") });
    expect(await tables.connections.count(ana)).toBe(1);
    expect(await tables.investmentOps.count(ana)).toBe(4);
  });
});
