import { readFileSync } from "node:fs";
import path from "node:path";
import { CFB, utils, write, type BookType, type WorkBook } from "@e965/xlsx";
import { zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { mergeCategories } from "@/lib/categories";
import { FileError, fileKind, sizeProblem } from "./file-kind";
import { MAX_COLUMNS, MAX_FILE_BYTES, MAX_FILE_ROWS, MAX_PDF_BYTES } from "./limits";
import { readTables } from "./read-tables";
import { buildRows } from "./rows";

/** Todos los archivos son inventados: nunca extractos reales en el repositorio. */

const text = (value: string) => new TextEncoder().encode(value);
const latin1 = (value: string) => Uint8Array.from(value, (c) => c.charCodeAt(0));
const fixture = (name: string) => new Uint8Array(readFileSync(path.join(import.meta.dirname, "fixtures", name)));

const read = (bytes: Uint8Array) => readTables(bytes, fileKind(bytes));
const problemOf = (bytes: Uint8Array) =>
  read(bytes).then(
    () => null,
    (error: unknown) => (error instanceof FileError ? error.problem : "otro"),
  );

async function movements(bytes: Uint8Array) {
  const [{ table, format }] = await read(bytes);
  const { rows, issues } = buildRows(table, format, { currency: "EUR", categories: mergeCategories() });
  return { list: rows.map((r) => [r.date, r.kind === "income" ? r.amountCents : -r.amountCents, r.merchant]), issues: issues.map((i) => [i.line, i.problem]) };
}

const DAY = 86_400_000;
/** Una fecha como la guarda una hoja de cálculo: días desde 1900. */
const serial = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / DAY + 25_569;
const save = (book: WorkBook, bookType: BookType = "xlsx") => new Uint8Array(write(book, { type: "array", bookType, compression: true }) as ArrayBuffer);

type Cell = string | number | null;

/** Libro con sus hojas. Las columnas de `dates` llevan formato de fecha. */
function book(sheets: Record<string, Cell[][]>, dates = ""): WorkBook {
  const result = utils.book_new();
  for (const [name, rows] of Object.entries(sheets)) {
    const sheet = utils.aoa_to_sheet(rows);
    for (const [ref, cell] of Object.entries(sheet)) if (dates.includes(ref[0]) && cell.t === "n") cell.z = "dd/mm/yyyy";
    utils.book_append_sheet(result, sheet, name);
  }
  return result;
}

const STATEMENT: Cell[][] = [
  ["Movimientos de cuenta"],
  ["Titular", "PERSONA INVENTADA"],
  [],
  ["Fecha operación", "Fecha valor", "Concepto", "Importe", "Saldo"],
  [serial("2026-12-02"), serial("2026-12-03"), "COMPRA  SUPER EJEMPLO", -45.300000000000004, 954.7],
  [serial("2026-12-01"), serial("2026-12-01"), "NÓMINA FICTICIA", 1000, 1000],
  ["Total", null, null, 954.7],
];

describe("tipo de archivo", () => {
  it("se reconoce por lo que lleva dentro, no por el nombre", () => {
    expect(fileKind(text("%PDF-1.7"))).toBe("pdf");
    expect(fileKind(Uint8Array.from([0x50, 0x4b, 0x03, 0x04, 0]))).toBe("zip");
    expect(fileKind(Uint8Array.from([0xd0, 0xcf, 0x11, 0xe0, 0]))).toBe("ole");
    expect(fileKind(text("\n<html><table>"))).toBe("markup");
    expect(fileKind(text("\ufeff<?xml version='1.0'?>"))).toBe("markup");
    expect(fileKind(text("Fecha;Importe"))).toBe("csv");
  });

  it("rechaza lo vacío y lo enorme sin abrirlo", () => {
    expect(sizeProblem(new Uint8Array())).toBe("empty");
    expect(sizeProblem(new Uint8Array(MAX_FILE_BYTES + 1))).toBe("too-big");
    const pdf = new Uint8Array(MAX_FILE_BYTES + 1);
    pdf.set(text("%PDF-1.7"));
    expect(sizeProblem(pdf)).toBeNull();
    const huge = new Uint8Array(MAX_PDF_BYTES + 1);
    huge.set(text("%PDF-1.7"));
    expect(sizeProblem(huge)).toBe("too-big");
    expect(sizeProblem(text("Fecha;Importe"))).toBeNull();
  });
});

describe("hojas de cálculo", () => {
  const expected = {
    list: [
      ["2026-12-02", -4530, "COMPRA SUPER EJEMPLO"],
      ["2026-12-01", 100_000, "NÓMINA FICTICIA"],
    ],
    issues: [[7, "total"]],
  };

  it.each(["xlsx", "xls", "ods", "xlml", "xlsb"] as const)("lee .%s: fechas guardadas como número, cabecera del banco y totales", async (type) => {
    expect(await movements(save(book({ Hoja: STATEMENT }, "AB"), type))).toEqual(expected);
  });

  it.each(["excel.xlsx", "excel.xls", "excel.ods"])("lee %s, guardado con Excel", async (name) => {
    const [table] = await read(fixture(name));
    expect(table.name).toBe("Movimientos");
    expect(table.format.columns).toMatchObject({ date: 1, concept: 3, amount: 4, balance: 5 });
    expect((await movements(fixture(name))).list).toEqual([
      ["2026-12-02", -4530, "COMPRA SÚPER EJEMPLO"],
      ["2026-12-01", 100_000, "NÓMINA € FICTICIA"],
      ["2026-11-30", -123_450, "Café"],
    ]);
  });

  it("los archivos de prueba no llevan datos de quien los guardó", () => {
    for (const name of ["excel.xls", "excel.pdf"]) {
      const plain = new TextDecoder("latin1").decode(fixture(name)).replaceAll("\0", "");
      expect(plain).not.toMatch(/C:\\Users|\\AppData\\/i);
    }
  });

  it("cuenta los días desde 1904 si el libro lo dice", async () => {
    const wb = book({ Hoja: [["Fecha", "Concepto", "Importe"], [serial("2026-12-02") - 1462, "Pan", -1.2]] }, "A");
    wb.Workbook = { WBProps: { date1904: true } };
    expect((await movements(save(wb))).list).toEqual([["2026-12-02", -120, "Pan"]]);
  });

  it("cargo y abono en columnas separadas, con importes escritos como texto o como número", async () => {
    const rows: Cell[][] = [["Fecha", "Concepto", "Cargo", "Abono", "Saldo"], ["02/12/2026", "Libro", "1.012,50", null, 1], ["03/12/2026", "Devolución", null, 20.5, 2]];
    expect((await movements(save(book({ Hoja: rows })))).list).toEqual([
      ["2026-12-02", -101_250, "Libro"],
      ["2026-12-03", 2050, "Devolución"],
    ]);
  });

  it("ofrece las hojas con movimientos, la más larga primero, y salta las ocultas y los resúmenes", async () => {
    const month = (n: number): Cell[][] => [["Fecha", "Concepto", "Importe"], ...Array.from({ length: n }, (_, i): Cell[] => [`0${i + 1}/12/2026`, `Compra ${i}`, -i - 1])];
    const wb = book({ Resumen: [["Saldo final", 12]], Tarjeta: month(1), Cuenta: month(3), Borrador: month(5) });
    wb.Workbook = { Sheets: [{ Hidden: 0 }, { Hidden: 0 }, { Hidden: 0 }, { Hidden: 1 }] };
    expect((await read(save(wb))).map((t) => [t.name, t.table.rows.length])).toEqual([["Cuenta", 3], ["Tarjeta", 1]]);
  });

  it("si no reconoce las columnas, devuelve la tabla para que se elijan a mano", async () => {
    const [table, ...rest] = await read(save(book({ A: [["a", "b"], ["x", "y"]], B: [["01/12/2026", "Pan", "sin importe", "9"]] })));
    expect(rest).toEqual([]);
    expect(table.name).toBe("B");
  });
});

describe(".xls que por dentro son una página web", () => {
  const html = (body: string, charset = "utf-8") => `<html><head><meta charset="${charset}"><style>td{color:red}</style></head><body>${body}</body></html>`;
  const table = `<table><tr><td colspan="4">Consulta de movimientos</td></tr></table>
    <table border=1><tr><th>Fecha&nbsp;Operaci&oacute;n</th><th>Concepto</th><th>Importe</th><th>Saldo</th></tr>
    <!-- <tr><td>01/01/2020</td><td>oculto</td><td>1,00</td></tr> -->
    <tr><td>03/12/2026</td><td>CAFÉ <b>ÑANDÚ</b> &amp; C&#205;A<br>Valencia</td><td align=right>-1.234,56</td><td>10,00</td></tr>
    <tr><td>12/11/2026</td><td>Pan</td><td>1,20</td><td>12,00</td></tr></table>`;

  it.each([
    ["UTF-8", text(html(table))],
    ["Windows-1252", latin1(html(table, "iso-8859-1"))],
  ])("lee la tabla de movimientos en %s, con sus entidades", async (_, bytes) => {
    expect((await movements(bytes)).list).toEqual([
      ["2026-12-03", -123_456, "CAFÉ ÑANDÚ & CÍA Valencia"],
      ["2026-11-12", 120, "Pan"],
    ]);
  });

  it("cuadra las celdas que ocupan varias filas o columnas", async () => {
    const rows = `<table><tr><th>Fecha</th><th>Concepto</th><th>Importe</th></tr>
      <tr><td rowspan=2>03/12/2026</td><td>Pan</td><td>-1,20</td></tr><tr><td>Leche</td><td>-0,90</td></tr>
      <tr><td colspan=2>Total</td><td>-2,10</td></tr></table>`;
    const [{ table: read1 }] = await read(text(html(rows)));
    expect(read1.rows.map((r) => r.cells)).toEqual([
      ["03/12/2026", "Pan", "-1,20"],
      ["", "Leche", "-0,90"],
      ["Total", "", "-2,10"],
    ]);
  });
});

describe("archivos rotos o malintencionados", () => {
  it("una bomba de descompresión se corta sin descomprimirla", async () => {
    const bomb = zipSync({ "[Content_Types].xml": new Uint8Array(10), "xl/worksheets/sheet1.xml": new Uint8Array(70 * 1024 * 1024) }, { level: 9 });
    expect(bomb.length).toBeLessThan(MAX_FILE_BYTES);
    expect(await problemOf(bomb)).toBe("too-heavy");
    const many = zipSync(Object.fromEntries(Array.from({ length: 1001 }, (_, i) => [`${i}.xml`, new Uint8Array(1)])));
    expect(await problemOf(many)).toBe("too-heavy");
  });

  it("ni con muchas entradas sin comprimir que apuntan a lo mismo y dicen ocupar cero", async () => {
    const zip = zipSync({ "000.xml": new Uint8Array(1024 * 1024) }, { level: 0 });
    const at = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const end = zip.length - 22;
    const start = at(zip).getUint32(end + 16, true);
    const entries = Array.from({ length: 100 }, (_, i) => {
      const entry = zip.slice(start, end);
      entry.set(text(String(i).padStart(3, "0")), 46);
      at(entry).setUint32(24, 0, true);
      return entry;
    });
    const tail = zip.slice(end);
    at(tail).setUint16(8, entries.length, true);
    at(tail).setUint16(10, entries.length, true);
    at(tail).setUint32(12, entries.length * (end - start), true);
    const bomb = new Uint8Array(await new Blob([zip.slice(0, start), ...entries, tail]).arrayBuffer());
    expect(bomb.length).toBeLessThan(MAX_FILE_BYTES);
    expect(await problemOf(bomb)).toBe("too-heavy");
  });

  it("tampoco cuela si miente sobre lo que ocupa", async () => {
    const real = 70 * 1024 * 1024;
    const bomb = zipSync({ "[Content_Types].xml": new Uint8Array(10), "xl/worksheets/sheet1.xml": new Uint8Array(real) }, { level: 9 });
    const view = new DataView(bomb.buffer, bomb.byteOffset, bomb.byteLength);
    let lies = 0;
    for (let i = 0; i + 4 <= bomb.length; i++) {
      if (view.getUint32(i, true) !== real) continue;
      view.setUint32(i, 1000, true);
      lies += 1;
    }
    expect(lies).toBeGreaterThan(0);
    const before = process.memoryUsage().arrayBuffers;
    expect(await problemOf(bomb)).not.toBeNull();
    expect(process.memoryUsage().arrayBuffers - before).toBeLessThan(real / 2);
  });

  it("un libro larguísimo o anchísimo se recorta", async () => {
    const long: Cell[][] = [["Fecha", "Concepto", "Importe"], ...Array.from({ length: MAX_FILE_ROWS + 500 }, (_, i): Cell[] => ["01/12/2026", `Tienda ${i}`, -1])];
    const [{ table }] = await read(save(book({ Hoja: long })));
    expect([table.rows.length, table.truncated]).toEqual([MAX_FILE_ROWS, true]);
    const wide: Cell[] = Array.from({ length: 5000 }, (_, i) => `c${i}`);
    const [other] = await read(save(book({ Hoja: [["Fecha", "Concepto", "Importe", ...wide], ["01/12/2026", "Pan", -1, ...wide]] })));
    expect(other.table.columnCount).toBe(MAX_COLUMNS);
  });

  it("con contraseña", async () => {
    // Un .xlsx protegido es un contenedor antiguo de Office con el libro cifrado dentro.
    const file = CFB.utils.cfb_new();
    CFB.utils.cfb_add(file, "/EncryptionInfo", new Uint8Array(64));
    CFB.utils.cfb_add(file, "/EncryptedPackage", new Uint8Array(64));
    expect(await problemOf(new Uint8Array(CFB.write(file, { type: "array" }) as unknown as ArrayBuffer))).toBe("protected");
  });

  it("lo que no es una hoja de cálculo se dice claro", async () => {
    expect(await problemOf(zipSync({ "hola.txt": text("hola") }))).toBe("no-movements");
    expect(await problemOf(text("<?xml version='1.0'?><nota>hola</nota>"))).toBe("no-movements");
    expect(await problemOf(save(book({ Hoja: [["Lista de la compra"], ["Pan"]] })))).toBe("no-movements");
    expect(await problemOf(save(book({ Hoja: STATEMENT })).subarray(0, 900))).not.toBeNull();
  });
});
