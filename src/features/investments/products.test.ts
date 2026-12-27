import { describe, expect, it } from "vitest";
import { allocation, averagePrice, buildValueSeries, replayPosition, valuePosition, type CalcOp } from "./calc";
import { exerciseCents, fineOunces, grossGrams, isShort, openingSide, optionCashCents, paysIncome } from "./products";
import { ASSET_KINDS } from "./types";

let n = 0;
const op = (side: CalcOp["side"], date: string, units: number, unitPrice: number, cents: number): CalcOp => ({
  id: `op${++n}`, side, date, units, unitPrice, amountCents: cents, baseAmountCents: cents, currency: "EUR", fxRate: 1, feeCents: 0,
});
const worth = (state: ReturnType<typeof replayPosition>, price: number) => valuePosition(state, { price, fxToBase: 1, change24h: null }, "EUR");

describe("opción vendida", () => {
  // 2 contratos × 100 × 3 € = 600 € cobrados.
  const sold = [op("sell", "2026-01-10", 2, 300, 600_00)];

  it("es una obligación: su valor y su coste restan", () => {
    const state = replayPosition(sold, true);
    expect(state).toMatchObject({ units: -2, costBaseCents: -600_00, realizedCents: 0, withdrawnCents: 600_00, contributedCents: 0 });
    expect(averagePrice(state)).toBe(300);
    expect(worth(state, 300)).toMatchObject({ valueCents: -600_00, pnlCents: 0, pnlRatio: 0 });
  });

  it("se gana si la prima baja y se pierde si sube, sobre lo cobrado", () => {
    const state = replayPosition(sold, true);
    expect(worth(state, 100)).toMatchObject({ valueCents: -200_00, pnlCents: 400_00 });
    expect(worth(state, 100).pnlRatio).toBeCloseTo(2 / 3, 9);
    // Puede perder más de lo que cobró.
    expect(worth(state, 1_000)).toMatchObject({ valueCents: -2_000_00, pnlCents: -1_400_00 });
    expect(worth(state, 1_000).pnlRatio).toBeCloseTo(-7 / 3, 9);
  });

  it("si vence sin valor, la prima entera es ganancia; recomprada, la diferencia", () => {
    expect(replayPosition([...sold, op("buy", "2026-03-20", 2, 0, 0)], true)).toMatchObject({ units: 0, costBaseCents: 0, realizedCents: 600_00 });
    expect(replayPosition([...sold, op("buy", "2026-02-01", 2, 500, 1_000_00)], true)).toMatchObject({ units: 0, realizedCents: -400_00 });
    // Media posición recomprada: medio resultado y media obligación.
    const half = replayPosition([...sold, op("buy", "2026-02-01", 1, 100, 100_00)], true);
    expect(half).toMatchObject({ units: -1, costBaseCents: -300_00, realizedCents: 200_00 });
  });

  it("no se puede recomprar más de lo vendido, y una comprada va al derecho", () => {
    expect(() => replayPosition([...sold, op("buy", "2026-02-01", 3, 100, 300_00)], true)).toThrow();
    const long = replayPosition([op("buy", "2026-01-10", 2, 300, 600_00), op("sell", "2026-03-20", 2, 0, 0)], false);
    expect(long).toMatchObject({ units: 0, realizedCents: -600_00 });
  });

  it("en la gráfica resta, y en el reparto por tipo no aparece", () => {
    const prices = [{ date: "2026-01-10", price: 300 }, { date: "2026-02-10", price: 100 }];
    const series = buildValueSeries([{ ops: sold, prices, fx: null, fxNow: 1, baseCurrency: "EUR", short: true }], ["2026-01-09", "2026-01-10", "2026-02-10"]);
    expect(series.map((p) => [p.valueCents, p.investedCents])).toEqual([[0, 0], [-600_00, -600_00], [-200_00, -600_00]]);
    expect(allocation([-200_00, 1_000_00], String, String, (n) => n)).toEqual([{ id: "100000", label: "100000", valueCents: 1_000_00, ratio: 1 }]);
  });
});

describe("dinero de una opción", () => {
  it("la comisión encarece la compra y resta de la venta", () => {
    const base = { contracts: 2, multiplier: 100, premium: 3.5, feeCents: 150, currency: "USD" };
    expect(optionCashCents({ ...base, side: "buy" })).toBe(701_50);
    expect(optionCashCents({ ...base, side: "sell" })).toBe(698_50);
    expect(exerciseCents({ strike: 200, multiplier: 100 }, 2, "USD")).toBe(40_000_00);
  });

  it("sabe cómo se abre cada una", () => {
    const details = { kind: "option", underlying: "AAPL", type: "put", strike: 1, expiry: "2027-01-15", multiplier: 100 } as const;
    expect(openingSide({ ...details, position: "short" })).toBe("sell");
    expect(openingSide({ ...details, position: "long" })).toBe("buy");
    expect(openingSide(null)).toBe("buy");
    expect(isShort({ kind: "metal", metal: "gold", purity: 1 })).toBe(false);
  });
});

describe("metales", () => {
  it("pasa el peso bruto a onzas troy de metal puro, y vuelve", () => {
    expect(fineOunces(31.1034768, 1)).toBeCloseTo(1, 9);
    // Un krugerrand: 33,93 g a 916,7 milésimas llevan una onza de oro.
    expect(fineOunces(33.93, 0.9167)).toBeCloseTo(1, 3);
    expect(grossGrams(fineOunces(100, 0.9999), 0.9999)).toBeCloseTo(100, 6);
  });
});

it("solo pagan dividendos o intereses los tipos que pueden", () => {
  expect(ASSET_KINDS.filter(paysIncome).sort()).toEqual(["crowdfunding", "custom", "etf", "fixed", "fund", "stock"]);
});
