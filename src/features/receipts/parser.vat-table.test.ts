import { describe, expect, it } from "vitest";
import { mergeAnalyses } from "./ocr-merge";
import { analyzeReceiptText } from "./parser";

/**
 * Tickets con cuadro de IVA ("BASE IMPONIBLE … TOTAL base cuota"): esa fila dice TOTAL pero
 * no es lo que se paga. Textos tal como los leyó Tesseract en un ticket real de supermercado
 * (sin los datos de la tienda ni de la tarjeta).
 */

const today = "2026-12-03";
const analyze = (lines: string[]) => analyzeReceiptText(lines.join("\n"), { today });

const HEADER = ["a       MERCADONA S.a,    Pe Te Ea -.", "DS   31/10/2017 19:55. OP: 147545    RN", "4 —— Descripción    unidad (e) 77 es"];
const ITEMS = ["4 2 SOJA NATURAL         1,19 2,38 y.", "=] 1 PESCADO              5,00 UL"];
const VAT = [
  "4 DETALLE (€)                    MUNI",
  "IVA BASE IMPONIBLE            CUOTA        MN",
  "oq 4%         3,17         0,13     Pe eo",
  "3 10%           18,25             1,83       eE",
  "{ 21% -     7,69       1,61    E:",
  "TOTAL       29,11          351      \"E",
];

/** Lectura del móvil: al total le sobra un dígito ("32,688"). */
const PHONE = [...HEADER, ...ITEMS, "TOTAL                          32,688 >.", "TARJETA. .BANCARIA              32,608 e", ...VAT];

/** Primera pasada de la foto: la línea del total es ilegible. */
const UNREADABLE = [
  ...HEADER,
  ...ITEMS,
  "4 TOTAL                   2,8 Lc",
  "TARJETA, .BANCARIA             68 UNI",
  "IVA BASE IMPONIBLE        CUOTA     FA",
  "E   10%           18,25             1,83       a a En",
  "7 21% -     7,69        1,61    EUA",
  "TOTAL       29,11           351      Rol",
];

/** Tercera pasada: el total se lee bien y falta la fila del 4 %. */
const CLEAN = [
  ...HEADER,
  "+ TOTAL                 32,68  “",
  "TARJETA. .BANCARIA                        32,68       os",
  "1 IVA BASE IMPONIBLE          CUOTA    e",
  "1 10%    18,25     1,83   os",
  "21%            7,69              1,61       :     :",
  "TOTAL     29,11        3,81    |",
];

describe("ticket con cuadro de IVA", () => {
  it("el total es lo que se paga (con IVA), no la base, y el IVA es la diferencia", () => {
    const a = analyze(PHONE);
    expect(a.parsed).toMatchObject({ totalCents: 3268, taxCents: 357, date: "2017-10-31", merchant: "Mercadona" });
    expect(a.vatBaseCents).toBe(2911);
    expect(a.certainty.total).toBe("high");
  });

  it("si la línea del total es ilegible, nunca da la base por total: pide otra pasada", () => {
    const a = analyze(UNREADABLE);
    expect(a.parsed.totalCents).not.toBe(2911);
    expect(a.certainty.total).not.toBe("high");
  });

  it("al combinar las pasadas queda el total bueno y el IVA exacto", () => {
    const merged = mergeAnalyses([analyze(UNREADABLE), analyze(CLEAN)]);
    expect(merged.parsed).toMatchObject({ totalCents: 3268, taxCents: 357 });
    expect(merged.certainty.total).toBe("high");
  });

  it("un cuadro con la columna del total con IVA no pierde esa cifra", () => {
    const a = analyze(["BAR PEPE", "BASE IMPONIBLE   CUOTA IVA   TOTAL", "10%   10,00   1,00   11,00", "TOTAL   10,00   1,00   11,00"]);
    expect(a.parsed).toMatchObject({ totalCents: 1100, taxCents: 100 });
  });

  it("el total que va debajo del cuadro, con una sola cifra, sigue siendo el total", () => {
    const a = analyze(["BAR PEPE", "BASE   CUOTA IVA", "10%   10,00   1,00", "TOTAL   11,00"]);
    expect(a.parsed.totalCents).toBe(1100);
  });
});
