import { randomUUID } from "node:crypto";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { MarketData, MarketDataRequest } from "@/server/market";
import { CHART_COLORS } from "@/components/charts/palette";
import { createTestUser, setupTestDb, tables } from "@/test/db";

const fx = vi.hoisted(() => new Map<string, number>());

vi.mock("@/server/market", async () => {
  const types = await import("@/server/market/types");
  const rate = (from: string, to: string, date?: string) => (from === to ? 1 : (fx.get(`${from}${to}:${date}`) ?? fx.get(`${from}${to}`) ?? null));
  return {
    ...types,
    getQuotes: async () => ({}),
    getHistoricalPrice: async () => null,
    getFxRate: async (from: string, to: string, date?: string) => rate(from, to, date),
    getSplits: async () => [],
    rememberAssetSymbol: async () => undefined,
    getMarketData: async (req: MarketDataRequest): Promise<MarketData> => ({
      quotes: Object.fromEntries((req.quotes ?? []).map((r) => [types.refKey(r), null])),
      fx: Object.fromEntries((req.fx ?? []).map((f) => [types.fxKey(f.from, f.to, f.date), rate(f.from, f.to, f.date)])),
      splits: {},
      series: {},
    }),
  };
});

const { addOperation, deleteAsset, deleteOperation, getAssetDetail } = await import("../service");
const { addProduct } = await import("../products-service");
const { MAX_PAYMENTS, addPayment, deletePayment, getIncomeSummary, listPayingAssets, listPayments, updatePayment } = await import("./service");
const { deleteAccount, getAccountsOverview, saveAccount } = await import("@/features/accounts/service");
const { deleteTransaction, updateTransaction } = await import("@/server/transactions");

let ana: string;
let stock: string;
beforeAll(async () => {
  await setupTestDb();
});
beforeEach(async () => {
  fx.clear();
  fx.set("EURUSD", 1.25);
  fx.set("USDEUR", 0.8);
  fx.set("USDEUR:2026-05-04", 0.9);
  ana = await createTestUser();
  stock = (await addOperation(ana, { asset: { provider: "yahoo", providerId: "AAPL", kind: "stock", symbol: "AAPL", name: "Apple" }, side: "buy", date: "2026-01-10", currency: "EUR", units: 10, unitPrice: 100 })).assetId;
});

const account = async (currency = "EUR", userId = ana) => (await saveAccount(userId, null, { name: `Cuenta ${randomUUID().slice(0, 8)}`, kind: "bank", currency, color: CHART_COLORS[0], balanceCents: 0 })).id;
const DIVIDEND = { type: "dividend", date: "2026-05-04", grossCents: 100_00, originTaxCents: 15_00, spainTaxCents: 16_15, currency: "USD" } as const;
const add = (over: object = {}, id = randomUUID()) => addPayment(ana, { id, payment: { ...DIVIDEND, assetId: stock, ...over } });
const incomes = (userId = ana) => tables.transactions.all(userId);

