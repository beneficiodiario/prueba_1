import { utils, write } from "@e965/xlsx";
import { describe, expect, it } from "vitest";
import { mergeCategories } from "@/lib/categories";
import { decodeCsv } from "./csv";
import { readCsv, type ReadTable } from "./detect";
import { fileKind } from "./file-kind";
import { readTables } from "./read-tables";
import { buildRows, fileAccounts } from "./rows";

/** Las cabeceras son las de cada entidad (con su fuente en `banks.ts` o aquí); los movimientos, inventados. */

type Cell = string | number | null;

const serial = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / 86_400_000 + 25_569;

/** Libro de una hoja. Los números de la columna `dates` son fechas. */
function workbook(rows: Cell[][], { sheet = "Hoja1", dates = "" } = {}): Uint8Array {
  const book = utils.book_new();
  const cells = utils.aoa_to_sheet(rows);
  for (const [ref, cell] of Object.entries(cells)) if (dates.includes(ref[0]) && cell.t === "n") cell.z = "dd/mm/yyyy";
  utils.book_append_sheet(book, cells, sheet);
  return new Uint8Array(write(book, { type: "array", bookType: "xlsx" }) as ArrayBuffer);
}

function result({ table, format, bank }: ReadTable) {
  const { rows, issues } = buildRows(table, format, { currency: "EUR", categories: mergeCategories() });
  return { bank, list: rows.map((r) => [r.date, r.kind === "income" ? r.amountCents : -r.amountCents, r.merchant, r.note]), issues: issues.map((i) => i.problem) };
}

const fromSheet = async (rows: Cell[][], options?: { sheet?: string; dates?: string }) => result((await readTables(workbook(rows, options), "zip"))[0]);

function fromCsv(text: string) {
  const read = readCsv(text);
  if (!read) throw new Error("No se ha reconocido el CSV.");
  return result(read);
}

