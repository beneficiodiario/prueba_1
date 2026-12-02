import { describe, expect, it } from "vitest";
import { formatUnits } from "@/lib/money";
import {
  buildValueSeries,
  InvestmentCalcError,
  isNotFutureDate,
  portfolioTotals,
  replayOps,
  unitsFromAmount,
  valuePosition,
  type CalcOp,
} from "./calc";

/** PRNG determinista (mulberry32) para que un fallo sea reproducible. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Referencia independiente y directa del coste medio: lleva el coste sin redondear
 * (número real) y solo redondea al comparar.
 */
function reference(ops: { side: "buy" | "sell"; units: number; base: number }[]) {
  let units = 0;
  let cost = 0;
  let realized = 0;
  for (const o of ops) {
    if (o.side === "buy") {
      units += o.units;
      cost += o.base;
    } else {
      const avg = cost / units;
      const out = Math.min(o.units, units) * avg;
      realized += o.base - out;
      cost -= out;
      units -= Math.min(o.units, units);
    }
  }
  return { units, cost, realized };
}

function day(i: number) {
  return new Date(Date.UTC(2024, 0, 1) + i * 86_400_000).toISOString().slice(0, 10);
}

function randomSequence(seed: number, n: number) {
  const r = rng(seed);
  const ops: CalcOp[] = [];
  const ref: { side: "buy" | "sell"; units: number; base: number }[] = [];
  let held = 0;
  for (let i = 0; i < n; i++) {
    const price = 0.0001 + r() * 70_000;
    const wantSell = held > 0 && r() < 0.35;
    let side: "buy" | "sell" = wantSell ? "sell" : "buy";
    let units: number;
    if (side === "sell") {
      // A veces se vende todo (cifra exacta), a veces una parte.
      units = r() < 0.2 ? held : held * (0.01 + r() * 0.9);
    } else {
      units = unitsFromAmount({ side: "buy", amountCents: 100 + Math.floor(r() * 5_000_000), feeCents: 0, currency: "EUR", unitPrice: price, fxRate: 0.9 + r() * 0.3 });
    }
    if (!(units > 0)) {
      side = "buy";
      units = 1;
    }
    const base = Math.max(1, Math.round(units * price * 100));
    ops.push({ id: `p${i}`, side, date: day(i), amountCents: base, currency: "EUR", units, unitPrice: price, fxRate: 1, feeCents: 0, baseAmountCents: base });
    ref.push({ side, units, base });
    held = side === "buy" ? held + units : Math.max(0, held - units);
  }
  return { ops, ref };
}

