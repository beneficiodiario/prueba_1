import { describe, expect, it } from "vitest";
import type { SplitEvent } from "@/server/market/types";
import { applySplits, buildValueSeries, replayOps, splitFactor, valuePosition, type CalcOp } from "./calc";

let seq = 0;
function op(p: Partial<CalcOp> & Pick<CalcOp, "side" | "date" | "units" | "unitPrice">): CalcOp {
  const amount = Math.round(p.units * p.unitPrice * 100);
  return { id: `s${++seq}`, amountCents: amount, currency: "USD", fxRate: 1, feeCents: 0, baseAmountCents: amount, recordedOn: p.date, ...p };
}

const NVDA: SplitEvent[] = [{ date: "2024-06-10", ratio: 10 }];

describe("splits: factor y ajuste de operaciones", () => {
  it("split directo posterior al registro: unidades × 10, precio ÷ 10, importe igual", () => {
    const [o] = applySplits([op({ side: "buy", date: "2024-01-02", units: 2, unitPrice: 480 })], NVDA);
    expect(o.units).toBe(20);
    expect(o.unitPrice).toBeCloseTo(48, 12);
    expect(o.amountCents).toBe(96_000);
  });

  it("contrasplit 1:10 (ratio 0,1)", () => {
    const [o] = applySplits([op({ side: "buy", date: "2024-01-02", units: 50, unitPrice: 2 })], [{ date: "2024-03-01", ratio: 0.1 }]);
    expect(o.units).toBe(5);
    expect(o.unitPrice).toBeCloseTo(20, 12);
  });

  it("varios splits se acumulan (AAPL 7:1 en 2014 y 4:1 en 2020 = 28)", () => {
    const splits = [
      { date: "2014-06-09", ratio: 7 },
      { date: "2020-08-31", ratio: 4 },
    ];
    expect(splitFactor(splits, { date: "2013-01-02", recordedOn: "2013-01-02" })).toBe(28);
    // Registrada en 2016: Yahoo ya ajustaba por el de 2014; solo falta el de 2020.
    expect(splitFactor(splits, { date: "2013-01-02", recordedOn: "2016-05-01" })).toBe(4);
  });

  it("un split anterior al registro se ignora (el precio usado ya venía ajustado)", () => {
    // Compra de 2023 dada de alta en 2025: units ya están en acciones post-split.
    const o = op({ side: "buy", date: "2023-01-03", units: 100, unitPrice: 14.3, recordedOn: "2025-01-15" });
    expect(applySplits([o], NVDA)[0]).toBe(o);
  });

  it("sin fecha de registro o sin splits no cambia nada (las propiedades con 0 splits siguen valiendo)", () => {
    const o = op({ side: "buy", date: "2024-01-02", units: 1, unitPrice: 1, recordedOn: undefined });
    expect(applySplits([o], NVDA)[0]).toBe(o);
    const ops = [op({ side: "buy", date: "2024-01-02", units: 1, unitPrice: 1 })];
    expect(applySplits(ops, [])).toBe(ops);
  });

  it("es idempotente: aplicarlo dos veces no multiplica dos veces", () => {
    const ops = [op({ side: "buy", date: "2024-01-02", units: 2, unitPrice: 480 })];
    const once = applySplits(ops, NVDA);
    expect(applySplits(once, NVDA)).toEqual(once);
  });

  it("split entre dos compras: la primera se ajusta, la segunda (posterior) no", () => {
    const a = op({ side: "buy", date: "2024-05-01", units: 1, unitPrice: 900 });
    const b = op({ side: "buy", date: "2024-07-01", units: 10, unitPrice: 120 });
    const s = replayOps(applySplits([a, b], NVDA));
    expect(s.units).toBe(20);
    expect(s.costQuote).toBeCloseTo(900 + 1200, 9);
    expect(s.costQuote / s.units).toBeCloseTo(105, 9);
  });

  it("venta tras el split de las acciones nuevas: válida con el ajuste, imposible sin él", () => {
    const buy = op({ side: "buy", date: "2024-05-01", units: 1, unitPrice: 900 });
    const sell = op({ side: "sell", date: "2024-07-01", units: 10, unitPrice: 120 });
    expect(() => replayOps([buy, sell])).toThrow(/No puedes vender/);
    const s = replayOps(applySplits([buy, sell], NVDA));
    expect(s.units).toBe(0);
    expect(s.realizedCents).toBe(120_000 - 90_000);
  });

  it("el valor es continuo a través del split (precio de hoy ya ajustado)", () => {
    const buy = op({ side: "buy", date: "2024-05-01", units: 1, unitPrice: 900 });
    const state = replayOps(applySplits([buy], NVDA));
    // Antes del split: 1 acción × 1.200 $; después: 10 × 120 $.
    expect(valuePosition(state, { price: 120, fxToBase: 1, change24h: null }, "USD").valueCents).toBe(120_000);
    // Serie con precios ajustados (como los da Yahoo): sin escalón en la fecha del split.
    const pts = buildValueSeries(
      [{ ops: applySplits([buy], NVDA), prices: [{ date: "2024-06-07", price: 120 }, { date: "2024-06-10", price: 121 }], fx: null, fxNow: 1, baseCurrency: "USD" }],
      ["2024-06-07", "2024-06-10"],
    );
    expect(pts.map((p) => p.valueCents)).toEqual([120_000, 121_000]);
  });
});
