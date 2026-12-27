import { describe, expect, it } from "vitest";
import { analyzeReceiptText, cleanMerchantName, parseReceiptText } from "./parser";

const today = "2026-12-02";
const parse = (text: string) => parseReceiptText(text, { today });

describe("parseReceiptText — tickets reales (texto OCR)", () => {
  it("supermercado con muchas líneas (Mercadona)", () => {
    const r = parse(`
MERCADONA, S.A.
C/ ALCALDE SAINZ DE BARANDA 23
28009 MADRID
TELEFONO: 914 093 421
NIF: A-46103834
14/11/2026 18:42  OP: 112233
FACTURA SIMPLIFICADA: 2834-021-145678
Descripción                     Importe
1 LECHE ENTERA 6X1L              5,34
1 PAN DE MOLDE                   1,45
2 TOMATE PERA          1,20      2,40
1 PECHUGA POLLO                  4,87
1 PLATANO              1,234 kg  2,58
1 YOGUR GRIEGO X6                2,10
1 ACEITE OLIVA VIRGEN            8,95
1 BOLSA PLASTICO                 0,15
TOTAL (€)                       27,84
TARJETA BANCARIA                27,84
IVA     BASE IMPONIBLE (€)   CUOTA (€)
4%           17,35             0,69
10%           8,90             0,89
21%           0,83             0,18
TOTAL        27,08             1,76
SE ADMITEN DEVOLUCIONES CON TICKET
`);
    expect(r.totalCents).toBe(2784);
    expect(r.date).toBe("2026-11-14");
    expect(r.merchant).toBe("Mercadona");
    expect(r.taxCents).toBe(176);
    expect(r.paymentMethod).toBe("card");
    expect(r.categoryId).toBe("supermercado");
    expect(r.currency).toBe("EUR");
    expect(r.items.length).toBeGreaterThanOrEqual(6);
    expect(r.items[0]).toEqual({ description: "LECHE ENTERA 6X1L", amountCents: 534 });
    expect(r.confidence).toBeGreaterThan(0.8);
  });

  it("gasolinera (Repsol) con litros y precio por litro", () => {
    const r = parse(`
REPSOL
E.S. LA FUENTE  CRTA. N-II KM 23
CIF B12345678
FACTURA SIMPLIFICADA N 0045-778812
FECHA 02-11-26  HORA 08:14
SURTIDOR 3  GASOLEO A EFITEC
LITROS   35,21 L
PRECIO   1,489 €/L
IMPORTE         52,43 €
TOTAL           52,43 €
BASE IMPONIBLE  43,33  IVA 21%  9,10
VISA ************4421
`);
    expect(r.totalCents).toBe(5243);
    expect(r.date).toBe("2026-11-02");
    expect(r.merchant).toBe("Repsol");
    expect(r.taxCents).toBe(910);
    expect(r.paymentMethod).toBe("card");
    expect(r.categoryId).toBe("combustible");
  });

  it("restaurante con propina (total con propina)", () => {
    const r = parse(`
RESTAURANTE CASA LUCIO S.L.
Cava Baja 35 - 28005 Madrid
NIF B-28456712
Mesa 12   Comensales 4
Fecha: 21/10/2026  22:47
2 MENU DEGUSTACION        64,00
1 VINO RIOJA CRIANZA      22,50
4 CAFE SOLO                6,00
SUBTOTAL                  92,50
TOTAL (IVA INCL.)         92,50
PROPINA                    7,50
TOTAL CON PROPINA        100,00
PAGO CON TARJETA
`);
    expect(r.totalCents).toBe(10000);
    expect(r.date).toBe("2026-10-21");
    expect(r.merchant).toBe("Restaurante Casa Lucio");
    expect(r.paymentMethod).toBe("card");
    expect(r.categoryId).toBe("restaurantes");
  });

  it("farmacia con IVA 4 %", () => {
    const r = parse(`
FARMACIA LDA. MARIA GARCIA
Avda. de la Constitución 14
41001 Sevilla  Tlf 954 22 33 44
Ticket 00123   05.09.2026
IBUPROFENO 600MG 40 COMP     2,97
PARACETAMOL 1G 20 COMP       1,63
CREMA SOLAR SPF50           12,90
TOTAL A PAGAR               17,50
IVA 4%   BASE 4,42   CUOTA 0,18
IVA 21%  BASE 10,66  CUOTA 2,24
EFECTIVO                    20,00
CAMBIO                       2,50
`);
    expect(r.totalCents).toBe(1750);
    expect(r.date).toBe("2026-09-05");
    expect(r.merchant).toBe("Farmacia Lda. Maria Garcia");
    expect(r.taxCents).toBe(242);
    expect(r.paymentMethod).toBe("cash");
    expect(r.categoryId).toBe("salud");
  });

  it("parking con importe en la línea siguiente", () => {
    const r = parse(`
EMPARK APARCAMIENTOS
PARKING PLAZA MAYOR
ENTRADA 03/11/2026 09:12
SALIDA  03/11/2026 11:47
TIEMPO ESTANCIA 2h 35m
TOTAL
5,85 €
IVA INCLUIDO
GRACIAS POR SU VISITA
`);
    expect(r.totalCents).toBe(585);
    expect(r.date).toBe("2026-11-03");
    // Se paga al salir.
    expect(r.time).toBe("11:47");
    expect(r.merchant).toBe("Empark");
    expect(r.categoryId).toBe("transporte");
    expect(r.taxCents).toBeNull();
  });

  it("cafetería pequeña con efectivo, entregado y cambio", () => {
    const r = parse(`
CAFETERIA EL RINCON
C/ Mayor 8, Valladolid
NIF 12345678Z
28/11/2026 09:31
1 CAFE CON LECHE   1,60
1 TOSTADA TOMATE   2,20
TOTAL              3,80
ENTREGADO         10,00
CAMBIO             6,20
`);
    expect(r.totalCents).toBe(380);
    expect(r.date).toBe("2026-11-28");
    expect(r.merchant).toBe("Cafeteria el Rincon");
    expect(r.paymentMethod).toBe("cash");
    expect(r.categoryId).toBe("restaurantes");
  });

  it("tienda de ropa con descuentos", () => {
    const r = parse(`
ZARA
ZARA ESPAÑA S.A.
CL PRECIADOS 18 MADRID
NIF A-15075062
FECHA: 15/11/2026
CAMISA LINO          TALLA M    39,95
DTO. 20%                        -7,99
PANTALON CHINO       TALLA 40   29,95
SUBTOTAL                        61,91
TOTAL EUR                       61,91
MASTERCARD CONTACTLESS          61,91
CAMBIOS Y DEVOLUCIONES 30 DIAS
`);
    expect(r.totalCents).toBe(6191);
    expect(r.merchant).toBe("Zara");
    expect(r.date).toBe("2026-11-15");
    expect(r.paymentMethod).toBe("card");
    expect(r.categoryId).toBe("compras");
  });

  it("comprobante de datáfono con IMPORTE", () => {
    const r = parse(`
COPIA PARA EL CLIENTE
BAR LOS AMIGOS
COMERCIO: 123456789
TERMINAL: 00012345
VENTA
VISA DEBIT  **** **** **** 1234
CONTACTLESS
FECHA 30/11/26 HORA 21:05
AUTORIZACION 456789
IMPORTE:           23,45 EUR
`);
    expect(r.totalCents).toBe(2345);
    expect(r.date).toBe("2026-11-30");
    expect(r.merchant).toBe("Bar los Amigos");
    expect(r.paymentMethod).toBe("card");
    expect(r.categoryId).toBe("restaurantes");
  });

  it("desglose de varios tipos de IVA (Carrefour) y total a pagar tras descuentos", () => {
    const r = parse(`
CARREFOUR EXPRESS
CENTROS COMERCIALES CARREFOUR SA
A28425270
Fecha 19/10/2026 Hora 19:22
AGUA MINERAL 1,5L         0,65
QUESO CURADO              6,49
CERVEZA PACK 6            4,20
DETERGENTE                7,95
TOTAL COMPRA             19,29
DESCUENTO CLUB           -1,00
TOTAL A PAGAR            18,29
TIPO   BASE   CUOTA   TOTAL
10%     9,75   0,97   10,72
21%     6,26   1,31    7,57
`);
    expect(r.totalCents).toBe(1829);
    expect(r.taxCents).toBe(228);
    expect(r.merchant).toBe("Carrefour");
    expect(r.date).toBe("2026-10-19");
    expect(r.categoryId).toBe("supermercado");
  });

  it("fecha dd-mm-yy", () => {
    const r = parse(`
LIDL SUPERMERCADOS S.A.U.
FECHA 07-08-26
PAN RUSTICO 0,99
TOTAL 0,99
EFECTIVO 1,00
CAMBIO 0,01
`);
    expect(r.date).toBe("2026-08-07");
    expect(r.totalCents).toBe(99);
    expect(r.merchant).toBe("Lidl");
  });

  it("fecha con nombre de mes", () => {
    const r = parse(`
LIBRERIA CERVANTES
Calle Real 5, Oviedo
12 de marzo de 2026
NOVELA "LA ISLA"   19,90
TOTAL              19,90
`);
    expect(r.date).toBe("2026-03-12");
    expect(r.totalCents).toBe(1990);
    expect(r.merchant).toBe("Libreria Cervantes");
    expect(r.categoryId).toBe("compras");
  });

  it("fecha abreviada '12 MAR 2026' y total en la línea siguiente con símbolo", () => {
    const r = parse(`
STARBUCKS COFFEE
GRAN VIA 30
12 MAR 2026 16:20
CAPPUCCINO GRANDE    4,30
CROISSANT            2,10
TOTAL A PAGAR
EUR 6,40
`);
    expect(r.date).toBe("2026-03-12");
    expect(r.totalCents).toBe(640);
    expect(r.merchant).toBe("Starbucks");
    expect(r.categoryId).toBe("restaurantes");
  });

  it("separador de millares (El Corte Inglés)", () => {
    const r = parse(`
EL CORTE INGLES S.A.
NIF A28017895
Fecha: 25/11/2026
TELEVISOR OLED 55"      1.299,00
SOPORTE PARED              49,90
TOTAL                   1.348,90
IVA 21% INCLUIDO
TARJETA
`);
    expect(r.totalCents).toBe(134890);
    expect(r.merchant).toBe("El Corte Inglés");
    expect(r.date).toBe("2026-11-25");
  });

  it("sin línea de total: usa el mayor importe y lo marca como dudoso", () => {
    const a = analyzeReceiptText(
      `
FRUTERIA PEPA
02/12/2026
MANZANAS 1,2KG     2,64
NARANJAS 2KG       3,20
FRESAS             3,95
`,
      { today },
    );
    expect(a.parsed.totalCents).toBe(395);
    expect(a.certainty.total).toBe("low");
    expect(a.parsed.merchant).toBe("Fruteria Pepa");
    expect(a.parsed.date).toBe("2026-12-02");
    expect(a.parsed.confidence).toBeLessThan(0.7);
  });

  it("OCR ruidoso: T0TAL, 1O,5O, fecha con letras y nombre deformado", () => {
    const r = parse(`
MERCAD0NA S.A
NlF A-461O3834
l4/1O/2O26 l9:O2
LECHE SEMl         O,89
HUEV0S L 12        2,4O
T0TAL (€)         1O,5O
TARJ ETA           1O,5O
`);
    expect(r.totalCents).toBe(1050);
    expect(r.date).toBe("2026-10-14");
    expect(r.merchant).toBe("Mercadona");
    expect(r.paymentMethod).toBe("card");
  });

  it("OCR ruidoso: importe con espacios '12 , 50' y etiqueta pegada", () => {
    const r = parse(`
BURGER KlNG
REST. 2345 ALCALA
01/12/2026
MENU WHOPPER        9 , 95
NUGGETS 6           2 , 55
TOTAL:12 , 50
PAGADO TARJETA 12 , 50
`);
    expect(r.totalCents).toBe(1250);
    expect(r.merchant).toBe("Burger King");
    expect(r.categoryId).toBe("restaurantes");
  });

  it("OCR ruidoso: nombre de cadena con letras confundidas (Carrefovr) y punto decimal", () => {
    const r = parse(`
CARREF0VR MARKET
ticket 4455
23.11.2026
yogur natural 1.45
TOTAL 1.45
`);
    expect(r.merchant).toBe("Carrefour");
    expect(r.totalCents).toBe(145);
    expect(r.date).toBe("2026-11-23");
  });

  it("descarta fechas futuras e imposibles", () => {
    const r = parse(`
BAR PEPE
FECHA 31/02/2026
VALIDO HASTA 15/01/2027
EMITIDO 20/11/2026
TOTAL 4,50
`);
    expect(r.date).toBe("2026-11-20");
  });

  it("taxi con importe en euros enteros", () => {
    const r = parse(`
TAXI LICENCIA 1234
MADRID
FECHA 10/11/2026
TARIFA 2
IMPORTE 15 €
`);
    expect(r.totalCents).toBe(1500);
    expect(r.categoryId).toBe("transporte");
  });

  it("moneda extranjera (USD)", () => {
    const r = parse(`
WALGREENS #1234
NEW YORK NY
11/20/2026
WATER          $1.99
SNACKS         $3.49
TOTAL          $5.48
VISA
`);
    expect(r.currency).toBe("$"); // Qué dólar o peso es lo decide `settleCurrency`.
    expect(r.totalCents).toBe(548);
    expect(r.date).toBe("2026-11-20");
  });

  it("texto vacío o ilegible", () => {
    const r = parse("~~ ., ' \n ' . _");
    expect(r.totalCents).toBeNull();
    expect(r.date).toBeNull();
    expect(r.merchant).toBeNull();
    expect(r.confidence).toBe(0);
    expect(r.items).toEqual([]);
  });

  it("ticket de McDonald's con IVA 10 % y total con 'TOTAL IVA INCLUIDO'", () => {
    const r = parse(`
McDonald's
RESTAURANTE 456 CASTELLANA
NIF B-12345678
Fecha 29/11/2026 Hora 14:03
1 BIG MAC MENU        8,95
1 MCFLURRY            2,90
TOTAL IVA INCLUIDO   11,85
IVA 10%  BASE 10,77  CUOTA 1,08
CONTACTLESS          11,85
`);
    expect(r.totalCents).toBe(1185);
    expect(r.merchant).toBe("McDonald's");
    expect(r.taxCents).toBe(108);
    expect(r.categoryId).toBe("restaurantes");
  });
});

