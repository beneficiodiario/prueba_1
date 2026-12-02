import { describe, expect, it } from "vitest";
import { AMOUNT_MAX_LENGTH, amountTextToCents, centsToEditable, sanitizeAmountText } from "./amount-format";

describe("sanitizeAmountText", () => {
  it("deja solo dígitos y separadores", () => {
    expect(sanitizeAmountText("€ 1.234,56")).toBe("1.234,56");
    expect(sanitizeAmountText("12abc")).toBe("12");
    expect(sanitizeAmountText("1 234,5")).toBe("1234,5");
  });
  it("el signo menos se descarta (los importes se introducen en positivo)", () => {
    expect(sanitizeAmountText("-12,30")).toBe("12,30");
  });
  it("recorta a la longitud máxima", () => {
    expect(sanitizeAmountText("9".repeat(40))).toHaveLength(AMOUNT_MAX_LENGTH);
  });
});

describe("amountTextToCents", () => {
  it.each([
    ["12,50", 1250],
    ["12.5", 1250],
    ["1.234,56", 123456],
    ["1,234.56", 123456],
    ["1.234", 123400],
    ["0,5", 50],
    ["007", 700],
    ["12,", 1200],
  ])("%s → %i céntimos", (text, cents) => {
    expect(amountTextToCents(text, "EUR")).toBe(cents);
  });

  it("vacío o solo separadores → null", () => {
    expect(amountTextToCents("", "EUR")).toBeNull();
    expect(amountTextToCents(",", "EUR")).toBeNull();
  });

  it("valores fuera de entero seguro → null (antes 15 nueves daban céntimos imprecisos)", () => {
    expect(amountTextToCents("999999999999999", "EUR")).toBeNull();
    expect(amountTextToCents("9999999999999", "EUR")).toBe(999999999999900);
  });

  it("monedas sin decimales (JPY)", () => {
    expect(amountTextToCents("1.500", "JPY")).toBe(1500);
  });
});

describe("centsToEditable", () => {
  it("sin separador de miles y con coma decimal", () => {
    expect(centsToEditable(123450, "EUR")).toBe("1234,50");
    expect(centsToEditable(1200, "EUR")).toBe("12");
    expect(centsToEditable(5, "EUR")).toBe("0,05");
    expect(centsToEditable(null, "EUR")).toBe("");
  });
  it("ida y vuelta estable", () => {
    for (const c of [0, 1, 99, 100, 123456, 99999999]) {
      expect(amountTextToCents(centsToEditable(c, "EUR"), "EUR")).toBe(c);
    }
  });
});
