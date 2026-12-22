import { describe, expect, it } from "vitest";
import { buildTransactionsCsv } from "@/features/settings/export";
import { mergeCategories } from "@/lib/categories";
import type { MoneyTransfer, Transaction } from "@/lib/db/schema";
import { decodeCsv, fileProblem, parseCsv } from "./csv";
import { readCsv, type ReadCsv } from "./detect";
import { categoryHistory, categorySuggester, existingEntries, findRepeated, merchantKey } from "./match";
import { buildRows, netUntil, totalsByCurrency } from "./rows";
import { parseDate, parseSignedCents } from "./values";

/** Todos los archivos son inventados: nunca extractos reales en el repositorio. */

const categories = mergeCategories();

function read(text: string): ReadCsv {
  const result = readCsv(text);
  if (!result) throw new Error("No se ha reconocido el CSV.");
  return result;
}

function movements(text: string) {
  const { table, format } = read(text);
  const { rows, issues } = buildRows(table, format, { currency: "EUR", categories });
  return { rows, issues, list: rows.map((r) => [r.date, r.kind === "income" ? r.amountCents : -r.amountCents, r.merchant]) };
}

/** Texto → bytes en Windows-1252 (los caracteres de las pruebas coinciden con Latin-1, salvo el euro). */
const windows1252 = (text: string) => Uint8Array.from(text, (c) => (c === "€" ? 0x80 : c.charCodeAt(0)));

const tx = (over: Partial<Transaction>): Transaction => ({
  id: "t1",
  userId: "u1",
  kind: "expense",
  amountCents: 1000,
  currency: "EUR",
  date: "2026-12-01",
  categoryId: "otros-gastos",
  merchant: null,
  note: null,
  paymentMethod: null,
  taxCents: null,
  receiptId: null,
  accountId: null,
  createdAt: 1,
  updatedAt: 1,
  ...over,
});

describe("archivo", () => {
  it("lee UTF-8 (con y sin BOM), UTF-16 y Windows-1252", () => {
    const text = "Descripción;Importe €\nCafé Ñandú;-1,20";
    const utf8 = new TextEncoder().encode(text);
    expect(decodeCsv(utf8)).toEqual({ text, encoding: "utf-8" });
    expect(decodeCsv(Uint8Array.from([0xef, 0xbb, 0xbf, ...utf8])).text).toBe(text);
    expect(decodeCsv(Uint8Array.from([0xff, 0xfe, ...new Uint8Array(new Uint16Array(Array.from(text, (c) => c.charCodeAt(0))).buffer)]))).toEqual({
      text,
      encoding: "utf-16",
    });
    expect(decodeCsv(windows1252(text))).toEqual({ text, encoding: "windows-1252" });
  });

  it("rechaza lo que no es un CSV aunque se llame así", () => {
    const bytes = (text: string) => new TextEncoder().encode(text);
    expect(fileProblem(bytes(""))).toBe("empty");
    expect(fileProblem(bytes("%PDF-1.7"))).toBe("pdf");
    expect(fileProblem(Uint8Array.from([0x50, 0x4b, 0x03, 0x04, 0]))).toBe("spreadsheet");
    expect(fileProblem(Uint8Array.from([0xd0, 0xcf, 0x11, 0xe0, 0]))).toBe("spreadsheet");
    expect(fileProblem(bytes("\n<html><table>"))).toBe("spreadsheet");
    expect(fileProblem(new Uint8Array(5 * 1024 * 1024 + 1))).toBe("too-big");
    expect(fileProblem(bytes("Fecha;Importe"))).toBeNull();
  });

  it("respeta comillas, separadores y saltos de línea dentro de una celda, y cuenta bien las líneas", () => {
    expect(parseCsv('a;"b;1";c\r\n\r\n"dos\nlíneas";"di ""hola""";\r\nfin;1;2', ";")).toEqual([
      { line: 1, cells: ["a", "b;1", "c"] },
      { line: 3, cells: ["dos líneas", 'di "hola"', ""] },
      { line: 5, cells: ["fin", "1", "2"] },
    ]);
  });

  it("unas comillas sin cerrar no se tragan el resto del archivo", () => {
    expect(parseCsv('01/12/2026;"Monitor 27;-100\n02/12/2026;Pan;-1', ";")).toHaveLength(2);
  });
});