describe("IVA con la cuota mal leída", () => {
  it("deduce la cuota del total cuando la base cuadra con el tipo", () => {
    const r = parse(`
REPSOL
FECHA 15/11/2026 08:31
GASOLEO A 34,62 L    51,40
TOTAL                51,40
BASE 42,48 IVA 21% 6,92
`);
    expect(r.totalCents).toBe(5140);
    expect(r.taxCents).toBe(892);
  });

  it("no inventa IVA si nada cuadra", () => {
    const r = parse(`
BAR
TOTAL 10,00
BASE 5,00 IVA 21% 3,33
`);
    expect(r.taxCents).toBeNull();
  });
});

describe("textos adversos", () => {
  const head = "BAR SOL\n01/12/2026\n";

  it("total con descuento gana al total previo; subtotal nunca", () => {
    expect(parse(`${head}SUBTOTAL 20,00\nTOTAL 20,00\nTOTAL CON DTO 18,00`).totalCents).toBe(1800);
  });

  it("'TOTAL' dentro del nombre de un producto no despista", () => {
    expect(parse(`${head}TOTAL CORN FLAKES 3,50\nLECHE 1,00\nTOTAL 4,50`).totalCents).toBe(450);
  });

  it("propina suelta y entregas a cuenta no son el total", () => {
    expect(parse(`${head}TOTAL 20,00\nPROPINA 2,00`).totalCents).toBe(2000);
    expect(parse(`TALLER PACO\n01/12/2026\nTOTAL 300,00\nA CUENTA 100,00\nPENDIENTE 200,00`).totalCents).toBe(30000);
  });

  it("símbolo de moneda antes o después y separadores de millares", () => {
    expect(parse(`${head}TOTAL € 12,50`).totalCents).toBe(1250);
    expect(parse(`${head}TOTAL 12,50€`).totalCents).toBe(1250);
    expect(parse(`${head}TOTAL 1.234,56`).totalCents).toBe(123456);
    expect(parse(`${head}TOTAL 1,234.56`).totalCents).toBe(123456);
    expect(parse(`${head}TOTAL 1.234 €`).totalCents).toBe(123400);
  });

  it("devoluciones (total negativo) no se toman como gasto", () => {
    expect(parse(`ZARA\n01/12/2026\nDEVOLUCION\nTOTAL -29,95\nTARJETA -29,95`).totalCents).toBeNull();
  });

  it("comprobante de datáfono sin comercio", () => {
    const r = parse(`COPIA CLIENTE\nVISA **** **** **** 4321\n01/12/26 12:30\nIMPORTE 15,20 EUR`);
    expect(r).toMatchObject({ totalCents: 1520, date: "2026-12-01", paymentMethod: "card" });
  });

  it("fechas: día primero ante la ambigüedad, meses en catalán e inglés", () => {
    expect(parse(`BAR SOL\nFECHA 03/04/26\nTOTAL 3,00`).date).toBe("2026-04-03");
    expect(parse(`BAR SOL\n12 DE DESEMBRE DE 2025\nTOTAL 3,00`).date).toBe("2025-12-12");
    expect(parse(`BAR SOL\n7 MARÇ 2026\nTOTAL 3,00`).date).toBe("2026-03-07");
    expect(parse(`BAR SOL\n1 December 2026\nTOTAL 3,00`).date).toBe("2026-12-01");
    expect(parse(`DINER\nDec 1, 2026\nTOTAL $3.00`).date).toBe("2026-12-01");
  });

  it("horas, teléfonos, códigos postales, NIF, tarjetas y puntos no son importes", () => {
    expect(parse(`${head}19:42\nTOTAL 3,00`).totalCents).toBe(300);
    expect(parse(`BAR SOL\nTEL 912 345 678\nNIF B12345678\n28013 MADRID\n01/12/2026\nCAFE 1,50`).totalCents).toBe(150);
    expect(parse(`${head}TARJETA 4111 1111 1111 1111\nCAFE 1,50\nTOTAL 1,50`).totalCents).toBe(150);
    expect(parse(`SUPER SOL\n01/12/2026\nPAN 1,00\nTOTAL 1,00\nPUNTOS ACUMULADOS 1.250,00\nSALDO PUNTOS 9.999,99`).totalCents).toBe(100);
  });

  it("una línea de IVA no se toma como total aunque sea el único importe", () => {
    const r = parse(`${head}IVA 21% 2,10\nBASE 10,00`);
    expect(r.totalCents).toBeNull();
    expect(r.taxCents).toBe(210);
  });

  it("cifras absurdas se descartan", () => {
    const r = parse(`${head}IVA 99999999999999999999,00\nTOTAL 99999999999999999999,00`);
    expect(r.totalCents).toBeNull();
  });

  it("texto que no es un ticket o vacío", () => {
    const r = analyzeReceiptText("Hola, esto es una carta.\nQuerida María, te escribo para contarte...", { today });
    expect(r.parsed.totalCents).toBeNull();
    expect(r.parsed.date).toBeNull();
    expect(r.parsed.confidence).toBeLessThan(0.2);
    expect(parse("").totalCents).toBeNull();
  });

  it("los huecos largos entre descripción e importe no hacen perder el importe", () => {
    expect(parse(`${head}TOTAL${" ".repeat(300)}7,25`).totalCents).toBe(725);
  });

  it("200 KB de texto hostil se analizan deprisa (sin retroceso catastrófico)", () => {
    const hostile = [
      "TOTAL 12,50\n".repeat(16_000),
      "1".repeat(200_000),
      "1,".repeat(100_000),
      "1O".repeat(100_000),
      "1/1/".repeat(50_000),
      "TOTAL 1,1 ".repeat(20_000),
      Array.from({ length: 12 }, () => "CARREFOUX ".repeat(1700)).join("\n"),
      `${"12".padEnd(100_000, " ")}MAR 2026`,
    ];
    for (const text of hostile) {
      const t0 = performance.now();
      analyzeReceiptText(text, { today });
      expect(performance.now() - t0).toBeLessThan(1500);
    }
  });
});

