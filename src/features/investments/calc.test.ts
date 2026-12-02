import { describe, expect, it } from "vitest";
import {
  allocation,
  amountFromUnits,
  applyOp,
  averagePrice,
  buildValueSeries,
  emptyPosition,
  InvestmentCalcError,
  invertSeries,
  portfolioTotals,
  replayOps,
  roundUnits,
  sampleDates,
  sortOps,
  unitsFromAmount,
  valuePosition,
  type CalcOp,
} from "./calc";

let seq = 0;
function op(p: Partial<CalcOp> & Pick<CalcOp, "side" | "date" | "units" | "baseAmountCents">): CalcOp {
  return {
    id: `op${++seq}`,
    amountCents: p.baseAmountCents,
    currency: "EUR",
    unitPrice: 1,
    fxRate: 1,
    feeCents: 0,
    ...p,
  };
}

describe("ejemplo del cliente: 100 € en Bitcoin", () => {
  it("100 € a 45.000 $ con EUR/USD 1,08 → 0,0024 BTC; a 50.000 $ valen 111,11 € (+11,11 %)", () => {
    const units = unitsFromAmount({ side: "buy", amountCents: 10_000, currency: "EUR", unitPrice: 45_000, fxRate: 1.08 });
    expect(units).toBeCloseTo(0.0024, 12);

    const state = replayOps([op({ side: "buy", date: "2026-12-01", units, unitPrice: 45_000, fxRate: 1.08, baseAmountCents: 10_000 })]);
    // fx(quote→base) = EUR por 1 USD = 1 / 1,08
    const v = valuePosition(state, { price: 50_000, fxToBase: 1 / 1.08, change24h: null }, "EUR");
    expect(v.valueCents).toBe(11_111);
    expect(v.pnlCents).toBe(1_111);
    expect(v.pnlRatio).toBeCloseTo(0.1111, 4);
  });

  it("efecto divisa: mismo precio de BTC, pero el euro se aprecia", () => {
    const units = unitsFromAmount({ side: "buy", amountCents: 10_000, currency: "EUR", unitPrice: 45_000, fxRate: 1.08 });
    const state = replayOps([op({ side: "buy", date: "2026-01-01", units, unitPrice: 45_000, fxRate: 1.08, baseAmountCents: 10_000 })]);
    // EUR/USD sube a 1,20: los mismos 108 $ valen menos euros.
    const v = valuePosition(state, { price: 45_000, fxToBase: 1 / 1.2, change24h: null }, "EUR");
    expect(v.valueCents).toBe(9_000);
    expect(v.pnlRatio).toBeCloseTo(-0.1, 6);
    // Y si el euro se deprecia a 1,00 se gana sin que BTC se mueva.
    expect(valuePosition(state, { price: 45_000, fxToBase: 1, change24h: null }, "EUR").valueCents).toBe(10_800);
  });
});

