import { beforeEach, describe, expect, it, vi } from "vitest";
import { createTestUser, setupTestDb, tables } from "@/test/db";
import type { RecurringExpense } from "@/lib/db/schema";
import { todayISO } from "@/lib/dates";
import { purgeUserData } from "@/server/purge";
import {
  deleteProperty,
  deleteValuation,
  getPropertiesOverview,
  getPropertyDetail,
  listProperties,
  saveDebt,
  saveProperty,
  saveRental,
  saveValuation,
  setAutoValue,
} from "./service";

vi.mock("@/server/market", () => ({ getFxRate: vi.fn(async () => 0.5) }));
vi.mock("./house-price-index", () => ({ getHousePriceIndexes: vi.fn(async () => new Map()) }));

const input = {
  name: "Mi casa",
  kind: "home",
  region: "MD",
  currency: "EUR",
  purchaseCents: 200_000_00,
  purchaseCostsCents: 20_000_00,
  purchaseDate: "2020-02-10",
  ownershipPercent: 100,
};
const loan = { type: "loan", pendingCents: 90_000_00, asOf: "2026-01-10" };

async function addMortgage(userId: string, over: Partial<RecurringExpense> = {}): Promise<RecurringExpense> {
  const row: RecurringExpense = {
    id: `r-${Math.random().toString(36).slice(2)}`,
    userId,
    name: "Hipoteca del banco",
    kind: "mortgage",
    monthlyCents: 600_00,
    currency: "EUR",
    chargeDay: 5,
    startDate: "2020-03-01",
    endDate: null,
    pendingCents: 120_000_00,
    annualRate: 0.024,
    categoryId: "vivienda",
    note: null,
    lastPaidMonth: null,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    ...over,
  };
  await tables.recurring.put(userId, row);
  return row;
}

let ana: string;
let luis: string;
beforeEach(async () => {
  await setupTestDb();
  [ana, luis] = [await createTestUser(), await createTestUser()];
});

describe("guardar un inmueble", () => {
  it("al crearlo apunta el valor de hoy si se ha dicho, y después no lo toca", async () => {
    const row = await saveProperty(ana, null, { ...input, currentCents: 260_000_00 });
    expect(row).toMatchObject({ userId: ana, autoValue: true, debt: null, rental: null, valuations: [{ date: todayISO(), cents: 260_000_00 }] });
    const edited = await saveProperty(ana, row.id, { ...input, name: "Casa", currency: "USD", currentCents: 1_00 });
    expect(edited).toMatchObject({ name: "Casa", currency: "EUR", valuations: row.valuations, createdAt: row.createdAt });
    expect(await listProperties(ana)).toHaveLength(1);
  });

  it.each([
    [{ name: " " }, "name"],
    [{ kind: "castillo" }, "kind"],
    [{ region: "XX" }, "region"],
    [{ currency: "ZZZ" }, "currency"],
    [{ purchaseCents: 0 }, "purchaseCents"],
    [{ purchaseCents: null }, "purchaseCents"],
    [{ purchaseCostsCents: -1 }, "purchaseCostsCents"],
    [{ purchaseDate: "2999-01-01" }, "purchaseDate"],
    [{ purchaseDate: "2020-02-31" }, "purchaseDate"],
    [{ ownershipPercent: 0 }, "ownershipPercent"],
    [{ ownershipPercent: 101 }, "ownershipPercent"],
    [{ ownershipPercent: Number.NaN }, "ownershipPercent"],
  ])("rechaza %o y dice en qué campo", async (over, field) => {
    await expect(saveProperty(ana, null, { ...input, ...over })).rejects.toMatchObject({ status: 400, fieldErrors: { [field]: expect.any(String) } });
    expect(await listProperties(ana)).toEqual([]);
  });

  it("no deja poner la compra después de un valor ya apuntado", async () => {
    const { id } = await saveProperty(ana, null, input);
    await saveValuation(ana, id, { date: "2022-01-01", cents: 210_000_00 });
    await expect(saveProperty(ana, id, { ...input, purchaseDate: "2023-01-01" })).rejects.toMatchObject({ fieldErrors: { purchaseDate: expect.any(String) } });
  });
});

describe("valoraciones", () => {
  it("se guardan por fecha, una al día, entre la compra y hoy", async () => {
    const { id } = await saveProperty(ana, null, input);
    await saveValuation(ana, id, { date: "2024-01-01", cents: 230_000_00 });
    await saveValuation(ana, id, { date: "2022-01-01", cents: 210_000_00 });
    const row = await saveValuation(ana, id, { date: "2024-01-01", cents: 235_000_00 });
    expect(row.valuations).toEqual([
      { date: "2022-01-01", cents: 210_000_00 },
      { date: "2024-01-01", cents: 235_000_00 },
    ]);
    await expect(saveValuation(ana, id, { date: "2019-01-01", cents: 1 })).rejects.toMatchObject({ fieldErrors: { date: expect.any(String) } });
    await expect(saveValuation(ana, id, { date: "2999-01-01", cents: 1 })).rejects.toMatchObject({ status: 400 });
    expect((await deleteValuation(ana, id, "2024-01-01")).valuations).toHaveLength(1);
    expect((await setAutoValue(ana, id, false)).autoValue).toBe(false);
  });
});

