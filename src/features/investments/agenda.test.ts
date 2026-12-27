import { describe, expect, it } from "vitest";
import type { Asset, DividendPayment, InvestmentOp } from "@/lib/db/schema";
import { investmentEvents } from "./agenda";

const deposit: Asset = {
  id: "d", userId: "u", kind: "fixed", provider: "manual", providerId: "d", symbol: "", name: "Depósito", quoteCurrency: "EUR", manualPrice: 1, logoUrl: null,
  details: { kind: "fixed", type: "deposit", annualRate: 0.012, maturityDate: "2027-04-30", payout: "quarter" }, createdAt: 1,
};
const bought: InvestmentOp = {
  id: "o", userId: "u", assetId: "d", side: "buy", date: "2026-10-30", amountCents: 100_000, currency: "EUR", units: 1_000, unitPrice: 1, fxRate: 1, feeCents: 0, baseCurrency: "EUR", baseAmountCents: 100_000, note: null, createdAt: 1,
};
const paid = (over: Partial<DividendPayment> = {}): DividendPayment => ({
  id: "p", userId: "u", assetId: "d", type: "interest", date: "2027-02-01", grossCents: 300, originTaxCents: 0, spainTaxCents: 57, currency: "EUR", baseCurrency: "EUR", baseRate: 1,
  accountId: "cta", transactionId: "cobro-p", receivedCents: 243, note: null, createdAt: 1, updatedAt: 1, ...over,
});
const RANGE = { from: "2027-01-01", to: "2027-04-30" };

describe("inversiones en la agenda", () => {
  it("lo cobrado sale una vez, por lo que llegó, y lo demás queda previsto sin cuenta", () => {
    const events = investmentEvents({ assets: [deposit], ops: [bought], payments: [paid()] }, RANGE, "es");
    expect(events.map((e) => [e.date, e.title, e.status, e.amountCents, e.accountId])).toEqual([
      ["2027-04-30", "Intereses de Depósito", "planned", 300, null],
      ["2027-04-30", "Vence Depósito", "planned", 100_000, null],
      ["2027-02-01", "Intereses de Depósito", "done", 243, "cta"],
    ]);
    expect(new Set(events.map((e) => e.id)).size).toBe(3);
    expect(events.every((e) => e.href === "/app/inversiones/d")).toBe(true);
  });

  it("deja fuera los cobros de otras fechas o de una inversión que ya no está", () => {
    const payments = [paid({ id: "a", date: "2026-12-31" }), paid({ id: "b", assetId: "borrada" })];
    expect(investmentEvents({ assets: [deposit], ops: [], payments }, RANGE, "es")).toEqual([]);
  });
});