describe("unidades e importes", () => {
  it("descuenta la comisión de la compra", () => {
    // 100 € − 1 € de comisión = 99 € → 99 / 50 = 1,98 unidades
    expect(unitsFromAmount({ side: "buy", amountCents: 10_000, feeCents: 100, currency: "EUR", unitPrice: 50, fxRate: 1 })).toBeCloseTo(1.98, 12);
  });

  it("en una venta, la comisión se suma a lo vendido", () => {
    // Recibo 99 € netos y pago 1 €: he vendido 100 € → 2 unidades a 50 €
    expect(unitsFromAmount({ side: "sell", amountCents: 9_900, feeCents: 100, currency: "EUR", unitPrice: 50, fxRate: 1 })).toBeCloseTo(2, 12);
  });

  it("calcula el importe a partir de unidades (y es la inversa)", () => {
    const amount = amountFromUnits({ side: "buy", units: 0.0024, currency: "EUR", unitPrice: 45_000, fxRate: 1.08 });
    expect(amount).toBe(10_000);
    expect(amountFromUnits({ side: "buy", units: 2, feeCents: 150, currency: "EUR", unitPrice: 50, fxRate: 1 })).toBe(10_150);
    expect(amountFromUnits({ side: "sell", units: 2, feeCents: 150, currency: "EUR", unitPrice: 50, fxRate: 1 })).toBe(9_850);
  });

  it("monedas sin decimales (JPY)", () => {
    // 10.000 ¥ (minor = unidad) a 1 $ con 1 JPY = 0,0067 USD → 67 unidades
    expect(unitsFromAmount({ side: "buy", amountCents: 10_000, currency: "JPY", unitPrice: 1, fxRate: 0.0067 })).toBeCloseTo(67, 9);
  });

  it("rechaza importes, precios, tipos y comisiones no válidos", () => {
    const base = { side: "buy" as const, currency: "EUR", unitPrice: 10, fxRate: 1 };
    expect(() => unitsFromAmount({ ...base, amountCents: 0 })).toThrow(InvestmentCalcError);
    expect(() => unitsFromAmount({ ...base, amountCents: -100 })).toThrow(/mayor que cero/);
    expect(() => unitsFromAmount({ ...base, amountCents: 100, unitPrice: 0 })).toThrow(/precio/);
    expect(() => unitsFromAmount({ ...base, amountCents: 100, fxRate: Number.NaN })).toThrow(/cambio/);
    expect(() => unitsFromAmount({ ...base, amountCents: 100, feeCents: -1 })).toThrow(/negativa/);
    expect(() => unitsFromAmount({ ...base, amountCents: 100, feeCents: 100 })).toThrow(/comisión/);
    expect(() => amountFromUnits({ ...base, units: 0 })).toThrow(/unidades/);
    expect(() => amountFromUnits({ ...base, side: "sell", units: 1, feeCents: 5_000 })).toThrow(/comisión/);
  });

  it("redondea ruido de coma flotante", () => {
    expect(roundUnits(0.1 + 0.2)).toBe(0.3);
    expect(roundUnits(0)).toBe(0);
    expect(roundUnits(Number.NaN)).toBe(0);
  });
});

describe("posición por coste medio", () => {
  it("varias compras acumulan unidades y coste; precio medio ponderado", () => {
    const s = replayOps([
      op({ side: "buy", date: "2026-01-01", units: 1, unitPrice: 100, baseAmountCents: 10_000 }),
      op({ side: "buy", date: "2026-02-01", units: 3, unitPrice: 200, baseAmountCents: 60_000 }),
    ]);
    expect(s.units).toBe(4);
    expect(s.costBaseCents).toBe(70_000);
    expect(averagePrice(s)).toBe(175);
    expect(s.firstDate).toBe("2026-01-01");
  });

  it("venta parcial: realiza P&L con el coste medio y reduce el coste proporcionalmente", () => {
    const s = replayOps([
      op({ side: "buy", date: "2026-01-01", units: 2, unitPrice: 100, baseAmountCents: 20_000 }),
      op({ side: "buy", date: "2026-01-10", units: 2, unitPrice: 200, baseAmountCents: 40_000 }),
      // coste medio 150 €/u; vendo 1 u por 250 € → +100 € realizados
      op({ side: "sell", date: "2026-02-01", units: 1, unitPrice: 250, baseAmountCents: 25_000 }),
    ]);
    expect(s.units).toBe(3);
    expect(s.costBaseCents).toBe(45_000);
    expect(s.realizedCents).toBe(10_000);
    expect(averagePrice(s)).toBeCloseTo(150, 9);
    expect(s.withdrawnCents).toBe(25_000);
    expect(s.contributedCents).toBe(60_000);
  });

  it("venta total deja la posición a cero sin residuos", () => {
    const s = replayOps([
      op({ side: "buy", date: "2026-01-01", units: 0.1 + 0.2, baseAmountCents: 3_333 }),
      op({ side: "sell", date: "2026-03-01", units: 0.3, baseAmountCents: 2_000 }),
    ]);
    expect(s.units).toBe(0);
    expect(s.costBaseCents).toBe(0);
    expect(s.realizedCents).toBe(-1_333);
    expect(averagePrice(s)).toBeNull();
  });

  it("rechaza vender más de lo que se tiene, con un mensaje claro", () => {
    const ops = [
      op({ side: "buy", date: "2026-01-01", units: 1, baseAmountCents: 1_000 }),
      op({ side: "sell", date: "2026-02-01", units: 1.5, baseAmountCents: 1_000 }),
    ];
    expect(() => replayOps(ops)).toThrow(/No puedes vender 1,5 unidades el 2026-02-01: en esa fecha solo tenías 1/);
  });

  it("rechaza una venta anterior a la compra aunque el total cuadre", () => {
    expect(() =>
      replayOps([
        op({ side: "sell", date: "2026-01-01", units: 1, baseAmountCents: 1_000 }),
        op({ side: "buy", date: "2026-02-01", units: 1, baseAmountCents: 1_000 }),
      ]),
    ).toThrow(InvestmentCalcError);
  });

  it("el mismo día, la compra va antes que la venta", () => {
    const sell = op({ side: "sell", date: "2026-01-01", units: 1, baseAmountCents: 1_200 });
    const buy = op({ side: "buy", date: "2026-01-01", units: 1, baseAmountCents: 1_000 });
    expect(sortOps([sell, buy]).map((o) => o.side)).toEqual(["buy", "sell"]);
    expect(replayOps([sell, buy]).realizedCents).toBe(200);
  });

  it("no acepta unidades cero o negativas", () => {
    expect(() => applyOp(emptyPosition(), { side: "buy", date: "2026-01-01", units: 0, unitPrice: 1, baseAmountCents: 1 })).toThrow();
    expect(() => applyOp(emptyPosition(), { side: "buy", date: "2026-01-01", units: -1, unitPrice: 1, baseAmountCents: 1 })).toThrow();
  });
});