describe("hipoteca", () => {
  it("vincula una de Recurrentes y la enseña en la ficha", async () => {
    const { id } = await saveProperty(ana, null, input);
    const mortgage = await addMortgage(ana);
    expect((await getPropertyDetail(ana, id))?.linkable.map((r) => r.id)).toEqual([mortgage.id]);
    await saveDebt(ana, id, { type: "recurring", recurringId: mortgage.id });
    expect((await getPropertyDetail(ana, id))?.view).toMatchObject({ equityCents: 80_000_00, debt: { source: "recurring", pendingCents: 120_000_00 } });
    expect((await saveDebt(ana, id, null)).debt).toBeNull();
  });

  it("la misma hipoteca no se puede vincular a dos inmuebles", async () => {
    const mortgage = await addMortgage(ana);
    const home = await saveProperty(ana, null, input);
    const garage = await saveProperty(ana, null, { ...input, name: "Garaje", kind: "garage" });
    await saveDebt(ana, home.id, { type: "recurring", recurringId: mortgage.id });
    await saveDebt(ana, home.id, { type: "recurring", recurringId: mortgage.id, shared: true });
    await expect(saveDebt(ana, garage.id, { type: "recurring", recurringId: mortgage.id })).rejects.toMatchObject({ fieldErrors: { recurringId: expect.stringContaining("Mi casa") } });
    expect((await getPropertyDetail(ana, garage.id))?.linkable).toEqual([]);
  });

  it("no vincula un seguro ni una deuda en otra moneda", async () => {
    const { id } = await saveProperty(ana, null, input);
    for (const over of [{ kind: "insurance", pendingCents: null }, { currency: "USD" }] as const) {
      const row = await addMortgage(ana, over);
      await expect(saveDebt(ana, id, { type: "recurring", recurringId: row.id })).rejects.toMatchObject({ status: 400 });
    }
    expect((await getPropertyDetail(ana, id))?.linkable).toEqual([]);
  });

  it("apuntada en el inmueble: comprueba interés y fechas", async () => {
    const { id } = await saveProperty(ana, null, input);
    expect((await saveDebt(ana, id, loan)).debt).toEqual({ ...loan, shared: false, monthlyCents: null, annualRate: null, endDate: null });
    for (const over of [{ annualRate: 3 }, { annualRate: Number.NaN }, { endDate: "2025-01-01" }, { pendingCents: 0 }, { asOf: "2999-01-01" }]) {
      await expect(saveDebt(ana, id, { ...loan, ...over })).rejects.toMatchObject({ status: 400, fieldErrors: { [Object.keys(over)[0]]: expect.any(String) } });
    }
  });
});

it("los totales van en la moneda principal y por la parte de la persona", async () => {
  const home = await saveProperty(ana, null, { ...input, ownershipPercent: 50 });
  await saveDebt(ana, home.id, { ...loan, shared: true });
  await saveProperty(ana, null, { ...input, name: "Miami", currency: "USD", region: null });
  const { totals, views } = await getPropertiesOverview(ana, "EUR");
  // Sin orden: creados en el mismo milisegundo, se desempata por un id al azar.
  expect(views.map((v) => v.property.name).sort()).toEqual(["Mi casa", "Miami"]);
  // 100.000 € de la casa + 200.000 $ × 0,5; debe la mitad de 90.000.
  expect(totals).toEqual({ valueCents: 200_000_00, debtCents: 45_000_00, equityCents: 155_000_00 });
});

describe("permisos", () => {
  it("nadie ve, cambia ni borra lo de otra persona", async () => {
    const { id } = await saveProperty(ana, null, input);
    const before = await tables.properties.get(ana, id);
    expect(await listProperties(luis)).toEqual([]);
    expect(await getPropertyDetail(luis, id)).toBeNull();
    expect((await getPropertiesOverview(luis, "EUR")).views).toEqual([]);
    for (const attempt of [
      () => saveProperty(luis, id, { ...input, name: "Mía" }),
      () => saveValuation(luis, id, { date: "2024-01-01", cents: 1 }),
      () => deleteValuation(luis, id, "2024-01-01"),
      () => setAutoValue(luis, id, false),
      () => saveDebt(luis, id, loan),
      () => saveRental(luis, id, { monthlyRentCents: 1 }),
      () => deleteProperty(luis, id),
    ]) {
      await expect(attempt()).rejects.toMatchObject({ status: 404 });
    }
    expect(await tables.properties.get(ana, id)).toEqual(before);
    expect(await tables.properties.all(luis)).toEqual([]);
  });

  it("no se puede vincular la hipoteca de otra persona ni saber si existe", async () => {
    const mortgage = await addMortgage(ana);
    const { id } = await saveProperty(luis, null, input);
    await expect(saveDebt(luis, id, { type: "recurring", recurringId: mortgage.id })).rejects.toMatchObject({ status: 400, message: "Esa hipoteca ya no existe. Elige otra." });
    expect((await getPropertyDetail(luis, id))?.linkable).toEqual([]);
  });

  it("al eliminar la cuenta se borran sus inmuebles y no los de los demás", async () => {
    await saveProperty(ana, null, input);
    await saveProperty(luis, null, input);
    await purgeUserData(ana);
    expect(await tables.properties.all(ana)).toEqual([]);
    expect(await tables.properties.all(luis)).toHaveLength(1);
  });
});
