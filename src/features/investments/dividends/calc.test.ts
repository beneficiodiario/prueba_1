import { describe, expect, it } from "vitest";
import { convertParts, incomeByAsset, incomeTotals, incomeYears, netCentsOf, totalReturn, type PaymentView } from "./calc";

const payment = (over: Partial<PaymentView>): PaymentView => ({
  id: "p", assetId: "a", type: "dividend", date: "2026-05-01", grossCents: 100_00, originTaxCents: 15_00, spainTaxCents: 16_15, currency: "EUR",
  netCents: 68_85, accountId: null, receivedCents: null, note: null, base: { grossCents: 100_00, originTaxCents: 15_00, spainTaxCents: 16_15, netCents: 68_85 }, ...over,
});

describe("cobros", () => {
  it("el neto quita las dos retenciones", () => {
    expect(netCentsOf({ grossCents: 100_00, originTaxCents: 15_00, spainTaxCents: 16_15 })).toBe(68_85);
  });

  it("en otra moneda las partes siguen cuadrando, sin céntimos sueltos", () => {
    const parts = convertParts({ grossCents: 33_33, originTaxCents: 5_01, spainTaxCents: 5_39, currency: "USD" }, 0.8573, "EUR");
    expect(parts.netCents).toBe(parts.grossCents - parts.originTaxCents - parts.spainTaxCents);
    // Las monedas sin decimales también: 10.000 ¥ a 0,006 son 60 €.
    expect(convertParts({ grossCents: 10_000, originTaxCents: 0, spainTaxCents: 0, currency: "JPY" }, 0.006, "EUR").grossCents).toBe(60_00);
  });

  it("suma por año y por activo, y dice lo que no se ha podido convertir", () => {
    const list = [payment({}), payment({ assetId: "b", date: "2025-02-01" }), payment({ assetId: "b" }), payment({ base: null })];
    expect(incomeTotals(list)).toEqual({ grossCents: 300_00, originTaxCents: 45_00, spainTaxCents: 48_45, netCents: 206_55, missing: 1 });
    expect(incomeYears(list)).toEqual(["2026", "2025"]);
    expect(incomeByAsset(list).map((g) => [g.assetId, g.count, g.totals.netCents])).toEqual([["b", 2, 137_70], ["a", 2, 68_85]]);
  });

  it("la rentabilidad total suma lo cobrado una vez, sobre todo lo puesto", () => {
    // Puso 1.000, vendió la mitad ganando 50, lo que queda sube 25 y ha cobrado 30 netos.
    expect(totalReturn({ pnlCents: 25_00, realizedCents: 50_00, openedCents: 1_000_00 }, 30_00)).toEqual({ cents: 105_00, ratio: 0.105 });
    expect(totalReturn({ pnlCents: 0, realizedCents: 0, openedCents: 0 }, 5_00).ratio).toBeNull();
  });
});
