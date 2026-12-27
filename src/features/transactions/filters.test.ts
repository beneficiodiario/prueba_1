import { describe, expect, it } from "vitest";
import { movementsParams, readMovementsParams } from "./filters";

const TODAY = "2026-12-27";
const read = (query: Record<string, string>) => readMovementsParams((name) => query[name], TODAY, "es");

/** Lo que manda el botón de exportar tiene que leerse igual que la URL de la pantalla. */
const roundTrip = (query: Record<string, string>) => {
  const { period, kindFilter, rawCategory, rawAccount, rawTag, q } = read(query);
  return read(movementsParams({ kind: kindFilter, categoryId: rawCategory, accountId: rawAccount, tagId: rawTag, q }, period));
};

describe("filtros de Movimientos", () => {
  it.each<Record<string, string>>([
    {},
    { periodo: "mes-pasado" },
    { periodo: "90-dias", tipo: "gastos" },
    { periodo: "este-ano", cuenta: "ninguna" },
    { periodo: "todo", q: " café & té " },
    { mes: "2025-02", tipo: "ingresos", categoria: "nomina", cuenta: "a1", etiqueta: "t1", q: "ñ=1" },
  ])("%j se exporta con los mismos filtros", (query) => {
    expect(roundTrip(query)).toEqual(read(query));
  });

  it("lo que no se entiende se queda en lo de siempre", () => {
    expect(read({ periodo: "nunca", tipo: "otros" })).toMatchObject({ kindFilter: "todos", kind: undefined, period: { from: "2026-12-01", to: "2026-12-31" }, q: "" });
  });
});
