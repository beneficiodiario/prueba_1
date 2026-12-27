import { describe, expect, it } from "vitest";
import type { ParsedReceipt } from "@/lib/db/schema/receipts";
import { applyReview, mergeReview, settleCurrency } from "./currency";
import { analyzeReceiptText } from "./parser";
import type { ReviewValues } from "./types";

const parsed = (over: Partial<ParsedReceipt>): ParsedReceipt => ({
  merchant: "Tienda",
  date: null,
  time: null,
  totalCents: 1250,
  taxCents: 250,
  currency: null,
  categoryId: null,
  paymentMethod: null,
  items: [{ description: "Café", amountCents: 1250 }],
  confidence: 1,
  ...over,
});

describe("moneda de un ticket", () => {
  it("si el ticket no la dice, es la de la persona y no el euro", () => {
    expect(analyzeReceiptText("TIENDA\nTOTAL 12,50").parsed.currency).toBeNull();
    expect(settleCurrency(parsed({}), "GBP")).toMatchObject({ currency: "GBP", totalCents: 1250, taxCents: 250 });
  });

  it("la que dice el ticket manda, salvo un $ suelto cuando la persona usa otro peso o dólar", () => {
    expect(settleCurrency(parsed({ currency: "EUR" }), "USD").currency).toBe("EUR");
    expect(settleCurrency(parsed({ currency: "$" }), "EUR").currency).toBe("USD");
    for (const own of ["MXN", "BRL", "TWD", "NIO", "UYU", "CAD"]) expect(settleCurrency(parsed({ currency: "$" }), own).currency).toBe(own);
    expect(settleCurrency(parsed({ currency: "USD" }), "MXN").currency).toBe("USD");
    expect(settleCurrency(parsed({ currency: "¥" }), "EUR")).toMatchObject({ currency: "JPY", totalCents: 13 });
    expect(settleCurrency(parsed({ currency: "¥" }), "CNY").currency).toBe("CNY");
  });

  it.each([
    ["TOTAL $ 250.00", "MXN", "MXN", 25000],
    ["TOTAL $ 250.00", "EUR", "USD", 25000],
    ["TOTAL USD 250.00", "MXN", "USD", 25000],
    ["TOTAL US$ 250.00", "MXN", "USD", 25000],
    ["TOTAL $ 250.00\nTIPO DE CAMBIO USD 18.50", "MXN", "MXN", 25000],
    ["TOTAL R$ 12,50", "BRL", "BRL", 1250],
    ["TOTAL R$ 12,50", "EUR", "BRL", 1250],
    ["TOTAL C$ 250.00", "CAD", "CAD", 25000],
    ["TOTAL C$ 250.00", "NIO", "NIO", 25000],
    ["TOTAL ¥1,250", "JPY", "JPY", 1250],
    ["TOTAL ¥1250", "JPY", "JPY", 1250],
    ["TOTAL ￥98,400", "EUR", "JPY", 98400],
    ["TOTAL ₩ 45.000", "KRW", "KRW", 45000],
    ["TOTAL 12,50 ¥", "EUR", "EUR", 1250],
  ])("%s con %s → %s %i", (total, own, currency, totalCents) => {
    expect(settleCurrency(analyzeReceiptText(`TIENDA\n${total}`).parsed, own)).toMatchObject({ currency, totalCents });
  });

  it("pasa los importes a la unidad menor de una moneda sin decimales", () => {
    // "1.250" leído con dos decimales: 125000 → 1250 yenes.
    const yen = settleCurrency(parsed({ totalCents: 125000, taxCents: null, items: [{ description: "Té", amountCents: 125000 }] }), "JPY");
    expect(yen).toMatchObject({ currency: "JPY", totalCents: 1250, taxCents: null });
    expect(yen.items[0].amountCents).toBe(1250);
  });
});

describe("revisión de un ticket al cambiar de moneda", () => {
  const values = (over: Partial<ReviewValues>): ReviewValues => ({
    amountCents: 1250,
    currency: "EUR",
    merchant: "",
    date: "2026-12-01",
    time: "",
    categoryId: "otros-gastos",
    accountId: null,
    paymentMethod: null,
    taxCents: null,
    note: "",
    ...over,
  });

  it("elegir una cuenta en yenes no convierte 12,50 en 1250 ¥", () => {
    expect(applyReview(values({ taxCents: 200 }), { accountId: "a", currency: "JPY" })).toMatchObject({ amountCents: 13, taxCents: 2 });
    expect(applyReview(values({}), { accountId: "a", currency: "USD" }).amountCents).toBe(1250);
    expect(applyReview(values({}), { amountCents: 900 }).amountCents).toBe(900);
  });

  it("la IA no pisa lo tocado y cada importe conserva su tamaño", () => {
    const ai = values({ amountCents: 1300, taxCents: 100, merchant: "Bar" });
    // Cuenta en yenes elegida a mano; el importe es el de la IA, leído en euros.
    expect(mergeReview(values({ amountCents: 13, currency: "JPY", accountId: "a", note: "hola" }), ai, new Set(["accountId", "currency"]))).toMatchObject({
      currency: "JPY", accountId: "a", amountCents: 13, taxCents: 1, merchant: "Bar", note: "hola",
    });
    // Importe escrito a mano en yenes; la IA dice que el ticket es en euros.
    expect(mergeReview(values({ amountCents: 1250, currency: "JPY" }), ai, new Set(["amountCents"]))).toMatchObject({ currency: "EUR", amountCents: 125000, taxCents: 100 });
  });
});