describe("apuntar un cobro", () => {
  it("guarda bruto, retenciones y neto, y lo pasa a la moneda base al cambio de ese día", async () => {
    await add();
    const [p] = await listPayments(ana, "EUR");
    expect(p).toMatchObject({ grossCents: 100_00, originTaxCents: 15_00, spainTaxCents: 16_15, netCents: 68_85, currency: "USD", accountId: null });
    expect(p.base).toEqual({ grossCents: 90_00, originTaxCents: 13_50, spainTaxCents: 14_53, netCents: 61_97 });
    expect(await incomes()).toEqual([]);
    expect(await getIncomeSummary(ana, "EUR")).toMatchObject({ totalNetCents: 61_97 });
  });

  it("no toca el valor ni la ganancia de la posición: se suma aparte", async () => {
    const before = (await getAssetDetail(ana, stock, "EUR"))!.position;
    await add();
    expect((await getAssetDetail(ana, stock, "EUR"))!.position).toEqual(before);
  });

  it("si se cambia de moneda base, busca el cambio del día; si no lo hay, lo dice en vez de sumar mal", async () => {
    await add();
    fx.set("USDGBP:2026-05-04", 0.75);
    expect((await listPayments(ana, "GBP"))[0].base).toMatchObject({ grossCents: 75_00 });
    expect((await listPayments(ana, "CHF"))[0].base).toBeNull();
  });

  it("valida importes, fecha y tipo de inversión", async () => {
    await expect(add({ spainTaxCents: 90_00 })).rejects.toMatchObject({ fieldErrors: { spainTaxCents: expect.any(String) } });
    await expect(add({ originTaxCents: -1 })).rejects.toMatchObject({ fieldErrors: { originTaxCents: expect.any(String) } });
    await expect(add({ grossCents: 0 })).rejects.toMatchObject({ fieldErrors: { grossCents: expect.any(String) } });
    await expect(add({ date: "2999-01-01" })).rejects.toMatchObject({ fieldErrors: { date: expect.any(String) } });
    await expect(add({ currency: "SEK" })).rejects.toMatchObject({ status: 503 });
    const metal = await addProduct(ana, { kind: "metal", metal: "gold", grams: 1, purity: 1, currency: "USD", date: "2026-01-10", amountCents: 1_00 });
    await expect(add({ assetId: metal.assetId })).rejects.toMatchObject({ fieldErrors: { assetId: expect.any(String) } });
    expect((await listPayingAssets(ana)).map((a) => a.name)).toEqual(["Apple"]);
    expect(await tables.dividends.count(ana)).toBe(0);
  });
});

describe("el ingreso en la cuenta", () => {
  it("se crea una sola vez aunque el envío se repita, también a la vez", async () => {
    const accountId = await account("USD");
    const id = randomUUID();
    await Promise.all([add({ accountId }, id), add({ accountId }, id), add({ accountId }, id)]);
    await add({ accountId }, id);
    expect(await tables.dividends.count(ana)).toBe(1);
    const rows = await incomes();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ kind: "income", amountCents: 68_85, currency: "USD", accountId, date: "2026-05-04", categoryId: "rendimientos", merchant: "Apple" });
    expect((await getAccountsOverview(ana, "EUR")).accounts[0].balanceCents).toBe(68_85);
  });

  it("tiene un tope, y repetir el envío de uno ya guardado sigue valiendo", async () => {
    const id = randomUUID();
    const first = await add({}, id);
    await tables.dividends.putMany(ana, Array.from({ length: MAX_PAYMENTS - 1 }, (_, i) => ({ ...first, id: `p${i}` })));
    await expect(add()).rejects.toMatchObject({ status: 409 });
    expect((await add({}, id)).id).toBe(id);
  });

  it("en una cuenta con otra moneda: lo que llegó, o el neto al cambio del día", async () => {
    const accountId = await account("EUR");
    await add({ accountId, receivedCents: 60_00 });
    await add({ accountId });
    expect((await incomes()).map((t) => [t.amountCents, t.currency]).sort()).toEqual([[60_00, "EUR"], [61_97, "EUR"]]);
  });

  it("borrar el cobro lo deshace, y no toca los demás movimientos", async () => {
    const accountId = await account("USD");
    const kept = await add({ accountId });
    const gone = await add({ accountId });
    await deletePayment(ana, gone.id);
    expect((await incomes()).map((t) => t.id)).toEqual([kept.transactionId]);
    expect((await listPayments(ana, "EUR")).map((p) => p.id)).toEqual([kept.id]);
    await expect(deletePayment(ana, gone.id)).rejects.toMatchObject({ status: 404 });
  });

  it("corregir el cobro corrige el mismo ingreso y respeta su categoría", async () => {
    const accountId = await account("USD");
    const p = await add({ accountId });
    await updateTransaction(ana, p.transactionId!, { categoryId: "otros-ingresos", note: "mi nota" });
    await updatePayment(ana, p.id, { ...DIVIDEND, assetId: stock, accountId, grossCents: 200_00, date: "2026-05-05" });
    expect(await incomes()).toMatchObject([{ id: p.transactionId, amountCents: 168_85, date: "2026-05-05", categoryId: "otros-ingresos", note: "mi nota" }]);
    // Sin cuenta, el ingreso desaparece; con otra, vuelve allí.
    await updatePayment(ana, p.id, { ...DIVIDEND, assetId: stock });
    expect(await incomes()).toEqual([]);
    const other = await account("USD");
    await updatePayment(ana, p.id, { ...DIVIDEND, assetId: stock, accountId: other });
    expect(await incomes()).toMatchObject([{ accountId: other, amountCents: 68_85 }]);
  });

  it("si el ingreso se borró a mano, corregir el cobro no lo resucita", async () => {
    const accountId = await account("USD");
    const p = await add({ accountId });
    await deleteTransaction(ana, p.transactionId!);
    await updatePayment(ana, p.id, { ...DIVIDEND, assetId: stock, accountId, grossCents: 120_00 });
    expect(await incomes()).toEqual([]);
    await deletePayment(ana, p.id);
  });

  it("si se borró la cuenta, el ingreso se queda y se sigue corrigiendo", async () => {
    const accountId = await account("USD");
    const p = await add({ accountId });
    await deleteAccount(ana, accountId);
    expect(await incomes()).toMatchObject([{ id: p.transactionId, accountId: null }]);
    await updatePayment(ana, p.id, { ...DIVIDEND, assetId: stock, grossCents: 131_15 });
    expect(await incomes()).toMatchObject([{ id: p.transactionId, accountId: null, amountCents: 100_00 }]);
    await deletePayment(ana, p.id);
    expect(await incomes()).toEqual([]);
  });

  it("si las retenciones se lo llevan todo no hay nada que ingresar", async () => {
    await expect(add({ accountId: await account("USD"), originTaxCents: 50_00, spainTaxCents: 50_00 })).rejects.toMatchObject({ fieldErrors: { accountId: expect.any(String) } });
    expect(await tables.dividends.count(ana)).toBe(0);
  });
});

