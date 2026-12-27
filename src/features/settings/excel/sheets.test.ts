import { describe, expect, it } from "vitest";
import { tables } from "@/lib/db";
import { LANGS } from "@/lib/i18n";
import { EXCLUDED_TABLES, SHEETS } from "./sheets";

/** Si falla la primera prueba: la tabla nueva necesita una hoja en `SHEETS` o un motivo en `EXCLUDED_TABLES`. */
describe("hojas del Excel", () => {
  const exported = new Set<string>(SHEETS.flatMap((sheet) => sheet.tables));
  const excluded = new Map(Object.entries(EXCLUDED_TABLES));

  it("toda tabla de la persona tiene hoja o un motivo para no tenerla", () => {
    expect(Object.keys(tables).filter((name) => !exported.has(name) && !excluded.has(name))).toEqual([]);
  });

  it("ninguna está en los dos sitios, ni sobra, ni se queda sin motivo", () => {
    expect([...excluded.keys()].filter((name) => exported.has(name))).toEqual([]);
    expect([...exported, ...excluded.keys()].filter((name) => !(name in tables))).toEqual([]);
    expect([...excluded].filter(([, reason]) => !reason.trim())).toEqual([]);
  });

  it.each(LANGS)("los nombres valen para Excel y no se repiten (%s)", (lang) => {
    const names = [...SHEETS.map((sheet) => sheet.name[lang]), "Resumen", "Summary"];
    expect(new Set(names.map((name) => name.toLowerCase())).size).toBe(names.length);
    for (const name of names) {
      expect(name.length).toBeLessThanOrEqual(31);
      expect(name).not.toMatch(/[:\\/?*[\]]|^'|'$/);
    }
    expect(new Set(SHEETS.map((sheet) => sheet.id)).size).toBe(SHEETS.length);
  });
});