describe("propiedades del coste medio (secuencias aleatorias vs referencia)", () => {
  it("200 secuencias de hasta 300 operaciones: unidades, coste y realizado cuadran", () => {
    for (let seed = 1; seed <= 200; seed++) {
      const { ops, ref } = randomSequence(seed, 20 + (seed % 281));
      const s = replayOps(ops);
      const e = reference(ref);
      const nOps = ops.length;
      // Unidades: error relativo de coma flotante acotado.
      expect(Math.abs(s.units - e.units), `seed ${seed}`).toBeLessThanOrEqual(Math.max(1e-9, Math.abs(e.units) * 1e-9));
      // Coste y realizado: como mucho medio céntimo de redondeo por venta.
      expect(Math.abs(s.costBaseCents - e.cost), `seed ${seed}`).toBeLessThanOrEqual(nOps);
      expect(Math.abs(s.realizedCents - e.realized), `seed ${seed}`).toBeLessThanOrEqual(nOps);
      // Identidad contable exacta en enteros: coste vivo = aportado − retirado + realizado.
      expect(s.costBaseCents).toBe(s.contributedCents - s.withdrawnCents + s.realizedCents);
      expect(s.units).toBeGreaterThanOrEqual(0);
      expect(s.costBaseCents).toBeGreaterThanOrEqual(0);
      if (s.units === 0) expect(s.costBaseCents).toBe(0);
      expect(Number.isInteger(s.costBaseCents) && Number.isInteger(s.realizedCents)).toBe(true);
    }
  });

  it("vender todo y volver a comprar: el precio medio parte de cero", () => {
    const s = replayOps([
      { id: "1", side: "buy", date: "2024-01-01", amountCents: 10_000, currency: "EUR", units: 1, unitPrice: 100, fxRate: 1, feeCents: 0, baseAmountCents: 10_000 },
      { id: "2", side: "sell", date: "2024-02-01", amountCents: 30_000, currency: "EUR", units: 1, unitPrice: 300, fxRate: 1, feeCents: 0, baseAmountCents: 30_000 },
      { id: "3", side: "buy", date: "2024-03-01", amountCents: 5_000, currency: "EUR", units: 1, unitPrice: 50, fxRate: 1, feeCents: 0, baseAmountCents: 5_000 },
    ]);
    expect(s).toMatchObject({ units: 1, costBaseCents: 5_000, costQuote: 50, realizedCents: 20_000 });
  });

  it("vender la cifra que se ve (redondeada a 8 decimales) cierra la posición en vez de fallar", () => {
    // Unidades con 12 cifras significativas (como las que salen de importe / precio).
    const buys = [0.041152263041, 0.041152263041, 0.041152263041].map((units, i) => ({
      id: `b${i}`, side: "buy" as const, date: day(i), amountCents: 3_333, currency: "EUR", units, unitPrice: 27_000, fxRate: 1, feeCents: 0, baseAmountCents: 3_333,
    }));
    const held = replayOps(buys).units;
    const shown = Number(formatUnits(held).replace(/\./g, "").replace(",", "."));
    expect(shown).toBeGreaterThan(held); // se redondea hacia arriba
    const s = replayOps([...buys, { id: "s", side: "sell", date: day(5), amountCents: 12_000, currency: "EUR", units: shown, unitPrice: 30_000, fxRate: 1, feeCents: 0, baseAmountCents: 12_000 }]);
    expect(s.units).toBe(0);
    expect(s.costBaseCents).toBe(0);
    expect(s.realizedCents).toBe(12_000 - 9_999);
  });

  it("vender la cifra mostrada redondeada hacia abajo no deja polvo invisible", () => {
    const s = replayOps([
      { id: "b", side: "buy", date: "2024-01-01", amountCents: 1_000, currency: "EUR", units: 0.123456781, unitPrice: 1, fxRate: 1, feeCents: 0, baseAmountCents: 1_000 },
      { id: "s", side: "sell", date: "2024-01-02", amountCents: 1_000, currency: "EUR", units: 0.12345678, unitPrice: 1, fxRate: 1, feeCents: 0, baseAmountCents: 1_000 },
    ]);
    expect(s.units).toBe(0);
  });

  it("sigue rechazando ventas que exceden lo que hay más allá del redondeo, y vender sin tener nada", () => {
    const buy: CalcOp = { id: "b", side: "buy", date: "2024-01-01", amountCents: 1_000, currency: "EUR", units: 0.5, unitPrice: 1, fxRate: 1, feeCents: 0, baseAmountCents: 1_000 };
    expect(() => replayOps([buy, { ...buy, id: "s", side: "sell", units: 0.50000002 }])).toThrow(InvestmentCalcError);
    expect(() =>
      replayOps([buy, { ...buy, id: "s1", side: "sell", date: "2024-01-02", units: 0.5 }, { ...buy, id: "s2", side: "sell", date: "2024-01-03", units: 0.000000001 }]),
    ).toThrow(/solo tenías 0/);
  });

  it("los pesos suman 1 y el P&L total cuadra con las posiciones", () => {
    const r = rng(7);
    const items = Array.from({ length: 25 }, () => ({ valueCents: Math.floor(r() * 1e7), costBaseCents: Math.floor(r() * 1e7), realizedCents: 0, dayChangeCents: null }));
    const t = portfolioTotals(items);
    const weights = items.map((i) => i.valueCents / t.valueCents);
    expect(weights.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 12);
    expect(t.pnlCents).toBe(items.reduce((a, i) => a + i.valueCents - i.costBaseCents, 0));
  });
});

describe("activos manuales y fechas", () => {
  it("un valor manual de 0 es una pérdida total, no 'sin precio' (antes se valoraba al coste)", () => {
    const s = replayOps([{ id: "1", side: "buy", date: "2024-01-01", amountCents: 50_000, currency: "EUR", units: 1, unitPrice: 500, fxRate: 1, feeCents: 0, baseAmountCents: 50_000 }]);
    expect(valuePosition(s, { price: 0, fxToBase: 1, change24h: null }, "EUR")).toEqual({ valueCents: 0, pnlCents: -50_000, pnlRatio: -1, dayChangeCents: null });
    expect(valuePosition(s, { price: null, fxToBase: 1, change24h: null }, "EUR").valueCents).toBe(50_000);
    expect(valuePosition(s, { price: Number.NaN, fxToBase: 1, change24h: null }, "EUR").valueCents).toBe(50_000);
  });

  it("la serie usa el precio 0 del activo manual", () => {
    const op: CalcOp = { id: "1", side: "buy", date: "2024-01-01", amountCents: 50_000, currency: "EUR", units: 1, unitPrice: 500, fxRate: 1, feeCents: 0, baseAmountCents: 50_000 };
    const pts = buildValueSeries(
      [{ ops: [op], prices: [{ date: "2024-01-01", price: 500 }, { date: "2024-01-03", price: 0 }], fx: null, fxNow: 1, baseCurrency: "EUR" }],
      ["2024-01-01", "2024-01-02", "2024-01-03"],
    );
    expect(pts.map((p) => p.valueCents)).toEqual([50_000, 50_000, 0]);
  });

  it("'no futura' admite el día siguiente al del servidor (usuario en UTC+1/+2) pero no más", () => {
    expect(isNotFutureDate("2026-12-02", "2026-12-01")).toBe(true);
    expect(isNotFutureDate("2026-12-01", "2026-12-01")).toBe(true);
    expect(isNotFutureDate("2026-12-03", "2026-12-01")).toBe(false);
    expect(isNotFutureDate("2027-01-01", "2026-12-31")).toBe(true);
  });
});
