import { describe, expect, it } from "vitest";
import { cleanMerchant, compatibleMerchants, readAmount } from "./parse";

const eur = (value: string | number) => readAmount(value, "EUR");

describe("importe de un pago", () => {
  it.each([
    ["12,50 €", 1250, "EUR"],
    ["€12.50", 1250, "EUR"],
    ["£1.70", 170, "GBP"],
    ["1.234,56 EUR", 123456, "EUR"],
    ["1 234,56 €", 123456, "EUR"],
    ["CHF 1'250.00", 125000, "CHF"],
    ["120,00 kr.", 12000, null],
    ["¥1,500", 1500, "JPY"],
    ["7", 700, "EUR"],
    ["\u200e12,50\u00a0€\u200f", 1250, "EUR"],
  ])("%s", (text, amountCents, currency) => {
    const read = eur(text);
    // Una corona sin más puede ser de tres países: si no se sabe cuál es, no se adivina.
    if (currency === null) expect(read).toBeNull();
    else expect(read).toEqual({ amountCents, currency });
  });

  it("una corona o un dólar son los de la persona", () => {
    expect(readAmount("120,00 kr.", "SEK")).toEqual({ amountCents: 12000, currency: "SEK" });
    expect(readAmount("$5.00", "MXN")).toEqual({ amountCents: 500, currency: "MXN" });
  });

  it("un número suelto va en la moneda de la persona, con sus decimales", () => {
    expect(eur(12.5)).toEqual({ amountCents: 1250, currency: "EUR" });
    expect(readAmount(1500, "JPY")).toEqual({ amountCents: 1500, currency: "JPY" });
  });

  it.each(["", " ", "0", "0,00 €", "-12,50 €", "+12,50 €", "€ -3", "12,50 € y 3 €", "gratis", "12abc", "9999999999999999"])("«%s» no es un gasto", (text) => {
    expect(eur(text)).toBeNull();
  });
  it.each([0, -1, 0.001, 1e13])("%s no es un gasto", (value) => {
    expect(eur(value)).toBeNull();
  });
});

describe("comercio", () => {
  it("queda en una línea, sin caracteres de control y con un tope", () => {
    expect(cleanMerchant("  Café\n\u0000 Inventado \u202e ")).toBe("Café Inventado");
    expect(cleanMerchant("\u200b \n")).toBeNull();
    expect(cleanMerchant(null)).toBeNull();
    expect(cleanMerchant("x".repeat(400))).toHaveLength(120);
  });

  it("dos nombres son el mismo pago si coinciden sin tildes ni mayúsculas, o si falta uno", () => {
    expect(compatibleMerchants("Café Inventado", "CAFE INVENTADO")).toBe(true);
    expect(compatibleMerchants(null, "Pan")).toBe(true);
    expect(compatibleMerchants("Pan", "Leche")).toBe(false);
  });
});