describe("valoración", () => {
  const state = replayOps([op({ side: "buy", date: "2026-01-01", units: 2, unitPrice: 100, baseAmountCents: 20_000 })]);

  it("variación del día en dinero a partir del % 24 h", () => {
    // 2 × 110 = 220 €; ayer 200 € → +20 €
    const v = valuePosition(state, { price: 110, fxToBase: 1, change24h: 0.1 }, "EUR");
    expect(v.valueCents).toBe(22_000);
    expect(v.dayChangeCents).toBe(2_000);
  });

  it("sin precio se valora al coste y no inventa la variación", () => {
    const v = valuePosition(state, { price: null, fxToBase: 1, change24h: 0.1 }, "EUR");
    expect(v).toEqual({ valueCents: 20_000, pnlCents: 0, pnlRatio: 0, dayChangeCents: null });
    expect(valuePosition(state, { price: 100, fxToBase: null, change24h: null }, "EUR").pnlCents).toBe(0);
  });

  it("posición cerrada vale cero y su ratio es null", () => {
    const closed = replayOps([
      op({ side: "buy", date: "2026-01-01", units: 1, baseAmountCents: 1_000 }),
      op({ side: "sell", date: "2026-01-02", units: 1, baseAmountCents: 1_500 }),
    ]);
    const v = valuePosition(closed, { price: 20, fxToBase: 1, change24h: 0 }, "EUR");
    expect(v.valueCents).toBe(0);
    expect(v.pnlRatio).toBeNull();
  });

  it("redondea al céntimo", () => {
    const s = replayOps([op({ side: "buy", date: "2026-01-01", units: 1 / 3, baseAmountCents: 1_000 })]);
    expect(valuePosition(s, { price: 30.005, fxToBase: 1, change24h: null }, "EUR").valueCents).toBe(1_000);
  });
});

