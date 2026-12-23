import type { Degrade, MixedLine } from "./synth-receipt";

/** Casos de OCR de extremo a extremo (solo tests). */
export interface OcrCase {
  name: string;
  d: Degrade;
  /** Ticket de tamaño de letra uniforme… */
  lines?: string[];
  /** …o con tamaños mezclados, como los reales. */
  mixed?: MixedLine[];
  expect: {
    merchant: string;
    date: string;
    /** null si el ticket no la trae. */
    time: string | null;
    totalCents: number;
    taxCents?: number;
    categoryId?: string;
    paymentMethod?: "card" | "cash";
  };
}

export const UNIFORM_CASES: OcrCase[] = [
  {
    name: "supermercado limpio con desglose de IVA",
    d: {},
    lines: ["MERCADONA, S.A.", "C/ MAYOR 23  28013 MADRID", "NIF: A-46103834", "14/11/2026 18:42  OP: 1122", "FACTURA SIMPLIFICADA 2834-021", "LECHE ENTERA 6X1L        5,34", "PAN DE MOLDE             1,45", "PECHUGA POLLO            4,87", "ACEITE OLIVA VIRGEN      8,95", "TOTAL (€)               20,61", "TARJETA BANCARIA        20,61", "IVA  BASE    CUOTA", "4%   6,53    0,26", "10%  12,55   1,26", "21%  0,01    0,00"],
    expect: { merchant: "Mercadona", date: "2026-11-14", time: "18:42", totalCents: 2061, taxCents: 152, categoryId: "supermercado", paymentMethod: "card" },
  },
  {
    name: "gasolinera con ruido, desenfoque y giro de 1,5°",
    d: { blur: 1, noise: 28, rotate: 1.5 },
    lines: ["REPSOL", "E.S. LA FUENTE CRTA N-II KM 23", "CIF B12345678", "FECHA 02-11-26  HORA 08:14", "GASOLEO A EFITEC", "LITROS          35,21", "PRECIO EUR/L    1,489", "TOTAL           52,43 EUR", "BASE 43,33  IVA 21%  9,10", "VISA ************4421"],
    expect: { merchant: "Repsol", date: "2026-11-02", time: "08:14", totalCents: 5243, taxCents: 910, categoryId: "combustible", paymentMethod: "card" },
  },
  {
    name: "cafetería: papel térmico desvaído con sombra",
    d: { shadow: true, ink: "#6f6f6f", blur: 0.6 },
    lines: ["CAFETERIA EL RINCON", "C/ Mayor 8, Valladolid", "28/11/2026 09:31", "CAFE CON LECHE      1,60", "TOSTADA TOMATE      2,20", "TOTAL               3,80", "ENTREGADO          10,00", "CAMBIO              6,20"],
    expect: { merchant: "Cafeteria el Rincon", date: "2026-11-28", time: "09:31", totalCents: 380, categoryId: "restaurantes", paymentMethod: "cash" },
  },
  {
    name: "restaurante con propina, giro de −2° y JPEG de baja calidad",
    d: { rotate: -2, blur: 0.7, jpeg: 55 },
    lines: ["RESTAURANTE CASA LUCIO", "Cava Baja 35 Madrid", "Fecha: 21/10/2026 22:47", "2 MENU DEGUSTACION    64,00", "1 VINO RIOJA          22,50", "TOTAL (IVA INCL.)     86,50", "PROPINA                8,50", "TOTAL CON PROPINA     95,00", "PAGO CON TARJETA"],
    expect: { merchant: "Restaurante Casa Lucio", date: "2026-10-21", time: "22:47", totalCents: 9500, categoryId: "restaurantes", paymentMethod: "card" },
  },
  {
    name: "parking: letra pequeña con ruido y total en la línea siguiente",
    d: { fontSize: 21, noise: 22 },
    lines: ["EMPARK APARCAMIENTOS", "PARKING PLAZA MAYOR", "ENTRADA 03/11/2026 09:12", "SALIDA  03/11/2026 11:47", "TOTAL", "5,85 EUR", "IVA INCLUIDO", "GRACIAS POR SU VISITA"],
    expect: { merchant: "Empark", date: "2026-11-03", time: "11:47", totalCents: 585, categoryId: "transporte" },
  },
  {
    name: "farmacia con sombra, ruido y giro",
    d: { shadow: true, noise: 20, rotate: 1, blur: 0.8 },
    lines: ["FARMACIA LDA. MARIA GARCIA", "Avda. Constitucion 14 Sevilla", "05.09.2026", "IBUPROFENO 600MG      2,97", "PARACETAMOL 1G        1,63", "CREMA SOLAR SPF50    12,90", "TOTAL A PAGAR        17,50", "TARJETA              17,50"],
    expect: { merchant: "Farmacia Lda. Maria Garcia", date: "2026-09-05", time: null, totalCents: 1750, categoryId: "salud", paymentMethod: "card" },
  },
  {
    name: "foto sobre la mesa: fondo oscuro, giro de 2°, sombra, ruido y JPEG",
    d: { table: true, rotate: 2, shadow: true, noise: 30, blur: 1.1, jpeg: 60 },
    lines: ["LIDL SUPERMERCADOS S.A.U.", "C/ Toledo 12 Madrid", "FECHA 07-08-26  12:31", "PAN RUSTICO           0,99", "LECHE SEMI 1L         0,85", "PLATANOS 1,2KG        2,39", "TOTAL                 4,23", "EFECTIVO             10,00", "CAMBIO                5,77"],
    expect: { merchant: "Lidl", date: "2026-08-07", time: "12:31", totalCents: 423, categoryId: "supermercado", paymentMethod: "cash" },
  },
  {
    name: "comprobante de datáfono en baja resolución",
    d: { downscale: 2.2, blur: 0.5, noise: 18 },
    lines: ["BAR LOS AMIGOS", "COMERCIO 123456789", "VISA DEBIT **** 1234", "CONTACTLESS", "FECHA 30/11/26 HORA 21:05", "AUTORIZACION 456789", "IMPORTE:       23,45 EUR"],
    expect: { merchant: "Bar los Amigos", date: "2026-11-30", time: "21:05", totalCents: 2345, categoryId: "restaurantes", paymentMethod: "card" },
  },
  {
    name: "tinta muy desvaída con sombra fuerte y fecha con mes en letra",
    d: { shadow: true, ink: "#9a9a9a", noise: 26, blur: 1.2, rotate: -1.5 },
    lines: ["STARBUCKS COFFEE", "GRAN VIA 30 MADRID", "12 MAR 2026 16:20", "CAPPUCCINO GRANDE    4,30", "CROISSANT            2,10", "TOTAL A PAGAR", "EUR 6,40"],
    expect: { merchant: "Starbucks", date: "2026-03-12", time: "16:20", totalCents: 640, categoryId: "restaurantes" },
  },
];

