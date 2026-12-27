import { randomUUID } from "node:crypto";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { AssetSearchResult, MarketData, MarketDataRequest } from "@/server/market";
import { createTestUser, setupTestDb, tables } from "@/test/db";
import { emptyState } from "../plan";
import { readBrokerText } from "../file/read-file";

const market = vi.hoisted(() => ({ down: false }));
vi.mock("@/server/market", async () => {
  const types = await import("@/server/market/types");
  return {
    ...types,
    getQuotes: async () => ({}),
    getHistoricalPrice: async () => null,
    getFxRate: async (from: string, to: string) => (from === to ? 1 : 0.8),
    getSplits: async () => [],
    rememberAssetSymbol: async () => undefined,
    getMarketData: async (req: MarketDataRequest) =>
      ({
        quotes: Object.fromEntries((req.quotes ?? []).map((r) => [types.refKey(r), market.down ? null : { price: 25, currency: "EUR", change24hPct: null, asOf: 0 }])),
        fx: Object.fromEntries((req.fx ?? []).map((f) => [types.fxKey(f.from, f.to, f.date), f.from === f.to ? 1 : 0.8])),
        splits: {},
        series: {},
      }) as unknown as MarketData,
  };
});
vi.mock("@/server/market/yahoo", async (original) => ({
  ...(await original<typeof import("@/server/market/yahoo")>()),
  // Los que acaban en 27 no cotizan.
  yahooSearch: async (query: string) => query.endsWith("27") ? [] : [{ provider: "yahoo", providerId: `${query.slice(-3)}.DE`, kind: "stock", symbol: `${query.slice(-3)}.DE`, name: `Valor ${query.slice(-3)}` } as AssetSearchResult],
}));

const { getLastBrokerImport, importBrokerFile, previewBrokerFile, undoBrokerImport } = await import("./import");
const { addOperation } = await import("@/features/investments/service");