describe("fechas e importes", () => {
  it.each([
    ["01/12/2026", "dmy", "2026-12-01"],
    ["1-12-26", "dmy", "2026-12-01"],
    ["01.12.2026 18:45", "dmy", "2026-12-01"],
    ["1 dic 2026", "dmy", "2026-12-01"],
    ["1 de diciembre de 2026", "dmy", "2026-12-01"],
    ["12/01/2026", "mdy", "2026-12-01"],
    ["2026-12-01T10:22:33Z", "ymd", "2026-12-01"],
    ["2026-12-01 10:22:33", "ymd", "2026-12-01"],
    ["20261201", "ymd", "2026-12-01"],
    ["31/11/2026", "dmy", null],
    ["26-12-01", "ymd", null],
    ["Saldo final", "dmy", null],
  ] as const)("fecha %s (%s) → %s", (text, order, expected) => {
    expect(parseDate(text, order)).toBe(expected);
  });

  it.each([
    ["-1.234,56 €", ",", -123456],
    ["1234,5", ",", 123450],
    ["12,50-", ",", -1250],
    ["(12,50)", ",", -1250],
    ["+12,50 EUR", ",", 1250],
    ["€ −3,20", ",", -320],
    ["1.234", ",", 123400],
    ["1.234", ".", 123],
    ["-1,234.56", ".", -123456],
    ["-.99", ".", -99],
    ["12.50", ",", null],
    ["1.23.456", ",", null],
    ["12abc34", ",", null],
    ["-", ",", null],
    ["", ",", null],
  ] as const)("importe «%s» con decimal «%s» → %s", (text, mark, expected) => {
    expect(parseSignedCents(text, mark, "EUR")).toBe(expected);
  });

  it("respeta las monedas sin decimales", () => {
    expect(parseSignedCents("-1,500", ".", "JPY")).toBe(-1500);
  });
});