describe("al borrar la inversión", () => {
  it("se van sus cobros y sus ingresos, y nada más", async () => {
    const accountId = await account("USD");
    const other = (await addProduct(ana, { kind: "fixed", type: "deposit", name: "Depósito", currency: "USD", date: "2026-01-10", amountCents: 100_00 })).assetId;
    await add({ accountId });
    await add({ accountId });
    const kept = await add({ accountId, assetId: other, type: "interest" });
    await deleteAsset(ana, stock);
    expect((await tables.dividends.all(ana)).map((p) => p.id)).toEqual([kept.id]);
    expect((await incomes()).map((t) => t.id)).toEqual([kept.transactionId]);
    // También al borrar su última operación.
    const [op] = (await tables.investmentOps.all(ana)).filter((o) => o.assetId === other);
    await deleteOperation(ana, op.id);
    expect(await tables.dividends.count(ana)).toBe(0);
    expect(await incomes()).toEqual([]);
  });
});

describe("permisos", () => {
  it("nadie apunta, corrige ni borra cobros de otra persona, ni usa su cuenta", async () => {
    const leo = await createTestUser();
    const mine = await account("USD");
    const p = await add({ accountId: mine });
    const payment = { ...DIVIDEND, assetId: stock };
    await expect(addPayment(leo, { id: randomUUID(), payment })).rejects.toMatchObject({ status: 404 });
    await expect(updatePayment(leo, p.id, payment)).rejects.toMatchObject({ status: 404 });
    await expect(deletePayment(leo, p.id)).rejects.toMatchObject({ status: 404 });
    const own = (await addProduct(leo, { kind: "fixed", type: "deposit", name: "Suyo", currency: "USD", date: "2026-01-10", amountCents: 100_00 })).assetId;
    await expect(updatePayment(leo, p.id, { ...payment, assetId: own })).rejects.toMatchObject({ status: 404 });
    await expect(addPayment(leo, { id: randomUUID(), payment: { ...payment, assetId: own, accountId: mine } })).rejects.toMatchObject({ fieldErrors: { accountId: expect.any(String) } });
    expect(await listPayments(leo, "EUR")).toEqual([]);
    expect(await tables.transactions.count(leo)).toBe(0);
    expect(await tables.dividends.all(ana)).toEqual([p]);
  });
});
