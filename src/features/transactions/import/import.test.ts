import { describe, expect, it } from "vitest";
import { createRuleEngine } from "@/features/rules/apply";
import { buildTransactionsCsv } from "@/features/settings/export";
import { mergeCategories } from "@/lib/categories";
import type { MoneyTransfer, Transaction, TransactionRule } from "@/lib/db/schema";
import { decodeCsv, parseCsv } from "./csv";
import { isDirectionUnclear, readCsv, type ReadTable } from "./detect";
import { MAX_COLUMNS, MAX_FILE_ROWS } from "./limits";
import { categoryHistory, categorySuggester, existingEntries, findRepeated, labelRows, merchantKey, withSuggestions } from "./match";
import { balanceEffect, buildRows, coverageOf, fileAccounts, netUntil, totalsByCurrency } from "./rows";
import { currencyOfAmount, parseCurrency, parseDate, parseSignedCents } from "./values";

/** Todos los archivos son inventados: nunca extractos reales en el repositorio. */

const categories = mergeCategories();

function read(text: string): ReadTable {
  const result = readCsv(text);
  if (!result) throw new Error("No se ha reconocido el CSV.");
  return result;
}

function movements(text: string, currency = "EUR") {
  const { table, format } = read(text);
  const { rows, issues } = buildRows(table, format, { currency, categories });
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
    expect(issues.map((i) => [i.line, i.problem])).toEqual([[3, "date"], [4, "amount"], [5, "both"], [6, "zero"], [7, "amount"], [8, "total"]]);
  });

  it("una fila con más celdas que la cabecera es un error: sin comillas, «-4,50» se leería como -4", () => {
    const { list, issues } = movements('Fecha,Concepto,Importe,Saldo\n01/12/2026,Bar,-4,50,95,50\n01/12/2026,Pan,"-1,20","94,30"\n01/12/2026,Luz,"-2,00","92,30",,');
    expect(list).toEqual([["2026-12-01", -120, "Pan"], ["2026-12-01", -200, "Luz"]]);
    expect(issues.map((i) => [i.line, i.problem])).toEqual([[2, "cells"]]);
    // Sin cabecera manda el número de celdas que más se repite.
    expect(movements("01/12/2026;Pan;-1,20\n02/12/2026;Luz;-2,00\n03/12/2026;Bar;de Pepe;-3,00").issues.map((i) => i.problem)).toEqual(["cells"]);
  });

  it("con cabeceras en inglés, el concepto es el nombre del otro titular y no su IBAN", () => {
    const csv = 'Booking Date,Value Date,Partner Name,Partner Iban,Type,Payment Reference,Account Name,Amount (EUR)\n2026-12-01,2026-12-01,Bar,ES0000000000000000000000,Presentment,Ref 1,Principal,-12.50';
    const { rows } = movements(csv);
    expect(rows[0]).toMatchObject({ merchant: "Bar", note: "Ref 1", amountCents: 1250, kind: "expense" });
    // Tampoco si la columna se llama de otra forma o el archivo no trae cabecera.
    expect(read("Fecha;Beneficiario;Importe;Texto\n01/12/2026;ES00 0000 0000 0000 0000 0000;-1,00;Pan").format.columns.concept).toBe(3);
    expect(read("Fecha;Beneficiario IBAN;Beneficiario;Importe\n01/12/2026;***0000 de la otra persona;Pan;-1,00").format.columns.concept).toBe(2);
    expect(read("01/12/2026;ES0000000000000000000000;Pan;-1,00\n02/12/2026;ES0000000000000000000000;Luz;-2,00").format.columns.concept).toBe(2);
  });

  it("un texto cualquiera no se hace pasar por un extracto", () => {
    expect(readCsv("hola\nesto no es una tabla")).toBeNull();
    expect(readCsv("")).toBeNull();
  });
});