describe("formatos de banco inventados", () => {
  it("punto y coma, cabecera tras los datos de la cuenta, fecha valor y saldo", () => {
    const csv = [
      "Movimientos de la cuenta;;;;",
      "Titular;PERSONA INVENTADA;;;",
      "Fecha de consulta;22/12/2026;;;",
      "",
      "F. VALOR;F. OPERACIÓN;CONCEPTO;IMPORTE (€);SALDO (€)",
      "03/12/2026;02/12/2026;COMPRA TARJ. 5402XXXXXXXX1234 SUPER EJEMPLO, VALENCIA;-1.045,30;2.954,70",
      "01/12/2026;01/12/2026;NOMINA EMPRESA FICTICIA;2.000,00;4.000,00",
    ].join("\r\n");
    const { separator, format, table } = read(csv);
    expect(separator).toBe(";");
    expect(table.header?.[1]).toBe("F. OPERACIÓN");
    expect(format).toMatchObject({ columns: { date: 1, concept: 2, amount: 3, balance: 4 }, dateOrder: "dmy", decimal: ",", positiveIsExpense: false });
    expect(movements(csv).list).toEqual([
      ["2026-12-02", -104530, "COMPRA TARJ. 5402XXXXXXXX1234 SUPER EJEMPLO, VALENCIA"],
      ["2026-12-01", 200000, "NOMINA EMPRESA FICTICIA"],
    ]);
  });

  it("columnas de cargo y abono, con ceros o celdas vacías en la otra", () => {
    const csv = "Fecha;Descripción;Cargo;Abono;Saldo\n05/11/26;Recibo luz;60,10;;939,90\n04/11/26;Devolución;0,00;15,00;1000,00\n03/11/26;Comisión;-3,00;0,00;985,00";
    expect(read(csv).format.columns).toEqual({ date: 0, concept: 1, debit: 2, credit: 3, balance: 4 });
    expect(movements(csv).list).toEqual([
      ["2026-11-05", -6010, "Recibo luz"],
      ["2026-11-04", 1500, "Devolución"],
      ["2026-11-03", -300, "Comisión"],
    ]);
  });

  it("comas y punto decimal, con fecha y hora", () => {
    const csv = 'Type,Started Date,Completed Date,Description,Amount,Currency,Balance\nCard Payment,2026-12-01 10:00:00,2026-12-02 08:00:00,"Bar, Ejemplo",-4.50,EUR,95.50\nTopup,2026-11-30 09:00:00,2026-11-30 09:00:01,Recarga,100.00,EUR,100.00';
    const { separator, format } = read(csv);
    expect(separator).toBe(",");
    expect(format.columns).toMatchObject({ date: 2, concept: 3, amount: 4, currency: 5, balance: 6 });
    // "Card Payment" no dice si es gasto o ingreso: manda el signo.
    expect(format.columns.kind).toBeUndefined();
    expect(movements(csv).list).toEqual([
      ["2026-12-02", -450, "Bar, Ejemplo"],
      ["2026-11-30", 10000, "Recarga"],
    ]);
  });

  it("tabuladores y columna Debe/Haber", () => {
    const csv = "Fecha\tConcepto\tImporte\tD/H\n01-12-2026\tAlquiler\t700,00\tD\n02-12-2026\tBizum recibido\t20,00\tH";
    expect(read(csv).separator).toBe("\t");
    expect(movements(csv).list).toEqual([
      ["2026-12-01", -70000, "Alquiler"],
      ["2026-12-02", 2000, "Bizum recibido"],
    ]);
  });

  it("sin cabecera, deduce las columnas por su contenido", () => {
    const csv = "15/10/2026;15/10/2026;2100;Farmacia inventada;-8,75;1.200,00\n14/10/2026;14/10/2026;2100;Panadería inventada;-2,10;1.208,75";
    const { table, format } = read(csv);
    expect(table.header).toBeNull();
    expect(format.columns).toMatchObject({ date: 0, concept: 3, amount: 4 });
    expect(movements(csv).list[0]).toEqual(["2026-10-15", -875, "Farmacia inventada"]);
  });

  it("extracto de tarjeta: compras sin signo y devoluciones en negativo o todo positivo", () => {
    expect(read("Fecha;Comercio;Importe\n01/12/2026;Tienda;30,00\n02/12/2026;Café;1,50").format.positiveIsExpense).toBe(true);
    expect(movements("Fecha;Comercio;Importe\n01/12/2026;Tienda;30,00").list).toEqual([["2026-12-01", -3000, "Tienda"]]);
    const { table, format } = read("Fecha;Comercio;Importe\n01/12/2026;Tienda;30,00\n02/12/2026;Tienda;-10,00");
    expect(format.positiveIsExpense).toBe(false);
    const { rows } = buildRows(table, { ...format, positiveIsExpense: true }, { currency: "EUR", categories });
    expect(rows.map((r) => r.kind)).toEqual(["expense", "income"]);
  });

  it("fechas de mes primero cuando ninguna cuadra al revés, y «sep=» de Excel", () => {
    const { separator, format } = read("sep=,\r\nDate,Description,Amount\r\n12/25/2026,Regalo,-20.00\r\n12/01/2026,Pan,-1.00");
    expect(separator).toBe(",");
    expect(format).toMatchObject({ dateOrder: "mdy", decimal: "." });
  });

  it("las filas que no se entienden se apartan con su línea y su motivo, sin perder las demás", () => {
    const { rows, issues } = movements(
      ["Fecha;Concepto;Cargo;Abono", "01/12/2026;Bien;1,00;", "32/12/2026;Fecha rara;1,00;", "02/12/2026;Sin importe;;", "03/12/2026;Doble;1,00;2,00", "04/12/2026;Cero;0,00;0,00", "05/12/2026;Letras;uno;", "Total;;5,00;2,00"].join("\n"),
    );
    expect(rows.map((r) => r.merchant)).toEqual(["Bien"]);
    expect(issues.map((i) => [i.line, i.problem])).toEqual([[3, "date"], [4, "amount"], [5, "both"], [6, "zero"], [7, "amount"], [8, "date"]]);
  });

  it("un texto cualquiera no se hace pasar por un extracto", () => {
    expect(readCsv("hola\nesto no es una tabla")).toBeNull();
    expect(readCsv("")).toBeNull();
  });
});

