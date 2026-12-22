import { describe, expect, it } from "vitest";
import { PLAN_LIMITS, fitsHoldings, paidUntil, planPeriods } from "./rules";

const pay = (id: string, date: string) => ({ id, paymentIntent: null, amountCents: 499, paidAt: Date.parse(`${date}T12:00:00Z`) });

describe("lo que dura lo pagado", () => {
  it("son 12 meses, contando el día del pago", () => {
    expect(planPeriods([pay("a", "2027-01-15")])).toEqual([{ paymentId: "a", from: "2027-01-15", until: "2028-01-14" }]);
    expect(paidUntil([])).toBeNull();
  });

  it("renovar antes de tiempo no pierde días; renovar tarde empieza ese día", () => {
    expect(paidUntil([pay("a", "2027-01-15"), pay("b", "2028-01-05")])).toBe("2029-01-14");
    expect(paidUntil([pay("a", "2027-01-15"), pay("b", "2028-03-01")])).toBe("2029-02-28");
  });

  it("quitar un pago devuelto recoloca los demás", () => {
    expect(paidUntil([pay("b", "2028-01-05")])).toBe("2029-01-04");
  });
});

describe("wallets e inversiones", () => {
  const { free, investor } = PLAN_LIMITS;
  const one = { etf: 0, other: 1 };
  const oneEtf = { etf: 1, other: 0 };

  it("en gratis caben 10, sean lo que sean", () => {
    expect(fitsHoldings(free, { etf: 4, other: 5 }, one)).toBe(true);
    expect(fitsHoldings(free, { etf: 5, other: 5 }, oneEtf)).toBe(false);
  });

  it("en Investor caben 50 y 5 ETF más, en cualquier orden", () => {
    expect(fitsHoldings(investor, { etf: 0, other: 49 }, one)).toBe(true);
    expect(fitsHoldings(investor, { etf: 0, other: 50 }, one)).toBe(false);
    expect(fitsHoldings(investor, { etf: 4, other: 50 }, oneEtf)).toBe(true);
    expect(fitsHoldings(investor, { etf: 5, other: 50 }, oneEtf)).toBe(false);
    expect(fitsHoldings(investor, { etf: 20, other: 34 }, one)).toBe(true);
    expect(fitsHoldings(investor, { etf: 20, other: 35 }, one)).toBe(false);
  });
});
