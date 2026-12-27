import { SSF } from "@e965/xlsx";
import { describe, expect, it } from "vitest";
import { cellWidth, date, instant, money, quantity, text, time, type Cell } from "./cells";

/** Lo que enseñaría Excel. */
const shown = (cell: Cell) => SSF.format(cell?.z ?? "General", cell?.v);

describe("celdas", () => {
  it("una fecha es un número de días, el mismo día en cualquier huso", () => {
    expect(date("2026-12-27")).toMatchObject({ t: "n", v: 46383 });
    expect(shown(date("2026-12-27"))).toBe("27/12/2026");
    expect(shown(date("2028-02-29"))).toBe("29/02/2028");
    expect(shown(date("1900-03-01"))).toBe("01/03/1900");
    // Excel no cuadra antes: va escrita.
    expect(date("1890-05-01")).toEqual({ t: "s", v: "1890-05-01" });
    expect(date(null)).toBeNull();
  });

  it("un momento sale con el reloj de la app, también al cambiar la hora", () => {
    expect(shown(instant(Date.UTC(2026, 11, 31, 23, 30)))).toBe("01/01/2027 00:30");
    expect(shown(instant(Date.UTC(2026, 6, 1, 22, 5)))).toBe("02/07/2026 00:05");
    expect(shown(time("09:05"))).toBe("09:05");
    expect(shown(time("23:59"))).toBe("23:59");
    expect(time("00:00")).toMatchObject({ t: "n", v: 0 });
  });

  it("un importe es un número con los decimales de su moneda", () => {
    expect(money(-123456, "EUR")).toMatchObject({ t: "n", v: -1234.56 });
    expect(shown(money(-123456, "EUR"))).toBe("-1,234.56");
    expect(money(1500, "JPY")).toMatchObject({ v: 1500, z: "#,##0" });
    expect(money(0, "EUR")).toMatchObject({ v: 0 });
    expect(money(null, "EUR")).toBeNull();
  });

  it.each([
    [0.00000001, "0.00000001"],
    [0.000000000000000001, "0.000000000000000001"],
    // Excel no enseña más de 15 cifras; dentro van todas.
    [1234567.123456789, "1,234,567.12345679"],
    [21_000_000, "21,000,000"],
    [0.1 + 0.2, "0.3"],
    [1.5e12, "1,500,000,000,000"],
  ])("la cantidad %d se guarda entera y se ve con todos sus decimales", (value, label) => {
    expect(quantity(value)?.v).toBe(value);
    expect(shown(quantity(value))).toBe(label);
  });

  it("un texto nunca es una fórmula y cabe en su celda", () => {
    for (const value of ["=1+1", "+34 600", "-Oferta", "@casa", "\t=1", '=HYPERLINK("http://example.test")']) {
      expect(text(value)).toEqual({ t: "s", v: value, z: "@" });
    }
    expect(text("Bar")).toEqual({ t: "s", v: "Bar" });
    expect(text("a".repeat(40_000))?.v).toHaveLength(32_767);
    expect(text("")).toBeNull();
  });

  it("el ancho cuenta los separadores y los decimales", () => {
    expect(cellWidth(money(-123456789, "EUR"))).toBe("-1,234,567.89".length);
    expect(cellWidth(quantity(0.00000001))).toBe("0.00000001".length);
    expect(cellWidth(null)).toBe(0);
    expect(quantity(1.5e21)).toMatchObject({ v: 1.5e21, z: "#,##0" });
  });
});