describe("gasto o ingreso", () => {
  const unclear = (text: string) => {
    const { table, format } = read(text);
    return isDirectionUnclear(table, format);
  };

  it("en una cuenta con saldo, lo positivo es ingreso aunque no haya ningún gasto, y se pregunta", () => {
    const csv = "Fecha;Concepto;Importe;Saldo\n02/12/2026;ABONO INTERESES;1,50;1.201,50\n01/12/2026;TRASPASO RECIBIDO;200,00;1.200,00";
    expect(movements(csv).list).toEqual([["2026-12-02", 150, "ABONO INTERESES"], ["2026-12-01", 20000, "TRASPASO RECIBIDO"]]);
    expect(unclear(csv)).toBe(true);
  });

  it("un «+» escrito es un ingreso, y no hay nada que preguntar", () => {
    const csv = "Fecha;Concepto;Importe\n01/12/2026;Nómina;+2.000,00";
    expect(movements(csv).list).toEqual([["2026-12-01", 200000, "Nómina"]]);
    expect(unclear(csv)).toBe(false);
  });

  it("se pregunta si casi todo es positivo sin más pistas (una tarjeta con su pago), y no si está claro", () => {
    expect(unclear("Fecha;Comercio;Importe\n01/12/2026;Tienda;30,00\n02/12/2026;Café;1,50\n03/12/2026;Pago recibido;-31,50")).toBe(true);
    expect(unclear("Fecha;Comercio;Importe\n01/12/2026;Tienda;30,00")).toBe(true);
    expect(unclear("Fecha;Comercio;Importe\n01/12/2026;Tienda;30,00\n03/12/2026;Pago recibido;-30,00")).toBe(true);
    expect(unclear("Fecha;Concepto;Importe\n01/12/2026;Tienda;-30,00\n02/12/2026;Café;-1,50\n03/12/2026;Nómina;1.000,00")).toBe(false);
    expect(unclear("Fecha;Concepto;Importe;Saldo\n01/12/2026;Nómina;30,00;30,00\n02/12/2026;Bizum;1,50;31,50\n03/12/2026;Pan;-1,00;30,50")).toBe(false);
    expect(unclear("Fecha;Concepto;Cargo;Abono\n01/12/2026;Tienda;30,00;")).toBe(false);
    expect(unclear("Fecha;Concepto;Importe;D/H\n01/12/2026;Tienda;30,00;D")).toBe(false);
  });

  it("si los importes llevan signo, manda sobre la columna de tipo", () => {
    const csv = "Fecha;Tipo;Concepto;Importe\n01/12/2026;Pago;Devolución;+10,00\n02/12/2026;Pago;Tienda;-5,00";
    expect(read(csv).format.columns.kind).toBe(1);
    expect(movements(csv).list).toEqual([["2026-12-01", 1000, "Devolución"], ["2026-12-02", -500, "Tienda"]]);
  });

  it("sin signos, un tipo que no se reconoce es un error y no un ingreso", () => {
    const { list, issues } = movements("Fecha;Tipo;Concepto;Importe\n01/12/2026;Cargo;Tienda;10,00\n02/12/2026;Abono;Nómina;5,00\n03/12/2026;Comisión;Banco;3,00");
    expect(list).toEqual([["2026-12-01", -1000, "Tienda"], ["2026-12-02", 500, "Nómina"]]);
    expect(issues.map((i) => i.problem)).toEqual(["kind"]);
  });
});