/** Tickets con tamaños de letra mezclados: cabecera pequeña (con la fecha), comercio y total grandes. */
export const MIXED_CASES: OcrCase[] = [
  {
    name: "mixto: Carrefour sobre la mesa, giro de 1,6°, desenfoque y JPEG 72",
    d: { table: true, rotate: 1.6, blur: 0.6, dim: 0.92, jpeg: 72 },
    mixed: [
      { text: "CARREFOUR EXPRESS", size: 34, bold: true, align: "c" },
      { text: "C/ GRAN VIA 45 - 28013 MADRID", size: 20, align: "c" },
      { text: "NIF A-28425270", size: 20, align: "c" },
      { text: "FACTURA SIMPLIFICADA", size: 20, align: "c" },
      { text: "01/12/2026 19:42   CAJA 03", size: 20, align: "c" },
      { text: "" },
      { text: "PAN INTEGRAL|1,45" },
      { text: "LECHE SEMI 6X1L|5,34" },
      { text: "PLATANO CANARIAS|2,18" },
      { text: "ACEITE OLIVA VE 1L|8,95" },
      { text: "DETERGENTE LIQ|6,75" },
      { text: "--------------------------------" },
      { text: "TOTAL A PAGAR|24,67", size: 30, bold: true },
      { text: "" },
      { text: "IVA 10%  BASE 22,43  CUOTA 2,24" },
      { text: "TARJETA VISA ************1234" },
      { text: "" },
      { text: "GRACIAS POR SU VISITA", size: 20, align: "c" },
    ],
    expect: { merchant: "Carrefour", date: "2026-12-01", time: "19:42", totalCents: 2467, taxCents: 224, categoryId: "supermercado", paymentMethod: "card" },
  },
  {
    name: "mixto: Mercadona con giro de −2°, sombra, ruido y fecha dd-mm-yy pequeña",
    d: { rotate: -2, shadow: true, noise: 20, blur: 0.5 },
    mixed: [
      { text: "MERCADONA, S.A.", size: 36, bold: true, align: "c" },
      { text: "AV. DE LA PAZ 12 - 46001 VALENCIA", size: 18, align: "c" },
      { text: "NIF A-46103834  TEL 963 88 33 00", size: 18, align: "c" },
      { text: "28-11-26 13:05   OP 4411", size: 18, align: "c" },
      { text: "" },
      { text: "TOMATE PERA|2,40" },
      { text: "PECHUGA POLLO|6,87" },
      { text: "QUESO TIERNO|5,15" },
      { text: "AGUA MINERAL 6X1,5L|2,94" },
      { text: "YOGUR NATURAL X8|1,84" },
      { text: "TOTAL (€)|19,20", size: 30, bold: true },
      { text: "TARJETA BANCARIA|19,20" },
      { text: "" },
      { text: "SE ADMITEN DEVOLUCIONES", size: 18, align: "c" },
    ],
    expect: { merchant: "Mercadona", date: "2026-11-28", time: "13:05", totalCents: 1920, categoryId: "supermercado", paymentMethod: "card" },
  },
  {
    name: "mixto: gasolinera en baja resolución con desenfoque y ruido",
    d: { downscale: 1.6, blur: 0.8, noise: 15 },
    mixed: [
      { text: "REPSOL", size: 40, bold: true, align: "c" },
      { text: "E.S. EL OLIVAR  N-IV KM 12", size: 18, align: "c" },
      { text: "CIF B87654321", size: 18, align: "c" },
      { text: "FECHA 15/11/2026  08:31", size: 18 },
      { text: "" },
      { text: "GASOLEO A  34,62 L|51,40" },
      { text: "PRECIO 1,485 EUR/L", size: 18 },
      { text: "TOTAL|51,40", size: 30, bold: true },
      { text: "BASE 42,48  IVA 21%  8,92", size: 20 },
      { text: "VISA CONTACTLESS", size: 20 },
    ],
    expect: { merchant: "Repsol", date: "2026-11-15", time: "08:31", totalCents: 5140, taxCents: 892, categoryId: "combustible", paymentMethod: "card" },
  },
  {
    name: "mixto: bar sobre la mesa, giro de 2°, tinta gris, JPEG 60 y fecha con mes en letra",
    d: { table: true, rotate: 2, ink: "#555", jpeg: 60, blur: 0.4 },
    mixed: [
      { text: "BAR LA TASCA", size: 38, bold: true, align: "c" },
      { text: "C/ Real 3 - 45001 Toledo", size: 18, align: "c" },
      { text: "Mesa 4 - 21 de noviembre de 2026 14:10", size: 18, align: "c" },
      { text: "" },
      { text: "2 MENU DEL DIA|24,00" },
      { text: "1 JARRA CERVEZA|8,50" },
      { text: "2 CAFE SOLO|3,00" },
      { text: "1 TARTA QUESO|3,00" },
      { text: "TOTAL|38,50", size: 30, bold: true },
      { text: "EFECTIVO|50,00" },
      { text: "CAMBIO|11,50" },
      { text: "IVA INCLUIDO", size: 18, align: "c" },
    ],
    expect: { merchant: "Bar la Tasca", date: "2026-11-21", time: "14:10", totalCents: 3850, categoryId: "restaurantes", paymentMethod: "cash" },
  },
  {
    name: "mixto: farmacia con sombra, mesa oscura, desenfoque y giro de −1,2°",
    d: { shadow: true, table: true, blur: 1, rotate: -1.2, jpeg: 70 },
    mixed: [
      { text: "FARMACIA SAN JUAN", size: 32, bold: true, align: "c" },
      { text: "Plaza San Juan 2 - Sevilla", size: 18, align: "c" },
      { text: "Tlf 954 11 22 33", size: 18, align: "c" },
      { text: "Fecha: 03.11.2026  10:15", size: 18 },
      { text: "" },
      { text: "IBUPROFENO 400MG|2,95" },
      { text: "SUERO FISIOLOGICO|3,40" },
      { text: "CREMA HIDRATANTE|8,00" },
      { text: "TOTAL A PAGAR|14,35", size: 28, bold: true },
      { text: "TARJETA|14,35" },
    ],
    expect: { merchant: "Farmacia San Juan", date: "2026-11-03", time: "10:15", totalCents: 1435, categoryId: "salud", paymentMethod: "card" },
  },
];
