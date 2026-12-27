import { describe, expect, it } from "vitest";
import { changeRatio, monthToInvite, monthToReview, monthsToCompare, reviewMonth } from "./months";

const on = (...dates: string[]) => dates.map((date) => ({ date }));

describe("qué mes se repasa", () => {
  it("por defecto el último terminado, y se puede ir desde el primero con datos hasta el que está en curso", () => {
    expect(reviewMonth(undefined, "2026-08-10", "2026-12-01")).toEqual({ month: "2026-11", from: "2026-11-01", to: "2026-11-30", open: false, min: "2026-08", max: "2026-12" });
    expect(reviewMonth("2026-08", "2026-08-10", "2026-12-01")).toMatchObject({ month: "2026-08", open: false });
    expect(reviewMonth("2026-12", "2026-08-10", "2026-12-20")).toMatchObject({ month: "2026-12", to: "2026-12-31", open: true });
  });

  it("un mes que no vale, futuro o anterior al historial lleva al de por defecto", () => {
    for (const bad of ["2026-13", "nada", "2027-01", "2026-07", null]) expect(reviewMonth(bad, "2026-08-10", "2026-12-20").month).toBe("2026-11");
  });

  it("sin nada apuntado, o con todo en el mes en curso, sigue habiendo un mes que enseñar", () => {
    expect(reviewMonth(undefined, null, "2027-01-05")).toMatchObject({ month: "2026-12", min: "2026-12", max: "2027-01" });
    expect(reviewMonth(undefined, "2026-12-03", "2026-12-20")).toMatchObject({ month: "2026-11", min: "2026-11" });
  });
});

describe("con qué se compara", () => {
  const closed = (month: string) => ({ month, open: false });

  it("con el mes anterior y con los anteriores que tienen movimientos", () => {
    const list = on("2026-06-02", "2026-08-10", "2026-10-01", "2026-11-20");
    expect(monthsToCompare(list, closed("2026-11"))).toEqual({ previous: { kind: "ready", month: "2026-10" }, average: ["2026-06", "2026-08", "2026-10"] });
  });

  it("la media mira un año atrás como mucho", () => {
    const list = on("2025-01-01", "2025-10-01", "2025-11-01", "2026-10-01", "2026-11-01");
    expect(monthsToCompare(list, closed("2026-11")).average).toEqual(["2025-11", "2026-10"]);
  });

  it("el primer mes, si empieza a medias, ni se compara ni entra en la media", () => {
    const list = on("2026-09-20", "2026-10-05", "2026-11-05");
    expect(monthsToCompare(list, closed("2026-10"))).toEqual({ previous: { kind: "partial", month: "2026-09", from: "2026-09-20" }, average: [] });
    expect(monthsToCompare(list, closed("2026-11"))).toEqual({ previous: { kind: "ready", month: "2026-10" }, average: ["2026-10"] });
  });

  it("dice por qué no se puede: primer mes, hueco o mes sin terminar", () => {
    expect(monthsToCompare(on("2026-11-02"), closed("2026-11")).previous).toEqual({ kind: "first" });
    expect(monthsToCompare([], closed("2026-11")).previous).toEqual({ kind: "first" });
    expect(monthsToCompare(on("2026-09-01", "2026-11-02"), closed("2026-11")).previous).toEqual({ kind: "gap", month: "2026-10" });
    expect(monthsToCompare(on("2026-10-01", "2026-11-02"), { month: "2026-11", open: true })).toEqual({ previous: { kind: "open" }, average: [] });
  });

  it("nunca da un porcentaje infinito ni disparatado", () => {
    expect(changeRatio(150, 100)).toBe(0.5);
    expect(changeRatio(0, 100)).toBe(-1);
    for (const [now, before] of [[100, 0], [100, -50], [100_000, 1]]) expect(changeRatio(now, before)).toBeNull();
  });
});

describe("enlaces desde otras pantallas", () => {
  const series = [{ month: "2026-11", incomeCents: 0, expenseCents: 500 }, { month: "2026-12", incomeCents: 0, expenseCents: 0 }];

  it("el inicio invita los primeros días, y solo si hubo movimientos", () => {
    expect(monthToInvite(series, "2026-12-01")).toBe("2026-11");
    expect(monthToInvite(series, "2026-12-07")).toBe("2026-11");
    expect(monthToInvite(series, "2026-12-08")).toBeNull();
    expect(monthToInvite([{ month: "2026-11", incomeCents: 0, expenseCents: 0 }], "2026-12-01")).toBeNull();
  });

  it("Movimientos enlaza el mes que se mira o, si no ha terminado, el último que sí", () => {
    const list = on("2026-09-03", "2026-11-03", "2026-12-03");
    expect(monthToReview(list, "2026-09", "2026-12-20")).toBe("2026-09");
    expect(monthToReview(list, "2026-12", "2026-12-20")).toBe("2026-11");
    expect(monthToReview(list, "2026-10", "2026-12-20")).toBeNull();
    expect(monthToReview(on("2026-12-03"), "2026-12", "2026-12-20")).toBeNull();
  });
});