describe("moneda", () => {
  const currencies = (text: string, currency = "EUR") => movements(text, currency).rows.map((r) => r.currency);

  it("respeta la escrita junto al importe o en el título de la columna", () => {
    expect(currencies("Fecha;Concepto;Importe\n01/12/2026;Hotel;-100,00 USD\n02/12/2026;Pan;-1,00 €\n03/12/2026;Té;-2,00")).toEqual(["USD", "EUR", "EUR"]);
    expect(currencies("Fecha;Concepto;Importe (USD);Saldo\n01/12/2026;Hotel;-100,00;5,00")).toEqual(["USD"]);
    expect(currencies("Fecha;Concepto;IMPORTE EUR;Saldo\n01/12/2026;Hotel;-100,00;5,00", "USD")).toEqual(["EUR"]);
    expect(currencies("Fecha;Concepto;Importe\n01/12/2026;Tacos;$ -100,00", "MXN")).toEqual(["MXN"]);
    expect(movements("Fecha;Concepto;Importe\n01/12/2026;Sushi;-1.500 JPY").rows[0].amountCents).toBe(1500);
  });

  it("si no la conoce o se contradice con la columna de moneda, es un error", () => {
    const { rows, issues } = movements("Fecha;Concepto;Importe;Moneda\n01/12/2026;Uno;-1,00 USD;EUR\n02/12/2026;Dos;-1,00 XYZ;\n03/12/2026;Tres;-1,00 USD;USD");
    expect(rows.map((r) => r.merchant)).toEqual(["Tres"]);
    expect(issues.map((i) => i.problem)).toEqual(["currency", "currency"]);
  });
});

describe("archivos enormes", () => {
  it("lee hasta un tope de filas y avisa de que hay más", () => {
    const file = (n: number) => `Fecha;Concepto;Importe\n${"01/12/2026;Pan;-1,00\n".repeat(n)}`;
    expect(read(file(MAX_FILE_ROWS))).toMatchObject({ table: { truncated: false, rows: { length: MAX_FILE_ROWS } } });
    expect(read(file(MAX_FILE_ROWS + 1))).toMatchObject({ table: { truncated: true, rows: { length: MAX_FILE_ROWS } } });
  });

  it("no ofrece más columnas de la cuenta ni lee como fecha o importe una celda larguísima", () => {
    expect(read(`Fecha;Importe${";x".repeat(500)}\n01/12/2026;-1,00`).table.columnCount).toBe(MAX_COLUMNS);
    expect(parseSignedCents("0".repeat(1_000_000), ",", "EUR")).toBeNull();
    expect(parseDate(`${"0".repeat(1_000_000)}1/12/2026`, "dmy")).toBeNull();
  });

  it("sugerir categorías no compara cada fila con todo el historial", () => {
    // Letras según el número: cada comercio es distinto de los demás.
    const name = (n: number) => Array.from(String(n), (d) => "abcdefghij"[Number(d)]).join("");
    const { rows } = movements(`Fecha;Concepto;Importe\n${Array.from({ length: 10_000 }, (_, i) => `01/12/2026;Tienda ${name(i)};-1,00`).join("\n")}`);
    const suggest = categorySuggester(Array.from({ length: 5_000 }, (_, i) => ({ key: `local ${name(i + 10_000)}`, kind: "expense" as const, categoryId: "ocio" })));
    const start = performance.now();
    withSuggestions(rows, suggest);
    // Comparándolo todo son varios segundos; así, unas centésimas.
    expect(performance.now() - start).toBeLessThan(1_000);
  });
});

