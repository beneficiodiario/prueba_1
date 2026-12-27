import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { mergeCategories } from "@/lib/categories";
import { FileError } from "./file-kind";
import { makePdf, rightAligned as right, type PdfText } from "./fixtures/pdf";
import { MAX_PDF_PAGES } from "./limits";
import { readTables } from "./read-tables";
import { buildRows } from "./rows";

/** Todos los extractos son inventados: nunca reales en el repositorio. */

async function movements(pdf: Uint8Array) {
  const tables = await readTables(pdf, "pdf");
  const [{ table, format }] = tables;
  const { rows, issues } = buildRows(table, format, { currency: "EUR", categories: mergeCategories() });
  return {
    tables: tables.length,
    header: table.header,
    list: rows.map((r) => [r.date, r.kind === "income" ? r.amountCents : -r.amountCents, r.merchant]),
    issues: issues.map((i) => [i.line, i.problem]),
  };
}

const problemOf = (pdf: Uint8Array) =>
  readTables(pdf, "pdf").then(
    () => null,
    (error: unknown) => (error instanceof FileError ? error.problem : "otro"),
  );

const at = (x: number, y: number, text: string, size?: number): PdfText => ({ x, y, text, size });

const LETTERHEAD = [at(40, 40, "BANCO INVENTADO S.A.", 14), at(40, 60, "Titular: PERSONA INVENTADA"), at(40, 72, "Periodo: 01/12/2026 al 31/12/2026"), at(300, 72, "Saldo inicial: 1.000,00 EUR")];
const titles = (y: number) => [at(40, y, "Fecha"), at(100, y, "F. valor"), at(160, y, "Concepto"), right(450, y, "Importe"), right(540, y, "Saldo")];
const row = (y: number, date: string, value: string, concept: string[], amount: string, balance: string) => [
  at(40, y, date),
  at(100, y, value),
  ...concept.map((text, i) => at(160, y + i * 10, text)),
  right(450, y, amount),
  right(540, y, balance),
];
/** Cargo y abono, con los títulos en dos líneas. */
const splitTitles = (y: number) => [
  ...[40, 90].flatMap((x, i) => [at(x, y, "FECHA"), at(x, y + 9, ["OPER.", "VALOR"][i])]),
  at(140, y, "CONCEPTO"),
  right(400, y, "CARGO"),
  right(470, y, "ABONO"),
  right(540, y, "SALDO"),
];