const HEADER = "datetime,date,account_type,category,type,asset_class,name,symbol,shares,price,amount,fee,tax,currency,original_amount,original_currency,fx_rate,description,transaction_id";
const row = (n: number, day: string, type: string, shares: number, price: number, isin = "US0000000019") =>
  `${day}T10:20:05.865Z,${day},DEFAULT,TRADING,${type},STOCK,Acme,${isin},${shares},${price},${(-shares * price).toFixed(2)},-1.00,,EUR,,,,x,00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
/** Lo que manda el navegador después de leer el archivo. */
function file(...rows: string[]) {
  const { source, reading } = readBrokerText([HEADER, ...rows].join("\n"))!;
  return { source, instruments: reading.instruments, entries: reading.entries };
}
const YEAR = [row(1, "2026-03-06", "BUY", 10, 20), row(2, "2026-04-06", "BUY", 5, 22), row(3, "2026-05-06", "SELL", -3, 30)];
const send = (rows: ReturnType<typeof file>, rest: object = {}) => ({ id: randomUUID(), previousId: null, file: rows, add: [], ...rest });

let ana: string;
beforeAll(() => setupTestDb());
beforeEach(async () => {
  market.down = false;
  ana = await createTestUser();
});

describe("importar el archivo de un bróker", () => {
  it("la vista previa cuenta lo que hará y no guarda nada", async () => {
    expect(await previewBrokerFile(ana, file(...YEAR))).toMatchObject({ operations: 3, payments: 0, already: 0, skipped: 0, reviews: [], from: "2026-03-06", to: "2026-05-06", assets: [{ name: "Valor 019", isNew: true, operations: 3 }] });
    expect([await tables.assets.count(ana), await tables.investmentOps.count(ana)]).toEqual([0, 0]);
  });

  it("importa, no repite al volver a enviarlo ni con otro archivo que se pise, y se deshace", async () => {
    const input = send(file(...YEAR));
    const first = await importBrokerFile(ana, input);
    expect(first).toMatchObject({ broker: "traderepublic", operations: 3, payments: 0 });
    expect(await importBrokerFile(ana, input)).toEqual(first);
    expect(await tables.investmentOps.count(ana)).toBe(3);

    const next = file(...YEAR, row(4, "2026-06-06", "BUY", 1, 30));
    expect(await previewBrokerFile(ana, next)).toMatchObject({ operations: 1, already: 3 });
    // Se revisó antes de la otra importación: hay que volver a mirarlo.
    await expect(importBrokerFile(ana, send(next))).rejects.toMatchObject({ status: 409 });
    const second = await importBrokerFile(ana, send(next, { previousId: first.id }));
    expect(second.operations).toBe(1);

    await expect(undoBrokerImport(ana, first.id)).rejects.toMatchObject({ status: 404 });
    expect(await undoBrokerImport(ana, second.id)).toEqual({ removed: 1 });
    expect(await getLastBrokerImport(ana)).toBeNull();
    expect(await tables.investmentOps.count(ana)).toBe(3);
    await expect(importBrokerFile(ana, send(file(...YEAR)))).rejects.toMatchObject({ status: 409, message: expect.stringContaining("nada nuevo") });
  });

  it("lo que no cotiza vale lo de su última operación, venga el archivo en el orden que venga", async () => {
    const isin = "US0000000027";
    await importBrokerFile(ana, send(file(row(1, "2026-04-06", "BUY", 5, 22, isin), row(2, "2026-05-06", "BUY", 1, 24, isin), row(3, "2026-03-06", "BUY", 10, 20, isin))));
    expect(await tables.assets.all(ana)).toMatchObject([{ provider: "manual", name: "Acme", manualPrice: 24 }]);
  });

  it("deshacer quita también las inversiones que creó", async () => {
    const { id } = await importBrokerFile(ana, send(file(...YEAR)));
    expect(await undoBrokerImport(ana, id)).toEqual({ removed: 3 });
    expect([await tables.assets.count(ana), await tables.investmentOps.count(ana)]).toEqual([0, 0]);
  });

  it("aparta las que se parecen a algo apuntado, y solo las añade si se pide", async () => {
    await addOperation(ana, { asset: { provider: "yahoo", providerId: "019.DE", kind: "stock", symbol: "019.DE", name: "Acme" }, side: "buy", date: "2026-03-05", currency: "EUR", units: 10, unitPrice: 20 });
    const { reviews, operations } = await previewBrokerFile(ana, file(...YEAR));
    expect(operations).toBe(2);
    expect(reviews).toMatchObject([{ type: "duplicate", kind: "buy", fresh: { units: 10 }, stored: { date: "2026-03-05" } }]);
    const { id } = await importBrokerFile(ana, send(file(...YEAR)));
    expect(await tables.investmentOps.count(ana)).toBe(3);
    await undoBrokerImport(ana, id);
    expect((await importBrokerFile(ana, send(file(...YEAR), { add: [reviews[0].id] }))).operations).toBe(3);
  });

  it("no importa ventas sin sus compras, y lo dice", async () => {
    expect(await previewBrokerFile(ana, file(YEAR[2]))).toMatchObject({ operations: 0, reviews: [{ type: "uncovered", fresh: { units: 3 } }] });
  });

  it("al deshacer se queda lo que también ha leído una conexión", async () => {
    const { id } = await importBrokerFile(ana, send(file(...YEAR)));
    const bought = (await tables.investmentOps.all(ana)).find((o) => o.date === "2026-03-06")!;
    await tables.connectionStates.put(ana, { ...emptyState("c"), seen: [bought.id] });
    expect(await undoBrokerImport(ana, id)).toEqual({ removed: 2 });
    expect(await tables.investmentOps.all(ana)).toEqual([bought]);
  });

  it("valida lo que llega: importes, fechas, tope y origen", async () => {
    const good = file(...YEAR);
    const bad = (patch: object) => ({ ...good, entries: [{ ...good.entries[0], ...patch }] });
    for (const patch of [{ units: -1 }, { amount: -5 }, { amount: Infinity }, { fee: 1e9 }, { date: "2999-01-01" }, { currency: "EURO" }, { side: "otro" }, { ref: "" }]) {
      await expect(previewBrokerFile(ana, bad(patch))).rejects.toMatchObject({ status: 400 });
    }
    await expect(previewBrokerFile(ana, { ...good, source: "trading212" })).rejects.toMatchObject({ status: 400 });
    await expect(previewBrokerFile(ana, { ...good, entries: [] })).rejects.toMatchObject({ status: 400 });
    await expect(previewBrokerFile(ana, { ...good, entries: Array.from({ length: 5001 }, () => good.entries[0]) })).rejects.toMatchObject({ status: 400 });
    const instruments = Array.from({ length: 301 }, (_, i) => ({ ...good.instruments[0], key: `valor-${i}` }));
    await expect(previewBrokerFile(ana, { ...good, instruments })).rejects.toMatchObject({ status: 400 });
    market.down = true;
    await expect(previewBrokerFile(ana, good)).rejects.toMatchObject({ status: 503 });
  });
});
