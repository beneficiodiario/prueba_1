import { describe, expect, it } from "vitest";
import type { Asset, AssetDetails, DividendPayment, InvestmentOp } from "@/lib/db/schema";
import { scheduledEvents } from "./schedule";

const asset = (id: string, details: AssetDetails | null, name = id): Asset => ({
  id, userId: "u", kind: details?.kind ?? "stock", provider: "manual", providerId: id, symbol: "", name, quoteCurrency: "EUR", manualPrice: 1, logoUrl: null, details, createdAt: 1,
});
const op = (assetId: string, side: "buy" | "sell", date: string, units: number): InvestmentOp => ({
  id: `${assetId}-${date}-${side}`, userId: "u", assetId, side, date, amountCents: units * 100, currency: "EUR", units, unitPrice: 1, fxRate: 1, feeCents: 0, baseCurrency: "EUR", baseAmountCents: units * 100, note: null, createdAt: 1,
});
const paid = (assetId: string, date: string): DividendPayment => ({
  id: date, userId: "u", assetId, type: "interest", date, grossCents: 1, originTaxCents: 0, spainTaxCents: 0, currency: "EUR", baseCurrency: "EUR", baseRate: 1, accountId: null, transactionId: null, receivedCents: null, note: null, createdAt: 1, updatedAt: 1,
});
const bond = { kind: "fixed", type: "bond", annualRate: 0.04, maturityDate: "2027-12-15", payout: "half" } as const;
const YEAR = { from: "2027-01-01", to: "2027-12-31" };
const brief = (events: ReturnType<typeof scheduledEvents>) => events.map((e) => [e.date, e.type, e.amountCents]);

describe("vencimientos y cobros previstos", () => {
  it("un bono paga sus cupones contando hacia atrás desde el vencimiento, y devuelve el nominal", () => {
    const events = scheduledEvents({ assets: [asset("bono", bond, "Bono del Estado")], ops: [op("bono", "buy", "2026-12-15", 10_000)], payments: [] }, YEAR);
    expect(brief(events)).toEqual([["2027-06-15", "interest", 200_00], ["2027-12-15", "interest", 200_00], ["2027-12-15", "maturity", 10_000_00]]);
    expect(events.map((e) => e.text)).toEqual(["Intereses de Bono del Estado", "Intereses de Bono del Estado", "Vence Bono del Estado"]);
    expect(scheduledEvents({ assets: [asset("bono", bond, "Gilt")], ops: [op("bono", "buy", "2026-12-15", 10_000)], payments: [] }, { ...YEAR, lang: "en" }).map((e) => e.text)).toContain("Gilt matures");
  });

  it("no repite el interés que ya se ha apuntado, aunque llegara unos días tarde", () => {
    const events = scheduledEvents({ assets: [asset("bono", bond)], ops: [op("bono", "buy", "2026-12-15", 10_000)], payments: [paid("bono", "2027-06-18"), paid("otro", "2027-12-15")] }, YEAR);
    expect(brief(events)).toEqual([["2027-12-15", "interest", 200_00], ["2027-12-15", "maturity", 10_000_00]]);
  });

  it("un depósito al vencimiento paga por los días que ha estado el dinero", () => {
    const deposit = { kind: "fixed", type: "deposit", annualRate: 0.0365, maturityDate: "2027-04-11", payout: "maturity" } as const;
    // 1.000 € durante 100 días y otros 1.000 € los últimos 50, al 3,65 %.
    const events = scheduledEvents({ assets: [asset("d", deposit)], ops: [op("d", "buy", "2027-01-01", 1_000), op("d", "buy", "2027-02-20", 1_000)], payments: [] }, YEAR);
    expect(brief(events)).toEqual([["2027-04-11", "interest", 15_00], ["2027-04-11", "maturity", 2_000_00]]);
  });

  it("lo impagado no se espera; con retraso, sí", () => {
    const loan = { kind: "crowdfunding", type: "loan", platform: null, annualRate: 0.12, maturityDate: "2027-03-01", payout: "month" } as const;
    const run = (status: "late" | "default") => scheduledEvents({ assets: [asset("p", { ...loan, status })], ops: [op("p", "buy", "2026-12-01", 1_200)], payments: [] }, { from: "2027-02-01", to: "2027-03-31" });
    expect(run("default")).toEqual([]);
    expect(brief(run("late"))).toEqual([["2027-02-01", "interest", 12_00], ["2027-03-01", "interest", 12_00], ["2027-03-01", "maturity", 1_200_00]]);
  });

  it("sin vencimiento cuenta desde el principio; sin interés, solo el vencimiento; y lo cerrado, nada", () => {
    const open = { kind: "fixed", type: "deposit", annualRate: 0.012, maturityDate: null, payout: "quarter" } as const;
    expect(brief(scheduledEvents({ assets: [asset("d", open)], ops: [op("d", "buy", "2026-10-31", 1_000)], payments: [] }, { from: "2027-01-01", to: "2027-06-30" }))).toEqual([
      ["2027-01-31", "interest", 3_00],
      ["2027-04-30", "interest", 3_00],
    ]);
    const bill = { kind: "fixed", type: "bill", annualRate: null, maturityDate: "2027-05-07", payout: "maturity" } as const;
    expect(brief(scheduledEvents({ assets: [asset("l", bill)], ops: [op("l", "buy", "2026-11-07", 1_000)], payments: [] }, YEAR))).toEqual([["2027-05-07", "maturity", 1_000_00]]);
    expect(scheduledEvents({ assets: [asset("l", bill)], ops: [op("l", "buy", "2026-11-07", 1_000), op("l", "sell", "2027-01-02", 1_000)], payments: [] }, YEAR)).toEqual([]);
  });

  it("avisa de cuándo vence una opción, comprada o vendida, sin inventarse un importe", () => {
    const option = (position: "long" | "short"): AssetDetails => ({ kind: "option", underlying: "AAPL", type: "call", position, strike: 200, expiry: "2027-01-15", multiplier: 100 });
    const events = scheduledEvents(
      { assets: [asset("s", option("short"), "AAPL call 200"), asset("l", option("long"), "AAPL call 200")], ops: [op("s", "sell", "2026-12-01", 2), op("l", "buy", "2026-12-01", 1), op("l", "sell", "2026-12-02", 1)], payments: [] },
      YEAR,
    );
    expect(events).toEqual([{ assetId: "s", date: "2027-01-15", text: "Vence AAPL call 200 (2 vendidas)", amountCents: null, currency: "EUR", type: "expiry" }]);
  });

  it("añade los dividendos estimados que le pasen, por orden de fecha y dentro del rango", () => {
    const estimate = (date: string, assetId = "acc") => ({ assetId, date, units: 10, perUnit: 0.25, currency: "USD" });
    const events = scheduledEvents({ assets: [asset("acc", null, "Apple")], ops: [], payments: [], dividends: [estimate("2027-05-10"), estimate("2027-02-10"), estimate("2028-02-10"), estimate("2027-03-01", "ajeno")] }, YEAR);
    expect(events.map((e) => [e.date, e.text, e.amountCents, e.currency])).toEqual([
      ["2027-02-10", "Dividendo de Apple (estimado)", 2_50, "USD"],
      ["2027-05-10", "Dividendo de Apple (estimado)", 2_50, "USD"],
    ]);
  });
});