describe("entidades reconocidas por su cabecera", () => {
  it("BBVA: empieza en la columna B y repite Divisa", async () => {
    const rows: Cell[][] = [
      [null, "Últimos movimientos"],
      [null, "Fecha de generación:", "05/12/2026"],
      [],
      [null, "F.Valor", "Fecha", "Concepto", "Movimiento", "Importe", "Divisa", "Disponible", "Divisa", "Observaciones"],
      [null, "03/12/2026", "02/12/2026", "Super ejemplo", "Pago con tarjeta", -12.5, "EUR", 87.5, "EUR", "4940 0000 0000 0000 SUPER"],
    ];
    expect(await fromSheet(rows, { sheet: "Informe BBVA" })).toEqual({ bank: "BBVA", list: [["2026-12-02", -1250, "Super ejemplo", "Pago con tarjeta"]], issues: [] });
  });

  it("Santander: sus dos Excel", async () => {
    expect(await fromSheet([["FECHA OPERACIÓN", "FECHA VALOR", "CONCEPTO", "IMPORTE EUR", "SALDO"], ["02/12/2026", "02/12/2026", "Pago Móvil En Bar", -1234.5, 10]])).toEqual({
      bank: "Santander",
      list: [["2026-12-02", -123_450, "Pago Móvil En Bar", null]],
      issues: [],
    });
    const rows: Cell[][] = [["Cuenta", "Cuenta inventada"], [], ["Fecha operación", "Fecha valor", "Concepto", "Importe", null, "Saldo", "Divisa"], ["02/12/2026", "03/12/2026", "Bizum", "−1.234,56 €", null, "10,00 €", "EUR"]];
    const read = await fromSheet(rows, { sheet: "Movimientos de tu cuenta" });
    expect(read).toEqual({ bank: "Santander", list: [["2026-12-02", -123_456, "Bizum", null]], issues: [] });
    // Con otra hoja se lee igual, pero esos títulos los puede usar cualquiera.
    expect(await fromSheet(rows)).toEqual({ ...read, bank: null });
  });

  it("CaixaBank: el corto, con las fechas como número, y el detallado, sin signo", async () => {
    const short: Cell[][] = [
      ["Movimientos de la cuenta inventada"],
      ["Importes expresados en euros"],
      ["Fecha", "Fecha valor", "Movimiento", "Más datos", "Importe", "Saldo"],
      [serial("2026-12-02"), serial("2026-12-02"), "TRANSFER INMEDIATA", "ALGUIEN INVENTADO", 50, 100],
      [serial("2026-12-01"), serial("2026-12-01"), "SUPER EJEMPLO", null, -20.05, 50],
    ];
    expect(await fromSheet(short, { dates: "AB" })).toEqual({
      bank: "CaixaBank",
      list: [["2026-12-02", 5000, "TRANSFER INMEDIATA", "ALGUIEN INVENTADO"], ["2026-12-01", -2005, "SUPER EJEMPLO", null]],
      issues: [],
    });
    const complementary = Array.from({ length: 10 }, (_, i) => `Concepto complementario ${i + 1}`);
    const long: Cell[][] = [
      ["Número de cuenta", "Oficina", "Divisa", "F. Operación", "F. Valor", "Ingreso (+)", "Gasto (-)", "Saldo (+)", "Saldo (-)", "Concepto común", "Concepto propio", "Referencia 1", "Referencia 2", ...complementary],
      ["ES0000000000000000000000", "0001", "EUR", "02/12/2026", "02/12/2026", null, "1.020,05", "100,00", null, "12", "345", "REF", null, "SUPER EJEMPLO", "VALENCIA"],
      ["ES0000000000000000000000", "0001", "EUR", "01/12/2026", "01/12/2026", "50,00", null, "120,05", null, "04", "002", "REF", null, "BIZUM RECIBIDO"],
    ];
    expect(await fromSheet(long)).toEqual({
      bank: "CaixaBank",
      list: [["2026-12-02", -102_005, "SUPER EJEMPLO", "VALENCIA"], ["2026-12-01", 5000, "BIZUM RECIBIDO", null]],
      issues: [],
    });
  });

  it("imagin", () => {
    expect(fromCsv("IBAN;ES0000000000000000000000\nConcepto;Fecha;Importe;Saldo\nSUPER EJEMPLO;02/12/2026;-1.234,56EUR;100,00EUR")).toEqual({ bank: "imagin", list: [["2026-12-02", -123_456, "SUPER EJEMPLO", null]], issues: [] });
  });

  it("Sabadell", async () => {
    const rows: Cell[][] = [["Cuenta:", "inventada"], ["Divisa:", "EUR"], [], ["F. Operativa", "Concepto", "F. Valor", "Importe", "Saldo", "Referencia 1", "Referencia 2"], ["02/12/2026", "RECIBO LUZ", "02/12/2026", -60.1, 10, "0000", null]];
    expect(await fromSheet(rows)).toEqual({ bank: "Sabadell", list: [["2026-12-02", -6010, "RECIBO LUZ", null]], issues: [] });
  });

  it.each([
    ["la actual", [], ["SALDO (€)"]],
    ["la que lleva IMAGEN", ["IMAGEN"], ["SALDO (€)"]],
    ["la que deja ese título vacío", [""], ["SALDO (€)"]],
    ["la que no trae saldo", [], []],
  ])("ING: %s", async (_, image, balance) => {
    const rows: Cell[][] = [
      ["Movimientos de la Cuenta"],
      ["F. VALOR", "CATEGORÍA", "SUBCATEGORÍA", "DESCRIPCIÓN", "COMENTARIO", ...image, "IMPORTE (€)", ...balance],
      [serial("2026-12-02"), "Compras", "Online", "Pago en TIENDA", "regalo", ...image.map(() => "No"), -12.99, ...balance.map(() => 100)],
    ];
    expect(await fromSheet(rows, { dates: "A" })).toMatchObject({ bank: "ING", list: [["2026-12-02", -1299, "Pago en TIENDA", "regalo"]] });
  });

  it("Bankinter: no confunde la tabla de los pendientes, que va antes", async () => {
    const rows: Cell[][] = [
      ["MOVIMIENTOS DE LA CUENTA inventada"],
      ["MOVIMIENTOS PENDIENTES"],
      ["Fecha", "Descripción", "Importe", "Divisa"],
      ["05/12/2026", "Compra pendiente", -5, "EUR"],
      ["MOVIMIENTOS"],
      ["Fecha contable", "Fecha valor", "Descripción", "Importe", "Saldo", "Divisa"],
      ["02/12/2026", "02/12/2026", "Recibo gimnasio", -30, 70, "EUR"],
    ];
    expect(await fromSheet(rows, { sheet: "Movimientos" })).toEqual({ bank: "Bankinter", list: [["2026-12-02", -3000, "Recibo gimnasio", null]], issues: [] });
  });

  it("Unicaja, en CSV y con las primeras columnas", async () => {
    const header = "Fecha de operación,Fecha valor,Concepto,Importe,Divisa,Saldo,Divisa,Nº mov,Oficina ,Categoría,Código Devolución,Concepto Devolución";
    expect(fromCsv(`${header}\n02/12/2026,02/12/2026,SUPER EJEMPLO,-12.50,EUR,87.50,EUR,12,0001,Alimentación,,`)).toEqual({ bank: "Unicaja", list: [["2026-12-02", -1250, "SUPER EJEMPLO", null]], issues: [] });
    expect((await fromSheet([header.split(",").slice(0, 8), [serial("2026-12-02"), serial("2026-12-02"), "PAN", -1, "EUR", 1, "EUR", 3]], { dates: "AB" })).bank).toBe("Unicaja");
  });

  it("Abanca", () => {
    const csv = "Cuenta;inventada\n\nF. VALOR;F. CONTABLE;F. OPERACIÓN;TIPO OPERACIÓN;DESCRIPCIÓN;REFERENCIA;IMPORTE;SALDO;DIVISA\n2026-12-03;2026-12-02;2026-12-01;COMPRA;SUPER EJEMPLO;0001;-1.225,05;100,00;EUR";
    expect(fromCsv(csv)).toEqual({ bank: "Abanca", list: [["2026-12-01", -122_505, "SUPER EJEMPLO", "COMPRA"]], issues: [] });
  });

  it.each([["Fecha Oper", "02-12-2026"], ["Fecha Operacion", "02/12/2026"]])("Ibercaja (%s): el comercio está en la descripción", async (title, date) => {
    const rows: Cell[][] = [["Consulta Movimientos"], [], ["Nº Orden", title, "Fecha Valor", "Concepto", "Descripción", "Referencia", "Importe", "Saldo"], [1, date, date, "TARJETA VISA", "SUPER EJEMPLO", "0", -9.5, 10]];
    expect(await fromSheet(rows)).toEqual({ bank: "Ibercaja", list: [["2026-12-02", -950, "SUPER EJEMPLO", "TARJETA VISA"]], issues: [] });
  });

  it("N26", () => {
    const csv = `"Booking Date","Value Date","Partner Name","Partner Iban",Type,"Payment Reference","Account Name","Amount (EUR)","Original Amount","Original Currency","Exchange Rate"\n2026-12-02,2026-12-02,"Tienda Ejemplo",,Presentment,,"Cuenta principal",-12.34,-13.00,USD,1.05`;
    expect(fromCsv(csv)).toEqual({ bank: "N26", list: [["2026-12-02", -1234, "Tienda Ejemplo", null]], issues: [] });
  });

  it("Revolut: aparta lo que no se completó, separa las huchas y arregla las tildes de su Excel", async () => {
    const rows: Cell[][] = [
      ["Tipo", "Producto", "Fecha de inicio", "Fecha de finalizaciÃ³n", "DescripciÃ³n", "Importe", "ComisiÃ³n", "Divisa", "State", "Saldo"],
      ["Pago con tarjeta", "Actual", "2026-12-01 10:00:00", "2026-12-02 08:00:00", "CafeterÃ­a Ã‘andÃº", -3.2, 0, "EUR", "COMPLETADO", 96.8],
      ["Pago con tarjeta", "Actual", "2026-12-03 10:00:00", null, "Hotel", -100, 0, "EUR", "PENDIENTE", null],
      ["Transferir", "Ahorros", "2026-12-03 10:00:00", "2026-12-03 10:00:00", "A la hucha", 5, 0, "EUR", "COMPLETADO", 5],
    ];
    const [read] = await readTables(workbook(rows), "zip");
    expect(result(read)).toEqual({ bank: "Revolut", list: [["2026-12-02", -320, "Cafetería Ñandú", null], ["2026-12-03", 500, "A la hucha", null]], issues: ["status"] });
    expect(fileAccounts(read.table, read.format.columns)).toEqual(["Actual", "Ahorros"]);

    const csv = "Type,Product,Started Date,Completed Date,Description,Amount,Fee,Currency,State,Balance\nCARD_PAYMENT,Current,2026-12-01 10:00:00,2026-12-02 08:00:00,Shop,-3.20,0.00,EUR,COMPLETED,96.80\nCARD_PAYMENT,Current,2026-12-01 10:00:00,2026-12-02 08:00:00,Shop,-9.00,0.00,EUR,REVERTED,";
    expect(fromCsv(csv)).toEqual({ bank: "Revolut", list: [["2026-12-02", -320, "Shop", null]], issues: ["status"] });
  });

  it("Wise", () => {
    const header = `"TransferWise ID",Date,"Date Time",Amount,Currency,Description,"Payment Reference","Running Balance","Exchange From","Exchange To","Exchange Rate","Payer Name","Payee Name","Payee Account Number",Merchant,"Card Last Four Digits","Card Holder Full Name",Attachment,Note,"Total fees","Exchange To Amount","Transaction Type","Transaction Details Type"`;
    expect(fromCsv(`${header}\nCARD-1,05-12-2026,"05-12-2026 10:00:00.000",-4.50,EUR,"Card transaction",,95.50,,,,,,,Tienda,0000,,,,0.00,,DEBIT,CARD`)).toEqual({
      bank: "Wise",
      list: [["2026-12-05", -450, "Card transaction", null]],
      issues: [],
    });
  });
});