describe("CSV exportado por Velora", () => {
  const custom = { id: "c1", userId: "u1", kind: "expense" as const, name: "Gimnasio", icon: "dumbbell", color: "#00b4d8", createdAt: 1 };
  const original = [
    tx({ id: "a", amountCents: 123456, date: "2026-12-03", categoryId: "supermercado", merchant: 'Súper "Ñ"; barrio', note: "=1+1", paymentMethod: "direct_debit", taxCents: 2100, accountId: "acc" }),
    tx({ id: "b", kind: "income", amountCents: 5, date: "2026-12-02", categoryId: "nomina", note: "línea 1" }),
    tx({ id: "c", amountCents: 1500, currency: "JPY", date: "2026-02-28", categoryId: "c1", merchant: "-Oferta", paymentMethod: "bizum" }),
  ];

  it.each(["es", "en"] as const)("vuelve con los mismos datos (%s)", (lang) => {
    const bytes = new TextEncoder().encode(buildTransactionsCsv(original, [custom], [{ id: "acc", name: "Nómina" }], lang));
    const { table, format } = read(decodeCsv(bytes).text);
    const { rows, issues } = buildRows(table, format, { currency: "EUR", categories: mergeCategories([custom]) });
    expect(issues).toEqual([]);
    expect(
      rows.map(({ kind, amountCents, currency, date, categoryId, merchant, note, paymentMethod, taxCents, account }) => ({
        kind, amountCents, currency, date, categoryId, merchant, note, paymentMethod, taxCents, account,
      })),
    ).toEqual(
      original.map(({ kind, amountCents, currency, date, categoryId, merchant, note, paymentMethod, taxCents, accountId }) => ({
        kind, amountCents, currency, date, categoryId, merchant, note, paymentMethod, taxCents, account: accountId ? "Nómina" : "",
      })),
    );
  });

  it("al volver a la misma cuenta, todo sale como repetido", () => {
    const { table, format } = read(decodeCsv(new TextEncoder().encode(buildTransactionsCsv(original, [custom]))).text);
    const { rows } = buildRows(table, format, { currency: "EUR", categories });
    expect(findRepeated(rows, existingEntries(original, []), null).size).toBe(3);
  });
});

describe("categoría sugerida", () => {
  it("reconoce el comercio dentro del texto del banco", () => {
    expect(merchantKey("COMPRA TARJ. 5402XXXXXXXX1234 SÚPER EJEMPLO, VALENCIA 01/12")).toBe("super ejemplo valencia");
    expect(merchantKey("Pago móvil en O2")).toBe("o2");
    expect(merchantKey("BIZUM")).toBe("bizum");
    expect(merchantKey(null)).toBe("");
  });

  it("usa la categoría más frecuente de ese comercio y nunca «Otros» ni la de otro tipo", () => {
    const suggest = categorySuggester(
      categoryHistory([
        tx({ merchant: "Super Ejemplo", categoryId: "supermercado" }),
        tx({ merchant: "super ejemplo", categoryId: "supermercado" }),
        tx({ merchant: "Super Ejemplo", categoryId: "regalos", date: "2026-12-20" }),
        tx({ merchant: "Quiosco", categoryId: "otros-gastos" }),
      ]),
    );
    expect(suggest(merchantKey("COMPRA EN SUPER EJEMPLO VALENCIA"), "expense")).toBe("supermercado");
    expect(suggest(merchantKey("SUPER EJEMPLO"), "income")).toBeNull();
    expect(suggest(merchantKey("Superejemplos"), "expense")).toBeNull();
    expect(suggest(merchantKey("Quiosco"), "expense")).toBeNull();
    expect(suggest("", "expense")).toBeNull();
  });
});

