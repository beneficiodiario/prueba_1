import { describe, expect, it } from "vitest";
import { flowWaveClasses } from "./flow-wave";
import { areaPath, finiteOr, labelIndices, linearScale, monotonePath, niceScale } from "./utils";

describe("niceScale", () => {
  it("devuelve un dominio redondo que contiene los datos", () => {
    const s = niceScale(3, 97, 4);
    expect(s.min).toBeLessThanOrEqual(3);
    expect(s.max).toBeGreaterThanOrEqual(97);
    expect(s.ticks[0]).toBe(s.min);
    expect(s.ticks.at(-1)).toBe(s.max);
  });

  it("tolera min === max (positivo, negativo y cero)", () => {
    expect(niceScale(0, 0).ticks.length).toBeGreaterThan(1);
    const pos = niceScale(50, 50);
    expect(pos.min).toBe(0);
    expect(pos.max).toBeGreaterThanOrEqual(100);
    const neg = niceScale(-50, -50);
    expect(neg.max).toBe(0);
    expect(neg.min).toBeLessThanOrEqual(-100);
  });

  it("todos negativos: el dominio queda por debajo de cero", () => {
    const s = niceScale(-900, -120);
    expect(s.min).toBeLessThanOrEqual(-900);
    expect(s.max).toBeLessThanOrEqual(0);
  });

  it("NaN e Infinity no producen ticks no finitos", () => {
    for (const s of [niceScale(Number.NaN, 10), niceScale(-Infinity, Infinity), niceScale(Number.NaN, Number.NaN)]) {
      expect(s.ticks.length).toBeGreaterThan(0);
      expect(s.ticks.every(Number.isFinite)).toBe(true);
    }
  });

  it("no se cuelga con magnitudes enormes frente al rango (1e17 + 16)", () => {
    // Antes: paso 5 y `v += 5` no avanzaba en 1e17 (ulp = 16) → bucle infinito.
    const s = niceScale(1e17, 1e17 + 16, 4);
    expect(s.ticks.length).toBeGreaterThan(0);
    expect(s.ticks.length).toBeLessThanOrEqual(51);
  });

  it("rangos que desbordan (±1e308) dan ticks finitos", () => {
    const s = niceScale(-1e308, 1e308);
    expect(s.ticks.every(Number.isFinite)).toBe(true);
  });

  it("serie casi plana: ticks distintos y ordenados", () => {
    const s = niceScale(1000.01, 1000.02);
    expect(new Set(s.ticks).size).toBe(s.ticks.length);
    expect([...s.ticks].sort((a, b) => a - b)).toEqual(s.ticks);
  });
});

describe("linearScale", () => {
  it("con dominio de ancho cero devuelve el centro del rango", () => {
    expect(linearScale([5, 5], [0, 100])(5)).toBe(50);
  });
});

describe("monotonePath / areaPath", () => {
  it("0, 1 y 2 puntos", () => {
    expect(monotonePath([])).toBe("");
    expect(monotonePath([{ x: 1, y: 2 }])).toBe("M1,2");
    expect(monotonePath([{ x: 0, y: 0 }, { x: 10, y: 5 }])).toBe("M0,0L10,5");
    expect(areaPath([{ x: 1, y: 2 }], 10)).toBe("");
  });

  it("1000+ puntos: trazado sin NaN y rápido", () => {
    const pts = Array.from({ length: 2000 }, (_, i) => ({ x: i, y: Math.sin(i / 10) * 50 }));
    const t0 = performance.now();
    const d = monotonePath(pts);
    expect(performance.now() - t0).toBeLessThan(200);
    expect(d).not.toMatch(/NaN|Infinity/);
  });

  it("serie plana no genera NaN", () => {
    const pts = [0, 1, 2, 3].map((x) => ({ x: x * 10, y: 40 }));
    expect(monotonePath(pts)).not.toMatch(/NaN/);
  });
});

describe("labelIndices", () => {
  it("incluye siempre el primero y el último", () => {
    const idx = labelIndices(100, 5);
    expect(idx[0]).toBe(0);
    expect(idx.at(-1)).toBe(99);
    expect(idx.length).toBe(5);
  });
  it("0 y 1 elementos", () => {
    expect(labelIndices(0, 4)).toEqual([]);
    expect(labelIndices(1, 4)).toEqual([0]);
  });
});

describe("finiteOr", () => {
  it("sustituye NaN/Infinity", () => {
    expect(finiteOr(Number.NaN)).toBe(0);
    expect(finiteOr(Infinity, 3)).toBe(3);
    expect(finiteOr(-2)).toBe(-2);
  });
});

describe("flowWaveClasses", () => {
  it("añade relative por defecto", () => {
    expect(flowWaveClasses("h-full").split(" ")).toContain("relative");
    expect(flowWaveClasses().split(" ")).toContain("relative");
  });
  it("no añade relative si quien llama fija la posición (antes `relative` ganaba a `absolute`)", () => {
    expect(flowWaveClasses("absolute inset-0").split(" ")).not.toContain("relative");
    expect(flowWaveClasses("absolute inset-x-0 bottom-0 -z-10 h-40").split(" ")).not.toContain("relative");
    expect(flowWaveClasses("relative h-[38%]").split(" ").filter((c) => c === "relative")).toHaveLength(1);
  });
  it("una posición solo con variante (`sm:absolute`) mantiene relative como base", () => {
    expect(flowWaveClasses("sm:absolute").split(" ")).toContain("relative");
  });
});