describe("cabeceras comprobadas que no dicen de quién son", () => {
  it.each([
    // https://github.com/s-nt-s/bank-to-sql/blob/77c50e56c5/core/reader/myinvestor_csv.py
    // https://github.com/ItsShunya/finance-tracker/blob/dc8761967b/src/importers/myinvestor/__init__.py
    ["MyInvestor", "Fecha de operación;Fecha de valor;Concepto;Importe;Divisa\n02/12/2026;03/12/2026;SUPER EJEMPLO;-1.234,56;EUR"],
    // https://github.com/AlexFJ498/expense-tracker/blob/1fbfd0e906/src-tauri/src/imports/kutxabank.rs
    // https://github.com/KashaMalaga/KashaFlow/blob/a4058e7a06/tests/kutxabank-import.test.ts
    ["Kutxabank", "fecha;concepto;fecha valor;importe;saldo\n02/12/2026;SUPER EJEMPLO;03/12/2026;-1.234,56;1.001.489,04"],
  ])("%s", (_, csv) => {
    expect(fromCsv(csv)).toEqual({ bank: null, list: [["2026-12-02", -123_456, "SUPER EJEMPLO", null]], issues: [] });
  });

  it("Openbank: una página web con una celda vacía entre cada columna", async () => {
    // https://github.com/aplaza90/facturator/blob/d5a0b1976f/tests/data/movs_feb.xls
    // https://github.com/KashaMalaga/KashaFlow/blob/a4058e7a06/tests/openbank-import.test.ts
    const row = (cells: string[]) => `<tr>${cells.map((cell) => `<td id="TDSeparadorInicial" /><td><font>${cell}</font></td>`).join("")}</tr>`;
    const html = `<html><head><meta charset="iso-8859-1"></head><body><table>${row(["Número de cuenta", "inventada"])}${row(["Fecha Operación", "Fecha Valor", "Concepto", "Importe", "Saldo"])}${row(["02/12/2026", "03/12/2026", "COMPRA EN PEÑA", "-1.234,56", "10,00"])}</table></body></html>`;
    const bytes = Uint8Array.from(html, (c) => c.charCodeAt(0));
    expect(decodeCsv(bytes).encoding).toBe("windows-1252");
    expect(result((await readTables(bytes, fileKind(bytes)))[0])).toEqual({ bank: null, list: [["2026-12-02", -123_456, "COMPRA EN PEÑA", null]], issues: [] });
  });
});