describe("posibles repetidos", () => {
  const file = (lines: string[]) => movements(["Fecha;Concepto;Importe;Saldo", ...lines].join("\n")).rows;

  it("cada apunte explica una sola fila", () => {
    const rows = file(["01/12/2026;Metro;-1,50;10,00", "01/12/2026;Metro;-1,50;8,50"]);
    expect([...findRepeated(rows, existingEntries([tx({ amountCents: 150, merchant: "metro" })], []), null).keys()]).toEqual([0]);
  });

  it("con varias del mismo importe, señala la del mismo comercio", () => {
    const rows = file(["01/12/2026;Café;-5,00;10,00", "01/12/2026;Farmacia;-5,00;5,00"]);
    expect([...findRepeated(rows, existingEntries([tx({ amountCents: 500, merchant: "Farmacia" })], []), null).keys()]).toEqual([1]);
  });

  it("acepta un par de días de diferencia solo si es el mismo comercio", () => {
    const rows = file(["03/12/2026;COMPRA EN LIBRERIA INVENTADA;-20,00;1,00", "03/12/2026;Otra cosa;-7,00;1,00"]);
    const existing = existingEntries([tx({ amountCents: 2000, merchant: "Librería inventada" }), tx({ amountCents: 700, merchant: "Pan" })], []);
    expect([...findRepeated(rows, existing, null)]).toEqual([[0, "2026-12-01"]]);
  });

  it("ignora lo apuntado en otra cuenta y reconoce los traspasos de la elegida", () => {
    const rows = file(["01/12/2026;Compra;-10,00;1,00", "01/12/2026;Traspaso;-50,00;1,00"]);
    const transfer: MoneyTransfer = {
      id: "tr", userId: "u1", fromAccountId: "a", toAccountId: "b", amountCents: 5000, currency: "EUR", receivedCents: 5000, receivedCurrency: "EUR",
      date: "2026-12-01", note: null, createdAt: 1, updatedAt: 1,
    };
    const existing = existingEntries([tx({ accountId: "b" })], [transfer]);
    expect([...findRepeated(rows, existing, "a").keys()]).toEqual([1]);
    expect([...findRepeated(rows, existing, "b").keys()]).toEqual([0]);
  });

  it("dos filas idénticas, saldo incluido, son la misma; sin saldo pueden ser dos compras", () => {
    const same = file(["01/12/2026;Metro;-1,50;10,00", "01/12/2026;Metro;-1,50;10,00"]);
    expect([...findRepeated(same, [], null).keys()]).toEqual([1]);
    const { rows } = movements("Fecha;Concepto;Importe\n01/12/2026;Metro;-1,50\n01/12/2026;Metro;-1,50");
    expect(findRepeated(rows, [], null).size).toBe(0);
  });
});

describe("totales", () => {
  it("suma por moneda y deja lo futuro fuera del saldo de hoy", () => {
    const rows = [
      { date: "2026-12-01", kind: "income" as const, amountCents: 1000, currency: "EUR" },
      { date: "2026-12-02", kind: "expense" as const, amountCents: 300, currency: "EUR" },
      { date: "2026-12-30", kind: "expense" as const, amountCents: 50, currency: "EUR" },
      { date: "2026-12-02", kind: "expense" as const, amountCents: 7, currency: "USD" },
    ];
    expect(totalsByCurrency(rows)).toEqual([
      { currency: "EUR", incomeCents: 1000, expenseCents: 350 },
      { currency: "USD", incomeCents: 0, expenseCents: 7 },
    ]);
    expect(netUntil(rows.slice(0, 3), "2026-12-22")).toBe(700);
  });
});