describe("totales y reparto", () => {
  it("suma valor, coste, P&L y variación del día", () => {
    const t = portfolioTotals([
      { valueCents: 11_000, costBaseCents: 10_000, realizedCents: 0, dayChangeCents: 500 },
      { valueCents: 4_000, costBaseCents: 5_000, realizedCents: 300, dayChangeCents: null },
    ]);
    expect(t.valueCents).toBe(15_000);
    expect(t.investedCents).toBe(15_000);
    expect(t.pnlCents).toBe(0);
    expect(t.pnlRatio).toBe(0);
    expect(t.realizedCents).toBe(300);
    expect(t.dayChangeCents).toBe(500);
    expect(t.dayChangeRatio).toBeCloseTo(500 / 14_500, 9);
  });

  it("cartera vacía", () => {
    expect(portfolioTotals([])).toMatchObject({ valueCents: 0, pnlRatio: null, dayChangeCents: null });
  });

  it("reparto por activo y por tipo, ordenado y sin valores nulos", () => {
    const items = [
      { id: "a", kind: "crypto", v: 300 },
      { id: "b", kind: "etf", v: 600 },
      { id: "c", kind: "crypto", v: 100 },
      { id: "d", kind: "stock", v: 0 },
    ];
    const byKind = allocation(items, (i) => i.kind, (i) => i.kind, (i) => i.v);
    expect(byKind.map((s) => [s.id, s.valueCents, s.ratio])).toEqual([
      ["etf", 600, 0.6],
      ["crypto", 400, 0.4],
    ]);
  });
});

describe("serie de valor", () => {
  it("muestrea como máximo 180 fechas incluyendo extremos", () => {
    const d = sampleDates("2020-01-01", "2026-12-01", 180);
    expect(d.length).toBeLessThanOrEqual(180);
    expect(d[0]).toBe("2020-01-01");
    expect(d.at(-1)).toBe("2026-12-01");
    expect(sampleDates("2026-12-01", "2026-12-05")).toEqual(["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05"]);
    expect(sampleDates("2026-12-05", "2026-12-01")).toEqual(["2026-12-01"]);
  });

  it("reproduce unidades por fecha × precio de ese día × fx de ese día", () => {
    const ops = [
      op({ side: "buy", date: "2026-01-02", units: 1, unitPrice: 100, baseAmountCents: 10_000 }),
      op({ side: "buy", date: "2026-01-04", units: 1, unitPrice: 120, baseAmountCents: 12_000 }),
      op({ side: "sell", date: "2026-01-05", units: 2, unitPrice: 130, baseAmountCents: 26_000 }),
    ];
    const prices = [
      { date: "2026-01-01", price: 90 },
      { date: "2026-01-02", price: 100 },
      // el 3 es festivo: se usa el precio del 2
      { date: "2026-01-04", price: 120 },
      { date: "2026-01-05", price: 130 },
    ];
    const fx = [
      { date: "2026-01-01", price: 1 },
      { date: "2026-01-04", price: 0.5 },
    ];
    const pts = buildValueSeries(
      [{ ops, prices, fx, fxNow: 0.5, baseCurrency: "EUR" }],
      ["2026-01-01", "2026-01-02", "2026-01-03", "2026-01-04", "2026-01-05"],
    );
    expect(pts.map((p) => p.valueCents)).toEqual([0, 10_000, 10_000, 12_000, 0]);
    expect(pts.map((p) => p.investedCents)).toEqual([0, 10_000, 10_000, 22_000, 0]);
  });

  it("suma varias posiciones y usa el precio de la operación si la serie empieza después", () => {
    const a = { ops: [op({ side: "buy", date: "2026-01-01", units: 1, unitPrice: 50, baseAmountCents: 5_000 })], prices: [{ date: "2026-01-03", price: 60 }], fx: null, fxNow: 1, baseCurrency: "EUR" };
    const b = { ops: [op({ side: "buy", date: "2026-01-02", units: 10, unitPrice: 1, baseAmountCents: 1_000 })], prices: [{ date: "2026-01-01", price: 1 }], fx: null, fxNow: 2, baseCurrency: "EUR" };
    const pts = buildValueSeries([a, b], ["2026-01-01", "2026-01-02", "2026-01-03"]);
    expect(pts.map((p) => p.valueCents)).toEqual([5_000, 5_000 + 2_000, 6_000 + 2_000]);
  });

  it("invierte series de cambio", () => {
    expect(invertSeries([{ date: "2026-01-01", price: 2 }, { date: "2026-01-02", price: 0 }])).toEqual([{ date: "2026-01-01", price: 0.5 }]);
  });
});
