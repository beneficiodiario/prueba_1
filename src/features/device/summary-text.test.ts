import { describe, expect, it } from "vitest";
import { summaryTexts } from "./summary-text";
import type { DeviceSummary } from "./types";

const summary: DeviceSummary = {
  currency: "EUR",
  month: "2026-12-01",
  spentCents: 81240,
  spentApproximate: false,
  balance: { kind: "money", cents: 1234500, approximate: false },
  at: "2026-12-27T19:05:00.000Z",
};
const plain = (texts: object) => JSON.parse(JSON.stringify(texts).replace(/[\u00a0\u202f]/g, " ")) as Record<string, string>;

describe("textos del widget", () => {
  it("llevan el mes y la fecha, para que no engañen si tarda en abrirse la app", () => {
    expect(plain(summaryTexts(summary, "es", "Europe/Madrid"))).toEqual({
      spentLabel: "Gastos de diciembre",
      spent: "812,40 €",
      balanceLabel: "Todo tu dinero",
      balance: "12.345,00 €",
      date: "27 dic, 20:05",
    });
    expect(plain(summaryTexts(summary, "en", "Europe/London"))).toEqual({
      spentLabel: "December expenses",
      spent: "€812.40",
      balanceLabel: "All your money",
      balance: "€12,345.00",
      date: "27 Dec, 19:05",
    });
  });

  it("dicen qué cifra es, igual que el inicio", () => {
    const label = (kind: DeviceSummary["balance"]["kind"]) => summaryTexts({ ...summary, balance: { kind, cents: 1, approximate: false } }, "es").balanceLabel;
    expect([label("netWorth"), label("money"), label("investments"), label("month")]).toEqual([
      "Patrimonio neto",
      "Todo tu dinero",
      "Inversiones y carteras",
      "Balance de diciembre",
    ]);
  });

  it("avisan de que el total es aproximado", () => {
    const texts = plain(summaryTexts({ ...summary, spentApproximate: true, balance: { kind: "month", cents: -500, approximate: true } }, "es"));
    expect(texts.spent).toBe("≈ 812,40 €");
    expect(texts.balance).toMatch(/^≈ [-−]5,00 €$/);
  });
});