describe("CSV exportado por Velora", () => {
  const custom = { id: "c1", userId: "u1", kind: "expense" as const, name: "Gimnasio", icon: "dumbbell", color: "#00b4d8", createdAt: 1 };
  const original = [
    tx({ id: "a", amountCents: 123456, date: "2026-12-03", categoryId: "supermercado", merchant: 'Súper "Ñ"; barrio', note: "=1+1", paymentMethod: "direct_debit", taxCents: 2100, accountId: "acc", time: "09:05" }),
    tx({ id: "b", kind: "income", amountCents: 5, date: "2026-12-02", categoryId: "nomina", note: "línea 1" }),
    tx({ id: "c", amountCents: 1500, currency: "JPY", date: "2026-02-28", categoryId: "c1", merchant: "-Oferta", paymentMethod: "bizum" }),
  ];

  it.each(["es", "en"] as const)("vuelve con los mismos datos (%s)", (lang) => {
    const bytes = new TextEncoder().encode(buildTransactionsCsv(original, [custom], [{ id: "acc", name: "Nómina" }], lang));
    const { table, format } = read(decodeCsv(bytes).text);
    const { rows, issues } = buildRows(table, format, { currency: "EUR", categories: mergeCategories([custom]) });
    expect(issues).toEqual([]);
    expect(
      rows.map(({ kind, amountCents, currency, date, time, categoryId, merchant, note, paymentMethod, taxCents, account }) => ({
        kind, amountCents, currency, date, time, categoryId, merchant, note, paymentMethod, taxCents, account,
      })),
    ).toEqual(
      original.map(({ kind, amountCents, currency, date, time, categoryId, merchant, note, paymentMethod, taxCents, accountId }) => ({
        kind, amountCents, currency, date, time: time ?? null, categoryId, merchant, note, paymentMethod, taxCents, account: accountId ? "Nómina" : "",
      })),
    );
  });

  it("trae las etiquetas que ya existen, aunque lleven comas, y dice cuáles faltan", () => {
    const tags = ["+Casa, jardín", "Casa", "Viaje"].map((name, i) => ({ id: `t${i}`, name, color: "#00b4d8" }));
    const tagged = [
      tx({ id: "a", amountCents: 100, date: "2026-12-03", tagIds: ["t0", "t2"] }),
      tx({ id: "b", amountCents: 200, date: "2026-12-02", tagIds: ["t1"] }),
      tx({ id: "c", amountCents: 300, date: "2026-12-01" }),
    ];
    const { table, format } = read(decodeCsv(new TextEncoder().encode(buildTransactionsCsv(tagged, [], [], "es", tags))).text);
    const same = buildRows(table, format, { currency: "EUR", categories, tags });
    expect(same.rows.map((r) => r.tagIds)).toEqual([["t0", "t2"], ["t1"], []]);
    expect(same.missingTags).toEqual([]);

    const other = buildRows(table, format, { currency: "EUR", categories, tags: [{ id: "x", name: "VIAJE", color: "#00b4d8" }] });
    expect(other.rows.map((r) => r.tagIds)).toEqual([["x"], [], []]);
    expect(other.missingTags).toEqual(["+Casa", "jardín", "Casa"]);
  });

  it("las etiquetas de las reglas se suman a las del archivo", () => {
    const { table, format } = read("Fecha;Concepto;Importe;Etiquetas\n01/12/2026;Bar;-1,50;Viaje");
    const { rows } = buildRows(table, format, { currency: "EUR", categories, tags: [{ id: "t2", name: "Viaje", color: "#00b4d8" }] });
    const rule: TransactionRule = {
      id: "r", userId: "u", name: "Bares", enabled: true, position: 0, match: "all", createdAt: 1, updatedAt: 1,
      conditions: [{ field: "merchant", operator: "contains", value: "bar" }],
      actions: { categoryId: null, categoryKind: null, merchant: null, tagIds: ["ocio"] },
    };
    expect(withSuggestions(rows, () => null, labelRows(rows, createRuleEngine([rule]), null))[0].tagIds).toEqual(["t2", "ocio"]);
    expect(withSuggestions(rows, () => null)[0].tagIds).toEqual(["t2"]);
  });

  it("la hora solo sale de una columna propia: la que va pegada a la fecha puede ser la del apunte del banco", () => {
    const own = movements("Fecha;Hora;Concepto;Importe\n01/12/2026;9:05:33;Bar;-1,50\n02/12/2026;;Bar;-1,50\n03/12/2026;ayer;Bar;-1,50");
    expect(own.rows.map((r) => r.time)).toEqual(["09:05", null, null]);
    const joined = movements("Fecha;Concepto;Importe\n01/12/2026 00:00;Bar;-1,50\n02/12/2026 10:22;Bar;-1,50");
    expect(joined.rows.map((r) => [r.date, r.time])).toEqual([["2026-12-01", null], ["2026-12-02", null]]);
  });

  it("reconoce la cuenta aunque su nombre lleve el apóstrofo de las fórmulas", () => {
    const { table, format } = read(decodeCsv(new TextEncoder().encode(buildTransactionsCsv(original, [custom], [{ id: "acc", name: "+Ahorro" }]))).text);
    const { rows } = buildRows(table, format, { currency: "EUR", categories });
    expect(fileAccounts(table, format.columns)).toEqual(["+Ahorro", ""]);
    expect(rows.filter((r) => r.account === "+Ahorro")).toHaveLength(1);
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

describe("grupos de categoría", () => {
  it("mismo comercio y tipo van juntos; al pasar de gasto a ingreso cambia el grupo, también sin comercio", () => {
    const { table, format } = read("Fecha;Concepto;Importe\n01/12/2026;Tienda;30,00\n02/12/2026;TIENDA;1,50\n03/12/2026;;2,00");
    const groups = (positiveIsExpense: boolean) =>
      withSuggestions(buildRows(table, { ...format, positiveIsExpense }, { currency: "EUR", categories }).rows, () => null).map((r) => r.group);
    const [first, second, unnamed] = groups(true);
    expect(first).toBe(second);
    expect(unnamed).not.toBe(first);
    expect(groups(false).filter((g) => [first, unnamed].includes(g))).toEqual([]);
  });
});

describe("reglas de la persona", () => {
  const rule = (over: Partial<TransactionRule>): TransactionRule => ({
    id: "r1", userId: "u1", name: "", enabled: true, position: 0, match: "all", conditions: [{ field: "merchant", operator: "contains", value: "libreria" }],
    actions: { categoryId: "ocio", categoryKind: "expense", tagIds: ["t1"], merchant: "Librería inventada" }, createdAt: 1, updatedAt: 1, ...over,
  });
  const text = "Fecha;Concepto;Importe\n03/12/2026;COMPRA TARJ. 1234 LIBRERIA INV. VALENCIA;-20,00\n03/12/2026;Panadería;-2,00";

  it("ponen categoría, etiquetas y nombre limpio, y mandan sobre el historial", () => {
    const { rows } = movements(text);
    const suggest = () => "supermercado";
    const [book, bread] = withSuggestions(rows, suggest, labelRows(rows, createRuleEngine([rule({})]), null));
    expect(book).toMatchObject({ merchant: "Librería inventada", tagIds: ["t1"], suggestion: "ocio", suggestedBy: "rule", group: "expense:libreria inventada" });
    expect(bread).toMatchObject({ merchant: "Panadería", tagIds: [], suggestion: "supermercado", suggestedBy: "history" });
  });

  it("sin categoría en la regla, el historial vale con el nombre del banco y con el limpio", () => {
    const { rows } = movements(text);
    const labels = labelRows(rows, createRuleEngine([rule({ actions: { categoryId: null, categoryKind: null, tagIds: [], merchant: "Librería inventada" } })]), null);
    for (const key of ["libreria inventada", "libreria inv valencia"]) {
      const suggest = categorySuggester([{ key, kind: "expense", categoryId: "ocio" }]);
      expect(withSuggestions(rows, suggest, labels)[0]).toMatchObject({ suggestion: "ocio", suggestedBy: "history" });
    }
  });

  it("no pisan la categoría que trae el archivo y miran la cuenta elegida", () => {
    const { rows } = movements("Fecha;Concepto;Importe;Categoría\n03/12/2026;Libreria;-20,00;Supermercado");
    const label = createRuleEngine([rule({ conditions: [{ field: "account", value: "a" }] })]);
    expect(labelRows(rows, label, "a").get(0)).toEqual({ merchant: "Librería inventada", tagIds: ["t1"] });
    expect(labelRows(rows, label, "b").size).toBe(0);
  });

  it("lo que se guardó con el nombre limpio se reconoce al reimportar, aunque el banco mueva la fecha", () => {
    const { rows } = movements("Fecha;Concepto;Importe\n03/12/2026;AMZN MKTP ES*1A2B3C;-20,00");
    const existing = existingEntries([tx({ amountCents: 2000, merchant: "Amazon" })], []);
    const labels = labelRows(rows, createRuleEngine([rule({ conditions: [{ field: "merchant", operator: "startsWith", value: "amzn" }], actions: { categoryId: null, categoryKind: null, tagIds: [], merchant: "Amazon" } })]), null);
    expect(findRepeated(rows, existing, null).size).toBe(0);
    expect([...findRepeated(rows, existing, null, labels)]).toEqual([[0, "2026-12-01"]]);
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

  it("un recurrente ya apuntado se reconoce en una fecha cercana aunque el banco lo llame de otra forma", () => {
    const rows = file(["03/12/2026;TRANSFERENCIA A PROPIETARIO;-700,00;1,00"]);
    const rent = (id: string) => existingEntries([tx({ id, amountCents: 70_000, merchant: "Alquiler" })], []);
    expect([...findRepeated(rows, rent("rec-alquiler-2026-12-01"), null)]).toEqual([[0, "2026-12-01"]]);
    expect(findRepeated(rows, rent("a-mano"), null).size).toBe(0);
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

describe("saldo de la cuenta", () => {
  const movement = (date: string, cents: number) => ({ date, kind: "expense" as const, amountCents: cents });
  // Cuenta creada el 15 con 1.000 €: los 300 del día 2 ya estaban dentro y los 50 del 20, no.
  const rows = [movement("2026-12-20", 5000), movement("2026-12-02", 30000), movement("2026-12-30", 700)];

  it("solo cambia con lo posterior a la fecha de corte; lo futuro no cuenta aún", () => {
    expect(balanceEffect(rows, "2026-12-15", "2026-12-22")).toEqual({ openingDeltaCents: 30000, changeCents: -5000 });
    expect(balanceEffect(rows, null, "2026-12-22")).toEqual({ openingDeltaCents: 0, changeCents: -35000 });
    expect(balanceEffect(rows, "2026-12-22", "2026-12-22")).toEqual({ openingDeltaCents: 35000, changeCents: 0 });
    expect(balanceEffect(rows, "2027-01-31", "2026-12-22")).toEqual({ openingDeltaCents: 35000, changeCents: 0 });
  });

  it("propone el corte según el día en que se creó la cuenta", () => {
    expect(coverageOf(rows, "2026-12-15")).toBe("until");
    expect(coverageOf(rows, "2026-12-01")).toBe("none");
    expect(coverageOf(rows, "2026-12-30")).toBe("all");
    expect(coverageOf([], "2026-12-15")).toBe("none");
  });
});

describe("monedas escritas con su símbolo", () => {
  it("un símbolo compartido es la moneda de la cuenta si lo usa; el yen gana al yuan", () => {
    expect(parseCurrency("$", "EUR")).toBe("USD");
    expect(parseCurrency("$", "MXN")).toBe("MXN");
    expect(parseCurrency("¥", "EUR")).toBe("JPY");
    expect(parseCurrency("¥", "CNY")).toBe("CNY");
    expect(currencyOfAmount("-100,00 zł", "EUR")).toBe("PLN");
  });

  it("un símbolo hecho de letras no se confunde con otra palabra", () => {
    expect(parseCurrency("R", "EUR")).toBeNull();
    expect(parseCurrency("R", "ZAR")).toBe("ZAR");
    for (const [symbol, code] of [["lei", "RON"], ["din", "RSD"], ["KSh", "KES"], ["CFA", "XOF"]]) {
      expect(parseCurrency(symbol, code)).toBe(code);
      expect(parseCurrency(symbol, "EUR")).toBe(code);
    }
    expect(parseCurrency("C$", "NIO")).toBe("NIO");
    expect(parseCurrency("C$", "CAD")).toBe("CAD");
    expect(parseCurrency("C$", "EUR")).toBeNull();
    expect(parseCurrency("usd", "EUR")).toBe("USD");
  });
});