describe("hora de la compra", () => {
  const time = (text: string) => parse(text).time;

  it.each([
    ["junto a la fecha", "14/11/2026 18:42  OP: 112233", "18:42"],
    ["con segundos", "14/11/2026 18:42:07", "18:42"],
    ["antes de la fecha", "9:05 14/11/2026", "09:05"],
    ["con etiqueta y sin espacio", "FECHA:14/11/2026 HORA:08:14", "08:14"],
    ["con «h»", "14/11/2026 18h42", "18:42"],
    ["con «h» detrás", "14/11/2026 18:42h", "18:42"],
    ["en inglés, por la tarde", "DEC 1, 2026 2:35 PM", "14:35"],
    ["en inglés, de madrugada", "DEC 1, 2026 12:20 a.m.", "00:20"],
    ["en la línea de al lado", "14/11/2026\nCAJA 3 18:42", "18:42"],
    ["lejos de la fecha, con etiqueta", "14/11/2026\nCAFE 1,50\nTOTAL 1,50\nHora: 18:42", "18:42"],
  ])("%s", (_, text, expected) => expect(time(`BAR PEPE\n${text}\nCAFE 1,50\nTOTAL 1,50`)).toBe(expected));

  it.each([
    ["no la trae", "14/11/2026"],
    ["la caja no la sabe", "14/11/2026 00:00"],
    ["imposible", "14/11/2026 27:80"],
    ["horario de la tienda junto a la fecha", "HORARIO DE 9:00 A 21:00\n14/11/2026\nABIERTO DESDE LAS 9:00"],
    ["duración de la estancia", "14/11/2026\nTIEMPO ESTANCIA 1H30"],
    ["suelta y sin nada que la explique", "14/11/2026\nCAFE 1,50\nTOTAL 1,50\n18:42"],
    ["de otra fecha", "14/11/2026\nCAFE 1,50\nTOTAL 1,50\nDEVOLUCIONES HASTA 14/12/2026 23:59"],
  ])("no se inventa: %s", (_, text) => expect(time(`BAR PEPE\n${text}\nCAFE 1,50\nTOTAL 1,50`)).toBeNull());

  it("de una mesa, la de cierre y no la de apertura", () => {
    expect(time("RESTAURANTE SOL\nFecha 14/11/2026\nApertura 14/11/2026 14:10\nCierre 14/11/2026 15:45\nTOTAL 30,00")).toBe("15:45");
  });
});

describe("cleanMerchantName", () => {
  it("quita la forma jurídica y aplica mayúsculas de título", () => {
    expect(cleanMerchantName("BAR CASA PACO S.L.")).toBe("Bar Casa Paco");
    expect(cleanMerchantName("** PANADERIA LA ESPIGA, S.A. **")).toBe("Panaderia la Espiga");
    expect(cleanMerchantName("..")).toBeNull();
  });
});
