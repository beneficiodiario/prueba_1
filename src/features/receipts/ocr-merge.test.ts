import { describe, expect, it } from "vitest";
import { mergeAnalyses, needsAnotherPass } from "./ocr-merge";
import { analyzeReceiptText } from "./parser";

const today = "2026-12-02";
const a = (text: string) => analyzeReceiptText(text, { today });

describe("combinación de pasadas de OCR", () => {
  // Pasada 1: lee la cabecera pequeña (fecha) pero pierde la columna de importes.
  const headerOnly = a(`
CARREFOUR EXPRESS
C/ GRAN VIA 45 - 28013 MADRID
01/12/2026 19:42 CAJA 03
PAN INTEGRAL
DETERGENTE LIQ
TOTAL A PAGAR
`);
  // Pasada 2: lee los importes pero pierde las líneas pequeñas.
  const amountsOnly = a(`
CARREFOUR EXPRESS
PAN INTEGRAL 1,45
LECHE SEMI 6X1L 5,34
TOTAL A PAGAR 24,67
IVA 10% BASE 22,43 CUOTA 2,24
TARJETA VISA
`);

  it("toma la fecha de una pasada y el total de otra", () => {
    expect(headerOnly.parsed.date).toBe("2026-12-01");
    expect(headerOnly.parsed.totalCents).toBeNull();
    expect(amountsOnly.parsed.date).toBeNull();
    const m = mergeAnalyses([headerOnly, amountsOnly]);
    expect(m.parsed).toMatchObject({
      merchant: "Carrefour",
      date: "2026-12-01",
      time: "19:42",
      totalCents: 2467,
      taxCents: 224,
      paymentMethod: "card",
      categoryId: "supermercado",
    });
    expect(m.certainty).toMatchObject({ total: "high", date: "high", merchant: "high" });
    expect(needsAnotherPass(m)).toBe(false);
    expect(m.parsed.confidence).toBeGreaterThan(0.9);
  });

  it("une las líneas de producto sin duplicados", () => {
    const m = mergeAnalyses([amountsOnly, a("CARREFOUR\nPAN INTEGRAL 1,45\nDETERGENTE LIQ 6,75\nTOTAL 24,67")]);
    expect(m.parsed.items.map((i) => i.description)).toEqual(["PAN INTEGRAL", "LECHE SEMI 6X1L", "DETERGENTE LIQ"]);
  });

  it("un total con etiqueta clara gana a uno deducido del mayor importe", () => {
    const guessed = a("BAR PEPE\n20/11/2026\nCAFE 1,50\nTOSTADA 9,99");
    const labelled = a("BAR PEPE\nCAFE 1,50\nTOTAL 3,70");
    expect(guessed.certainty.total).toBe("low");
    const m = mergeAnalyses([guessed, labelled]);
    expect(m.parsed.totalCents).toBe(370);
    expect(m.parsed.date).toBe("2026-11-20");
  });

  it("si dos pasadas coinciden en la fecha, gana frente a una lectura aislada", () => {
    const m = mergeAnalyses([a("BAR\n07/11/2026\nTOTAL 3,00"), a("BAR\n01/11/2026\nTOTAL 3,00"), a("BAR\n01/11/2026\nTOTAL 3,00")]);
    expect(m.parsed.date).toBe("2026-11-01");
  });

  it("conserva líneas repetidas de verdad dentro de una pasada, sin duplicarlas entre pasadas", () => {
    const p1 = a("BAR PEPE\nCAFE SOLO 1,50\nCAFE SOLO 1,50\nTOTAL 3,00");
    const p2 = a("BAR PEPE\nCAFE SOLO 1,50\nCAFE SOLO 1,50\nTOSTADA 2,00\nTOTAL 3,00");
    const m = mergeAnalyses([p1, p2]);
    expect(m.parsed.items.map((i) => i.description)).toEqual(["CAFE SOLO", "CAFE SOLO", "TOSTADA"]);
  });

  it("un total muy seguro pero aislado no gana a dos pasadas que coinciden en otro igual de seguro", () => {
    const right1 = a("BAR\nTOTAL 12,50");
    const wrong = a("BAR\nTOTAL 72,50");
    const right2 = a("BAR\nTOTAL 12,50");
    expect(mergeAnalyses([wrong, right1, right2]).parsed.totalCents).toBe(1250);
    // Empate de certeza y de votos: se queda la primera pasada (la principal).
    expect(mergeAnalyses([right1, wrong]).parsed.totalCents).toBe(1250);
  });

  it("con una sola pasada devuelve el mismo análisis", () => {
    expect(mergeAnalyses([amountsOnly])).toBe(amountsOnly);
    expect(needsAnotherPass(headerOnly)).toBe(true);
  });
});