describe("extractos en PDF", () => {
  it("reconstruye la tabla de dos páginas, con conceptos de varias líneas y sin el resumen ni los pies", async () => {
    const pdf = makePdf([
      [
        ...LETTERHEAD,
        ...titles(110),
        ...row(130, "02/12/2026", "03/12/2026", ["COMPRA TARJ. SUPER EJEMPLO", "VALENCIA 12,50 USD CAMBIO"], "-23,45", "976,55"),
        ...row(160, "05/12/2026", "05/12/2026", ["NÓMINA EMPRESA FICTICIA"], "1.500,00", "2.476,55"),
        at(40, 800, "Página 1 de 2"),
      ],
      [at(40, 40, "BANCO INVENTADO S.A.", 14), ...titles(80), ...row(100, "07/12/2026", "07/12/2026", ["RECIBO LUZ (dic)"], "-60,10", "2.416,45"), at(160, 130, "Total"), right(450, 130, "1.416,45"), at(40, 800, "Página 2 de 2")],
    ]);
    expect(await movements(pdf)).toEqual({
      tables: 1,
      header: ["Fecha", "F. valor", "Concepto", "Importe", "Saldo"],
      list: [
        ["2026-12-02", -2345, "COMPRA TARJ. SUPER EJEMPLO VALENCIA 12,50 USD CAMBIO"],
        ["2026-12-05", 150_000, "NÓMINA EMPRESA FICTICIA"],
        ["2026-12-07", -6010, "RECIBO LUZ (dic)"],
      ],
      issues: [[2, expect.stringMatching(/^(total|date)$/)]],
    });
  });

  it("pone el año del periodo a las fechas que no lo traen, también en el cambio de año", async () => {
    const pdf = makePdf([
      [
        ...LETTERHEAD,
        ...splitTitles(100),
        at(40, 130, "02-12"), at(90, 130, "02-12"), at(140, 130, "PAGO MOVIL EN CAFETERIA"), right(400, 130, "1,20"), right(540, 130, "998,80"),
        at(40, 145, "31-12"), at(90, 145, "01-01"), at(140, 145, "TRANSFERENCIA RECIBIDA"), right(470, 145, "200,00"), right(540, 145, "1.198,80"),
      ],
    ]);
    const { list } = await movements(pdf);
    expect(list).toEqual([
      ["2026-12-02", -120, "PAGO MOVIL EN CAFETERIA"],
      ["2026-12-31", 20_000, "TRANSFERENCIA RECIBIDA"],
    ]);
  });

  it("si no dice el año en ninguna parte, no se lo inventa", async () => {
    expect(await problemOf(makePdf([[...splitTitles(100), at(40, 130, "02-12"), at(90, 130, "02-12"), at(140, 130, "CAFE"), right(400, 130, "1,20"), right(540, 130, "998,80")]]))).toBe("no-year");
  });

  it("un extracto con solo cargos no confunde el cargo con el abono", async () => {
    const { list } = await movements(makePdf([[...LETTERHEAD, ...splitTitles(100), at(40, 130, "02-12"), at(90, 130, "02-12"), at(140, 130, "CAFETERIA DE LA ESQUINA"), right(400, 130, "1,20"), right(540, 130, "998,80")]]));
    expect(list).toEqual([["2026-12-02", -120, "CAFETERIA DE LA ESQUINA"]]);
  });

  it("lee las filas escritas con letra de ancho fijo en una sola cadena", async () => {
    const lines = ["Fecha      Concepto                 Importe      Saldo", "01/12/2026 PAN Y CAFE                -3,20     100,00", "02/12/2026 BIZUM DE ALGUIEN          20,00     120,00"];
    const { list } = await movements(makePdf([lines.map((text, i) => ({ x: 30, y: 100 + i * 12, text, mono: true }))]));
    expect(list).toEqual([
      ["2026-12-01", -320, "PAN Y CAFE"],
      ["2026-12-02", 2000, "BIZUM DE ALGUIEN"],
    ]);
  });

  it("junta el concepto aunque la fecha esté centrada entre sus dos líneas", async () => {
    const rows = [0, 1, 2].flatMap((i) => {
      const y = 100 + i * 30;
      return [at(160, y, `Compra ${i}`), at(160, y + 10, `calle ${i}`), at(40, y + 5, `0${i + 1}/12/2026`), at(100, y + 5, `0${i + 1}/12/2026`), right(450, y + 5, `-${i + 1},00`), right(540, y + 5, `${100 - i},00`)];
    });
    expect((await movements(makePdf([[...titles(80), ...rows]]))).list.map((r) => r[2])).toEqual(["Compra 0 calle 0", "Compra 1 calle 1", "Compra 2 calle 2"]);
  });

  it("lee un PDF exportado con Excel", async () => {
    const { list, issues } = await movements(new Uint8Array(readFileSync(path.join(import.meta.dirname, "fixtures", "excel.pdf"))));
    expect(list).toEqual([
      ["2026-12-02", -4530, "COMPRA SÚPER EJEMPLO"],
      ["2026-12-01", 100_000, "NÓMINA € FICTICIA"],
      ["2026-11-30", -123_450, "Café"],
    ]);
    expect(issues).toHaveLength(1);
  });
});

describe("PDF que no se pueden leer", () => {
  it("un escaneo no tiene texto: se dice y no se inventa nada", async () => {
    expect(await problemOf(makePdf([[]]))).toBe("scanned");
  });

  it("un documento sin movimientos", async () => {
    expect(await problemOf(makePdf([[at(40, 40, "Condiciones generales del contrato")]]))).toBe("no-movements");
  });

  it("demasiadas páginas", async () => {
    expect(await problemOf(makePdf(Array.from({ length: MAX_PDF_PAGES + 1 }, () => [at(40, 40, "a")])))).toBe("too-many-pages");
  });

  it("con contraseña", async () => {
    expect(await problemOf(makePdf([[...LETTERHEAD, ...titles(80)]], { locked: true }))).toBe("protected");
  });

  it("un archivo dañado", async () => {
    expect(await problemOf(new TextEncoder().encode("%PDF-1.7 inventado"))).toBe("otro");
  });
});
