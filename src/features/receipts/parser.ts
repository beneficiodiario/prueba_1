import type { ParsedReceipt } from "@/lib/db/schema/receipts";
import { isClockTime, isISODate, todayISO } from "@/lib/dates";
import { SUPPORTED_CURRENCIES } from "@/lib/money";

/**
 * Analizador de tickets españoles a partir del texto del OCR.
 *
 * Función pura (sin E/S): se usa en el navegador tras Tesseract, en el servidor
 * como red de seguridad y en los tests. Está pensada para texto ruidoso:
 * confusiones típicas del OCR (O↔0, l/I↔1, S↔5, B↔8), espacios sueltos dentro de
 * importes, etiquetas separadas de su importe, etc.
 */

export type Certainty = "high" | "low" | "none";

export interface ReceiptAnalysis {
  parsed: ParsedReceipt;
  /** Qué tan seguro está el analizador de cada dato (para marcar "Revisa este dato"). */
  certainty: {
    total: Certainty;
    date: Certainty;
    merchant: Certainty;
    category: Certainty;
  };
  /** Base imponible total, si se detectó el desglose de IVA. */
  baseCents: number | null;
  /** Base imponible de la fila "TOTAL" del cuadro de IVA (el total pagado menos esta base es el IVA). */
  vatBaseCents: number | null;
}

export interface ParseOptions {
  /** Hoy en "YYYY-MM-DD": las fechas futuras se descartan. */
  today?: string;
}

// ───────────────────────────── utilidades de texto ─────────────────────────────

const stripAccents = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "");

/** Mayúsculas sin acentos: forma canónica para buscar palabras clave. */
const upper = (s: string) => stripAccents(s).toUpperCase();

/** Clases de confusión del OCR para cada letra de una palabra clave. */
const CONFUSABLE: Record<string, string> = {
  O: "O0QD",
  I: "I1L|!",
  L: "L1I|",
  S: "S5$",
  B: "B8",
  A: "A4",
  E: "E3",
  G: "G6",
  Z: "Z2",
  T: "T7",
};

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Expresión tolerante al OCR para una palabra/frase clave en mayúsculas.
 * Entre letras admite un espacio espurio; los espacios de la frase admiten
 * cualquier separador corto ("TOTAL A PAGAR", "TOTAL: A PAGAR", "TOTAL.A.PAGAR").
 */
function fuzzy(phrase: string): string {
  return phrase
    .split(" ")
    .map((word) =>
      [...word]
        .map((ch) => {
          const cls = CONFUSABLE[ch];
          if (cls) return `[${escapeRe(cls)}]`;
          return escapeRe(ch);
        })
        .join(" ?"),
    )
    .join("[\\s.:,()\\-/]{0,3}");
}

function kwRegex(phrases: string[], flags = ""): RegExp {
  const alt = phrases.map(fuzzy).join("|");
  return new RegExp(`(?<![A-Z0-9])(?:${alt})(?![A-Z])`, flags);
}

/**
 * Corrige confusiones letra↔dígito solo dentro de "tokens numéricos"
 * (secuencias donde predominan los dígitos): "1O,5O" → "10,50", "l2/O3/2O26" → "12/03/2026".
 */
const DIGIT_FIX: Record<string, string> = { O: "0", o: "0", Q: "0", D: "0", I: "1", l: "1", "|": "1", "!": "1", S: "5", s: "5", B: "8", Z: "2" };

function fixDigits(line: string): string {
  return line.replace(/[0-9OoQDIl|!SsBZ][0-9OoQDIl|!SsBZ.,/\-]*[0-9OoQDIl|!SsBZ]/g, (run) => {
    const digits = (run.match(/\d/g) ?? []).length;
    const letters = (run.match(/[OoQDIl|!SsBZ]/g) ?? []).length;
    if (digits === 0 || letters === 0) return run;
    // Debe parecer un número: mayoría de dígitos y algún separador o longitud corta.
    if (digits < letters || (digits + letters < 3 && !/[.,/]/.test(run))) return run;
    return [...run].map((c) => DIGIT_FIX[c] ?? c).join("");
  });
}

// ───────────────────────────── importes ─────────────────────────────

const DATE_NUMERIC_RE = /(?<!\d)(\d{1,2})\s?[/\-.]\s?(\d{1,2})\s?[/\-.]\s?(\d{4}|\d{2})(?![\d,])/g;
const DATE_ISO_RE = /(?<!\d)(20\d{2})[/\-.](\d{1,2})[/\-.](\d{1,2})(?!\d)/g;
const MONTHS: Record<string, number> = {
  ENERO: 1, ENE: 1, JAN: 1,
  FEBRERO: 2, FEB: 2,
  MARZO: 3, MAR: 3,
  ABRIL: 4, ABR: 4, APR: 4,
  MAYO: 5, MAY: 5,
  JUNIO: 6, JUN: 6,
  JULIO: 7, JUL: 7,
  AGOSTO: 8, AGO: 8, AUG: 8,
  SEPTIEMBRE: 9, SETIEMBRE: 9, SEPT: 9, SEP: 9, SET: 9,
  OCTUBRE: 10, OCT: 10,
  NOVIEMBRE: 11, NOV: 11,
  DICIEMBRE: 12, DIC: 12, DEC: 12,
  // Catalán (sin acentos: MARÇ → MARC)
  GENER: 1, FEBRER: 2, MARC: 3, MAIG: 5, JUNY: 6, JULIOL: 7, AGOST: 8, SETEMBRE: 9, NOVEMBRE: 11, DESEMBRE: 12,
  // Inglés
  JANUARY: 1, FEBRUARY: 2, MARCH: 3, APRIL: 4, JUNE: 6, JULY: 7, AUGUST: 8, SEPTEMBER: 9, OCTOBER: 10, NOVEMBER: 11, DECEMBER: 12,
};
const MONTH_ALT = Object.keys(MONTHS).sort((a, b) => b.length - a.length).join("|");
const DATE_TEXT_RE = new RegExp(
  `(?<!\\d)(\\d{1,2})\\s*(?:DE\\s+|[/\\-.\\s])\\s*(${MONTH_ALT})\\.?\\s*(?:DE\\s+|DEL\\s+|[/\\-.,\\s])\\s*(\\d{4}|\\d{2})(?!\\d)`,
  "g",
);
/** Mes primero, como en tickets en inglés: "DEC 1, 2026" (solo con año de 4 cifras para no confundirlo). */
const DATE_TEXT_MONTH_FIRST_RE = new RegExp(`(?<![A-Z])(${MONTH_ALT})\\.?\\s?(\\d{1,2})(?:ST|ND|RD|TH)?,?\\s?(\\d{4})(?!\\d)`, "g");
const TIME_RE = /(?<!\d)\d{1,2}[:h]\d{2}(?::\d{2})?(?!\d)/g;
const PERCENT_RE = /\d{1,2}(?:[.,]\d{1,2})?\s?%/g;

/** Quita de una línea lo que no son importes pero lo parecen (fechas, horas, porcentajes). */
function stripNonAmounts(line: string): string {
  // Sustituye por espacios de la misma longitud: los índices siguen alineados con la línea original.
  const blank = (m: string) => " ".repeat(m.length);
  return line
    .replace(DATE_ISO_RE, blank)
    .replace(DATE_NUMERIC_RE, blank)
    .replace(DATE_TEXT_RE, blank)
    .replace(DATE_TEXT_MONTH_FIRST_RE, blank)
    .replace(TIME_RE, blank)
    .replace(PERCENT_RE, blank);
}

const AMOUNT_RE = /(?<![\d.,])(-\s?)?(\d{1,3}(?:[.,]\d{3})+|\d+)\s?[.,]\s?(\d{2})(?![\d])/g;
const INT_EUR_RE = /(?<![\d.,])(\d{1,3}(?:\.\d{3})+|\d{1,5})\s?(?:€|EUR\b|EUROS\b)/g;

/** Monedas sin decimales, con el símbolo delante: "¥1,250", "₩ 12.500", "¥980". */
const WHOLE_AMOUNT_RE = /[¥￥₩₫]\s?(\d{1,3}(?:[.,]\d{3})+|\d{1,9})(?!\d|[.,]\d)/g;

interface Amount {
  cents: number;
  index: number;
  /** false si el importe no tenía decimales ("15 €"): más propenso a lecturas erróneas. */
  decimal: boolean;
  /** Importe de una moneda sin decimales: cifras mucho más altas que en euros son normales. */
  whole?: boolean;
}

/** Importes de una línea (ya corregida y en mayúsculas), de izquierda a derecha. */
function amountsIn(line: string): Amount[] {
  const clean = stripNonAmounts(line);
  const out: Amount[] = [];
  for (const m of clean.matchAll(AMOUNT_RE)) {
    const intPart = m[2].replace(/[.,]/g, "");
    const cents = Number(intPart) * 100 + Number(m[3]);
    if (!Number.isFinite(cents)) continue;
    out.push({ cents: m[1] ? -cents : cents, index: m.index ?? 0, decimal: true });
  }
  if (out.length === 0) {
    for (const m of clean.matchAll(WHOLE_AMOUNT_RE)) {
      out.push({ cents: Number(m[1].replace(/[.,]/g, "")) * 100, index: m.index ?? 0, decimal: true, whole: true });
    }
  }
  if (out.length === 0) {
    for (const m of clean.matchAll(INT_EUR_RE)) {
      out.push({ cents: Number(m[1].replace(/\./g, "")) * 100, index: m.index ?? 0, decimal: false });
    }
  }
  return out;
}

const lastAmount = (line: string): number | null => {
  const a = amountsIn(line);
  return a.length ? a[a.length - 1].cents : null;
};

// ───────────────────────────── palabras clave ─────────────────────────────

const TOTAL_AFTER_DISCOUNT_PHRASES = [
  "TOTAL CON DTO", "TOTAL CON DTOS", "TOTAL CON DESCUENTO", "TOTAL CON DESCUENTOS", "TOTAL TRAS DTO", "TOTAL TRAS DESCUENTO",
  "TOTAL DESPUES DTO", "TOTAL DESPUES DE DTO", "TOTAL DESPUES DEL DESCUENTO", "TOTAL DESCONTADO",
];
const TOTAL_AFTER_DISCOUNT_RE = kwRegex(TOTAL_AFTER_DISCOUNT_PHRASES);

const TOTAL_WORD_RE = kwRegex(["TOTAL"]);

const TOTAL_KEYWORDS: { re: RegExp; weight: number }[] = [
  { re: kwRegex(["TOTAL CON PROPINA", "TOTAL + PROPINA", "TOTAL MAS PROPINA"]), weight: 13 },
  { re: TOTAL_AFTER_DISCOUNT_RE, weight: 12 },
  { re: kwRegex(["TOTAL A PAGAR", "IMPORTE A PAGAR", "A PAGAR", "TOTAL PAGADO", "TOTAL COBRADO"]), weight: 12 },
  {
    re: kwRegex([
      "TOTAL EUR", "TOTAL EUROS", "TOTAL €", "TOTAL IVA INCL", "TOTAL IVA INC", "TOTAL IMP INCL", "IMPORTE TOTAL",
      "TOTAL TICKET", "TOTAL FACTURA", "TOTAL VENTA", "TOTAL OPERACION", "TOTAL IMPORTE", "TOTAL A COBRAR",
    ]),
    weight: 11,
  },
  { re: TOTAL_WORD_RE, weight: 10 },
  { re: kwRegex(["IMPORTE", "IMP. TOTAL"]), weight: 8 },
  { re: kwRegex(["TARJETA", "VISA", "MASTERCARD", "MASTER CARD", "MAESTRO", "CONTACTLESS", "PAGADO", "COBRADO", "CREDITO", "DEBITO", "DATAFONO"]), weight: 6 },
  { re: kwRegex(["SUMA", "NETO A PAGAR"]), weight: 5 },
  { re: kwRegex(["EFECTIVO", "CONTADO"]), weight: 3 },
];

/** Líneas cuyo importe NUNCA es el total. */
const NOT_TOTAL_RE = kwRegex([
  "SUBTOTAL", "SUB TOTAL", "SUB-TOTAL", "BASE", "B. IMP", "B.IMP", "IMPONIBLE", "CUOTA", "CAMBIO", "A DEVOLVER", "DEVOLVER",
  "ENTREGADO", "ENTREGA", "RECIBIDO", "DTO", "DESCUENTO", "DESC", "AHORRO", "AHORRADO", "PROPINA", "TOTAL IVA", "IVA TOTAL",
  "PUNTOS", "SALDO", "TOTAL ARTICULOS", "TOTAL ARTS", "TOTAL UDS", "TOTAL UNIDADES", "N ARTICULOS", "NUM ARTICULOS",
  "PRECIO", "EUR/KG", "€/KG", "€/L", "EUR/L", "LITROS", "REDONDEO", "TOTAL SIN IVA", "TOTAL NETO", "SIN IVA",
]);
const IVA_RE = kwRegex(["IVA", "I.V.A", "I V A"]);
const IVA_INCL_PHRASES = ["IVA INCL", "IVA INC", "I.V.A. INCL", "IVA INCLUIDO", "IMPUESTOS INCLUIDOS", "IMP INCL", "IMP. INCL"];
const IVA_INCL_RE = kwRegex(IVA_INCL_PHRASES);
const IVA_INCL_RE_G = kwRegex(IVA_INCL_PHRASES, "g");
const TOTAL_WITH_TIP_RE = kwRegex(["TOTAL CON PROPINA", "TOTAL + PROPINA", "TOTAL MAS PROPINA"]);
const GIVEN_RE = kwRegex(["ENTREGADO", "ENTREGA", "RECIBIDO", "EFECTIVO"]);
const CHANGE_RE = kwRegex(["CAMBIO", "A DEVOLVER", "DEVOLVER", "SU CAMBIO"]);
const CARD_RE = kwRegex([
  "TARJETA", "VISA", "MASTERCARD", "MASTER CARD", "MAESTRO", "CONTACTLESS", "SIN CONTACTO", "AMEX", "AMERICAN EXPRESS",
  "CREDITO", "DEBITO", "DATAFONO", "APPLE PAY", "GOOGLE PAY", "TPV", "AUTORIZACION", "ARC", "AID",
]);
const CASH_RE = kwRegex(["EFECTIVO", "CONTADO", "METALICO", "ENTREGADO", "CAMBIO"]);
const TAX_TOTAL_RE = kwRegex(["TOTAL IVA", "IVA TOTAL", "TOTAL CUOTA", "CUOTA TOTAL", "TOTAL CUOTAS", "TOTAL IMPUESTOS", "IMPUESTOS"]);
const CUOTA_RE = kwRegex(["CUOTA", "CUOTA IVA"]);
const BASE_RE = kwRegex(["BASE", "IMPONIBLE", "B. IMP", "B.IMP"]);
const DATE_LABEL_RE = kwRegex(["FECHA", "FEC", "DATE"]);
const TIME_LABEL_RE = kwRegex(["HORA", "HORAS", "TIME"]);
/** Entrada a un aparcamiento, apertura de una mesa…: aún no se ha pagado. */
const TIME_BEFORE_PAYING_RE = kwRegex(["ENTRADA", "APERTURA", "INICIO", "LLEGADA"]);
/** Horario del comercio o duración de una estancia, no hora de la compra. */
const OTHER_TIME_RE = kwRegex(["HORARIO", "HORARI", "ABIERTO", "ABRIMOS", "CERRAMOS", "LUNES", "DOMINGO", "DOMINGOS", "FESTIVOS", "OPENING", "OPEN", "TIEMPO", "DURACION", "ESTANCIA"]);

// ───────────────────────────── comercios conocidos ─────────────────────────────

interface Chain {
  name: string;
  /** Frases a buscar (mayúsculas, sin acentos). */
  match: string[];
  category: string;
  /** Si true, solo se acepta como palabra completa en las primeras líneas (nombres cortos/ambiguos). */
  strict?: boolean;
}

const CHAINS: Chain[] = [
  { name: "Mercadona", match: ["MERCADONA"], category: "supermercado" },
  { name: "Carrefour", match: ["CARREFOUR"], category: "supermercado" },
  { name: "Lidl", match: ["LIDL"], category: "supermercado" },
  { name: "Dia", match: ["DIA RETAIL", "SUPERMERCADOS DIA", "DISTRIBUIDORA INTERNACIONAL DE ALIMENTACION", "DIA %", "DIA"], category: "supermercado", strict: true },
  { name: "Aldi", match: ["ALDI"], category: "supermercado" },
  { name: "Alcampo", match: ["ALCAMPO"], category: "supermercado" },
  { name: "Eroski", match: ["EROSKI"], category: "supermercado" },
  { name: "Consum", match: ["CONSUM"], category: "supermercado", strict: true },
  { name: "Hipercor", match: ["HIPERCOR"], category: "supermercado" },
  { name: "Ahorramas", match: ["AHORRAMAS"], category: "supermercado" },
  { name: "Caprabo", match: ["CAPRABO"], category: "supermercado" },
  { name: "Condis", match: ["CONDIS"], category: "supermercado" },
  { name: "Bonpreu", match: ["BONPREU"], category: "supermercado" },
  { name: "Gadis", match: ["GADIS"], category: "supermercado" },
  { name: "Froiz", match: ["FROIZ"], category: "supermercado" },
  { name: "Spar", match: ["SPAR"], category: "supermercado", strict: true },
  { name: "Simply", match: ["SIMPLY"], category: "supermercado", strict: true },
  { name: "Supercor", match: ["SUPERCOR"], category: "supermercado" },
  { name: "El Corte Inglés", match: ["EL CORTE INGLES", "CORTE INGLES"], category: "compras" },
  { name: "Repsol", match: ["REPSOL"], category: "combustible" },
  { name: "Cepsa", match: ["CEPSA"], category: "combustible" },
  { name: "Moeve", match: ["MOEVE"], category: "combustible" },
  { name: "BP", match: ["BP OIL", "BP"], category: "combustible", strict: true },
  { name: "Shell", match: ["SHELL"], category: "combustible", strict: true },
  { name: "Galp", match: ["GALP"], category: "combustible", strict: true },
  { name: "Petronor", match: ["PETRONOR"], category: "combustible" },
  { name: "Ballenoil", match: ["BALLENOIL"], category: "combustible" },
  { name: "Plenoil", match: ["PLENOIL"], category: "combustible" },
  { name: "Zara", match: ["ZARA"], category: "compras", strict: true },
  { name: "Primark", match: ["PRIMARK"], category: "compras" },
  { name: "Mango", match: ["MANGO"], category: "compras", strict: true },
  { name: "H&M", match: ["H&M", "H & M", "HENNES"], category: "compras", strict: true },
  { name: "Pull&Bear", match: ["PULL&BEAR", "PULL & BEAR", "PULL AND BEAR"], category: "compras" },
  { name: "Bershka", match: ["BERSHKA"], category: "compras" },
  { name: "Stradivarius", match: ["STRADIVARIUS"], category: "compras" },
  { name: "Decathlon", match: ["DECATHLON"], category: "compras" },
  { name: "IKEA", match: ["IKEA"], category: "vivienda" },
  { name: "Leroy Merlin", match: ["LEROY MERLIN", "LEROY"], category: "vivienda" },
  { name: "Bricomart", match: ["BRICOMART"], category: "vivienda" },
  { name: "MediaMarkt", match: ["MEDIAMARKT", "MEDIA MARKT"], category: "compras" },
  { name: "Fnac", match: ["FNAC"], category: "compras", strict: true },
  { name: "Amazon", match: ["AMAZON"], category: "compras" },
  { name: "Glovo", match: ["GLOVO"], category: "restaurantes" },
  { name: "Just Eat", match: ["JUST EAT"], category: "restaurantes" },
  { name: "Uber Eats", match: ["UBER EATS"], category: "restaurantes" },
  { name: "McDonald's", match: ["MCDONALD'S", "MCDONALDS", "MC DONALDS", "MCDONALD"], category: "restaurantes" },
  { name: "Burger King", match: ["BURGER KING"], category: "restaurantes" },
  { name: "Telepizza", match: ["TELEPIZZA"], category: "restaurantes" },
  { name: "Domino's Pizza", match: ["DOMINOS PIZZA", "DOMINO'S"], category: "restaurantes" },
  { name: "KFC", match: ["KFC", "KENTUCKY FRIED"], category: "restaurantes", strict: true },
  { name: "Starbucks", match: ["STARBUCKS"], category: "restaurantes" },
  { name: "100 Montaditos", match: ["100 MONTADITOS", "MONTADITOS"], category: "restaurantes" },
  { name: "Rodilla", match: ["RODILLA"], category: "restaurantes" },
  { name: "VIPS", match: ["VIPS"], category: "restaurantes", strict: true },
  { name: "Foster's Hollywood", match: ["FOSTER'S HOLLYWOOD", "FOSTERS HOLLYWOOD"], category: "restaurantes" },
  { name: "Goiko", match: ["GOIKO"], category: "restaurantes" },
  { name: "Renfe", match: ["RENFE"], category: "transporte" },
  { name: "Cabify", match: ["CABIFY"], category: "transporte" },
  { name: "Uber", match: ["UBER"], category: "transporte", strict: true },
  { name: "Bolt", match: ["BOLT"], category: "transporte", strict: true },
  { name: "FreeNow", match: ["FREENOW", "FREE NOW"], category: "transporte" },
  { name: "Alsa", match: ["ALSA"], category: "transporte", strict: true },
  { name: "Iryo", match: ["IRYO"], category: "transporte", strict: true },
  { name: "Ouigo", match: ["OUIGO"], category: "transporte" },
  { name: "Saba", match: ["SABA"], category: "transporte", strict: true },
  { name: "Empark", match: ["EMPARK"], category: "transporte" },
  { name: "Telpark", match: ["TELPARK"], category: "transporte" },
  { name: "Cinesa", match: ["CINESA"], category: "ocio" },
  { name: "Yelmo Cines", match: ["YELMO"], category: "ocio" },
];

/**
 * Forma "solo letras" para comparar con nombres de comercios:
 * dígitos confundibles → letras, resto de símbolos → espacio.
 */
function letterForm(line: string): string {
  return upper(line)
    .replace(/0/g, "O")
    .replace(/1/g, "I")
    .replace(/5/g, "S")
    .replace(/8/g, "B")
    .replace(/3/g, "E")
    .replace(/4/g, "A")
    .replace(/[|!]/g, "I")
    .replace(/[^A-Z&' ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Distancia mínima de edición de `pattern` contra cualquier subcadena de `text` (Sellers). */
function approxSubstringDistance(pattern: string, text: string): number {
  const m = pattern.length;
  let prev = new Array<number>(m + 1);
  for (let i = 0; i <= m; i++) prev[i] = i;
  let best = prev[m];
  for (let j = 1; j <= text.length; j++) {
    const cur = new Array<number>(m + 1);
    cur[0] = 0;
    for (let i = 1; i <= m; i++) {
      const cost = pattern[i - 1] === text[j - 1] ? 0 : 1;
      cur[i] = Math.min(prev[i] + 1, cur[i - 1] + 1, prev[i - 1] + cost);
    }
    best = Math.min(best, cur[m]);
    prev = cur;
  }
  return best;
}

const ONLY_LETTERS = (s: string) => s.replace(/[^A-Z&]/g, "");

function findChain(lines: string[]): { chain: Chain; lineIndex: number; exact: boolean } | null {
  const head = lines.slice(0, 12);
  let best: { chain: Chain; lineIndex: number; exact: boolean; score: number } | null = null;
  for (let lineIndex = 0; lineIndex < head.length; lineIndex++) {
    const lf = letterForm(head[lineIndex]);
    if (!lf) continue;
    const words = ` ${lf} `;
    const compact = ONLY_LETTERS(lf);
    for (const chain of CHAINS) {
      for (const phrase of chain.match) {
        const target = upper(phrase);
        let exact = false;
        let fuzzyHit = false;
        if (chain.strict) {
          // Nombre corto o ambiguo: palabra completa y en la cabecera.
          if (lineIndex > 5) continue;
          const re = new RegExp(`(?:^|[^A-Z&])${escapeRe(target)}(?:$|[^A-Z&])`);
          exact = re.test(words);
          // "DIA" a secas solo si es casi toda la línea (no "DIA 12/03").
          if (exact && target === "DIA" && ONLY_LETTERS(lf).length > 6) exact = false;
        } else {
          const t = ONLY_LETTERS(target);
          exact = compact.includes(t);
          if (!exact && t.length >= 6) {
            fuzzyHit = approxSubstringDistance(t, compact) <= Math.floor(t.length / 5);
          } else if (!exact && t.length >= 4 && lineIndex <= 3) {
            // Nombre corto en la cabecera: una sola letra perdida/cambiada ("LDL" → LIDL),
            // misma inicial y palabra completa.
            fuzzyHit = lf
              .split(" ")
              .some((w) => w[0] === t[0] && Math.abs(w.length - t.length) <= 1 && w.length >= 3 && approxSubstringDistance(t, w) <= 1 && approxSubstringDistance(w, t) <= 1);
          }
        }
        if (!exact && !fuzzyHit) continue;
        const score = (exact ? 10 : 6) + target.length / 10 - lineIndex * 0.2;
        if (!best || score > best.score) best = { chain, lineIndex, exact, score };
      }
    }
  }
  return best ? { chain: best.chain, lineIndex: best.lineIndex, exact: best.exact } : null;
}

// ───────────────────────────── categoría por palabras clave ─────────────────────────────

const CATEGORY_RULES: { category: string; re: RegExp; weight: number }[] = [
  { category: "combustible", re: kwRegex(["GASOLEO", "GASOIL", "DIESEL", "SIN PLOMO", "S/PLOMO", "SP95", "SP 95", "SP98", "SP 98", "GASOLINA", "EFITEC", "ESTACION DE SERVICIO", "E.S.", "SURTIDOR", "CARBURANTE", "ADBLUE", "AUTOGAS"]), weight: 4 },
  { category: "salud", re: kwRegex(["FARMACIA", "PARAFARMACIA", "MEDICAMENTO", "CLINICA", "DENTAL", "OPTICA", "IBUPROFENO", "PARACETAMOL", "RECETA"]), weight: 4 },
  { category: "transporte", re: kwRegex(["PARKING", "APARCAMIENTO", "APARCAMENT", "TAXI", "BILLETE", "METRO", "PEAJE", "AUTOPISTA", "AUTOBUS", "ESTACIONAMIENTO", "ZONA AZUL", "ORA", "TARIFA", "TIEMPO ESTANCIA", "ENTRADA", "SALIDA", "TRAYECTO"]), weight: 3 },
  { category: "restaurantes", re: kwRegex(["RESTAURANTE", "RESTAURANT", "BAR", "CAFETERIA", "CAFE", "CAFES", "MENU", "MENU DEL DIA", "MESA", "COMENSALES", "CAMARERO", "CERVEZA", "CANA", "CANAS", "TAPA", "TAPAS", "RACION", "BOCADILLO", "PROPINA", "CROISSANT", "TOSTADA", "CORTADO", "CAPUCCINO", "CAPPUCCINO", "REFRESCO", "VINO", "POSTRE", "PIZZERIA", "TABERNA", "MESON", "ASADOR", "CERVECERIA", "BRASERIA", "SIDRERIA", "HAMBURGUESERIA"]), weight: 2 },
  { category: "supermercado", re: kwRegex(["SUPERMERCADO", "SUPERMERCADOS", "HIPERMERCADO", "ALIMENTACION", "FRUTERIA", "CARNICERIA", "PANADERIA", "PESCADERIA", "ULTRAMARINOS", "LECHE", "HUEVOS", "YOGUR", "PAN", "TOMATE", "PLATANO", "POLLO", "BOLSA", "KG"]), weight: 1 },
  { category: "ocio", re: kwRegex(["CINE", "CINES", "TEATRO", "MUSEO", "CONCIERTO", "ENTRADAS", "BOLERA", "TAQUILLA"]), weight: 3 },
  { category: "viajes", re: kwRegex(["HOTEL", "HOSTAL", "ALOJAMIENTO", "PERNOCTACION", "HABITACION", "CHECK-IN", "AEROPUERTO"]), weight: 3 },
  { category: "compras", re: kwRegex(["TALLA", "PRENDA", "ROPA", "CALZADO", "ZAPATERIA", "BOUTIQUE", "MODA", "TEXTIL", "ELECTRONICA", "FERRETERIA", "LIBRERIA", "PAPELERIA", "JUGUETERIA", "CAMBIOS Y DEVOLUCIONES", "PERFUMERIA"]), weight: 2 },
  { category: "mascotas", re: kwRegex(["VETERINARIO", "VETERINARIA", "MASCOTA", "MASCOTAS", "PIENSO", "TIENDANIMAL", "KIWOKO"]), weight: 4 },
  { category: "educacion", re: kwRegex(["ACADEMIA", "MATRICULA", "COLEGIO", "UNIVERSIDAD", "CURSO"]), weight: 3 },
];

function categorizeByKeywords(lines: string[]): { category: string; score: number } | null {
  const scores = new Map<string, number>();
  for (const line of lines) {
    const u = upper(line);
    for (const rule of CATEGORY_RULES) {
      if (rule.re.test(u)) scores.set(rule.category, (scores.get(rule.category) ?? 0) + rule.weight);
    }
  }
  let best: { category: string; score: number } | null = null;
  for (const [category, score] of scores) {
    if (!best || score > best.score) best = { category, score };
  }
  return best && best.score >= 2 ? best : null;
}

// ───────────────────────────── nombre del comercio genérico ─────────────────────────────

const SKIP_MERCHANT_RE = kwRegex([
  "NIF", "N.I.F", "CIF", "C.I.F", "NIE", "FACTURA", "SIMPLIFICADA", "TICKET", "TIQUE", "FRA", "TEL", "TELF", "TLF", "TFNO",
  "TELEFONO", "FAX", "CALLE", "AVDA", "AVENIDA", "PLAZA", "PZA", "CTRA", "CARRETERA", "PASEO", "POLIGONO", "CAMINO",
  "RONDA", "TRAVESIA", "GRACIAS", "BIENVENIDO", "BIENVENIDOS", "WWW", "HTTP", "FECHA", "HORA", "CAJA", "CAJERO",
  "OPERADOR", "ATENDIDO", "VENDEDOR", "MESA", "DOCUMENTO", "COPIA", "CLIENTE", "TERMINAL", "COMERCIO", "PEDIDO",
  "TOTAL", "IVA", "DESCRIPCION", "CANT", "IMPORTE", "PRECIO", "UDS", "REGISTRO MERCANTIL", "INSCRITA", "TOMO", "FOLIO",
]);
const ADDRESS_RE = /(?:^|\s)(?:C\/|C\.\/|AV\.|AVD\.|PL\.|P[ºo°]|N[ºo°]\s?\d|CP\s?\d|\d{5}\s+[A-Z]|KM\.?\s?\d|[ANCM]-[IVX\d]+)/;
const NIF_RE = /(?<![A-Z0-9])(?:[A-HJNP-SUVW][\s.-]?\d{7}[\s.-]?[0-9A-J]|\d{8}[\s.-]?[A-Z])(?![A-Z0-9])/;
const PHONE_RE = /(?<!\d)(?:\+?34\s?)?[6789]\d{2}[\s.]?\d{2,3}[\s.]?\d{2,3}[\s.]?\d{0,3}(?!\d)/;
const LEGAL_SUFFIX_RE = /[\s,]+(?:S\.?\s?L\.?\s?U\.?|S\.?\s?L\.?|S\.?\s?A\.?\s?U\.?|S\.?\s?A\.?|S\.?\s?COOP\.?|S\.?\s?C\.?|C\.?\s?B\.?)\s*$/i;
const SMALL_WORDS = new Set(["de", "del", "la", "las", "el", "los", "y", "e", "en", "a", "al"]);

function titleCase(s: string): string {
  return s
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .map((w, i) => {
      if (i > 0 && SMALL_WORDS.has(w)) return w;
      return w.replace(/^(\p{L})/u, (c) => c.toUpperCase()).replace(/([-'.&])(\p{L})/gu, (_, sep: string, c: string) => sep + c.toUpperCase());
    })
    .join(" ");
}

export function cleanMerchantName(raw: string): string | null {
  let s = raw
    .replace(/[*_=~#<>{}[\]"`^]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  s = s.replace(/^[^\p{L}\d]+|[^\p{L}\d.)'&]+$/gu, "").trim();
  for (let i = 0; i < 2; i++) s = s.replace(LEGAL_SUFFIX_RE, "").trim();
  s = s.replace(/[,.\-–]+$/, "").trim();
  if ((s.match(/\p{L}/gu) ?? []).length < 3) return null;
  return titleCase(s).slice(0, 60);
}

function genericMerchant(lines: string[]): { name: string; score: number } | null {
  let best: { name: string; score: number } | null = null;
  lines.slice(0, 8).forEach((raw, i) => {
    const line = raw.trim();
    const u = upper(line);
    if (line.length < 3 || line.length > 48) return;
    if (SKIP_MERCHANT_RE.test(u) || ADDRESS_RE.test(u) || NIF_RE.test(u) || PHONE_RE.test(u)) return;
    if (amountsIn(fixDigits(u)).length > 0) return;
    if (DATE_NUMERIC_RE.test(u) || DATE_TEXT_RE.test(u)) {
      DATE_NUMERIC_RE.lastIndex = 0;
      DATE_TEXT_RE.lastIndex = 0;
      return;
    }
    const letters = (line.match(/\p{L}/gu) ?? []).length;
    const nonSpace = line.replace(/\s/g, "").length;
    if (letters < 3 || letters / nonSpace < 0.7) return;
    const words = line.split(/\s+/).filter((w) => /\p{L}{3,}/u.test(w));
    if (words.length === 0) return;
    // Palabras con aspecto de basura del OCR (sin vocales, consonantes imposibles).
    const plausible = words.filter((w) => /[AEIOUÁÉÍÓÚaeiouáéíóú]/.test(w)).length;
    if (plausible === 0) return;
    const upperRatio = (line.match(/\p{Lu}/gu) ?? []).length / letters;
    const score = 10 - i * 1.5 + (upperRatio > 0.8 ? 1.5 : 0) + Math.min(words.length, 3) * 0.3 + (plausible / words.length) * 2;
    const name = cleanMerchantName(line);
    if (!name) return;
    if (!best || score > best.score) best = { name, score };
  });
  return best;
}

// ───────────────────────────── fecha y hora ─────────────────────────────

const pad = (n: number) => String(n).padStart(2, "0");

function toIso(y: number, m: number, d: number): string | null {
  const year = y < 100 ? 2000 + y : y;
  const iso = `${year}-${pad(m)}-${pad(d)}`;
  return isISODate(iso) ? iso : null;
}

/** Fechas escritas en una línea ya corregida y en mayúsculas. */
function datesIn(line: string): string[] {
  const found: (string | null)[] = [];
  for (const m of line.matchAll(DATE_ISO_RE)) found.push(toIso(+m[1], +m[2], +m[3]));
  for (const m of line.matchAll(DATE_NUMERIC_RE)) {
    const a = +m[1];
    const b = +m[2];
    const y = +m[3];
    // Día primero (España); si no cuadra, prueba mes primero (tickets extranjeros).
    found.push(toIso(y, b, a) ?? (b > 12 && a <= 12 ? toIso(y, a, b) : null));
  }
  for (const m of line.matchAll(DATE_TEXT_RE)) found.push(toIso(+m[3], MONTHS[m[2]], +m[1]));
  for (const m of line.matchAll(DATE_TEXT_MONTH_FIRST_RE)) found.push(toIso(+m[3], MONTHS[m[1]], +m[2]));
  return found.filter((iso) => iso !== null);
}

function findDate(lines: string[], today: string): string | null {
  const minIso = `${Number(today.slice(0, 4)) - 15}-01-01`;
  const candidates: { iso: string; score: number; order: number }[] = [];
  let order = 0;
  for (const line of lines) {
    const score = DATE_LABEL_RE.test(line) ? 2 : 1;
    for (const iso of datesIn(line)) {
      if (iso <= today && iso >= minIso) candidates.push({ iso, score, order: order++ });
    }
  }
  if (candidates.length === 0) return null;
  candidates.sort((x, y) => y.score - x.score || x.order - y.order);
  return candidates[0].iso;
}

const CLOCK_RE = /(?<!\d|\d[:.,])(\d{1,2})[:H](\d{2})(?::\d{2})?(?![:\d])(?:\s?([AP])\.?\s?M(?![A-Z]))?/g;

/** Horas escritas en una línea ya corregida y en mayúsculas, como "HH:MM" de 24 horas. */
function timesIn(line: string): string[] {
  return [...line.matchAll(CLOCK_RE)]
    .map(([, hour, minutes, half]) => {
      const h = half ? (Number(hour) % 12) + (half === "P" ? 12 : 0) : Number(hour);
      return `${pad(h)}:${minutes}`;
    })
    // "00:00" es lo que imprime una caja que no sabe la hora.
    .filter((time) => isClockTime(time) && time !== "00:00");
}

/**
 * Hora de la compra: la que va con la fecha del ticket o la que se anuncia como tal ("HORA 18:42").
 * Cualquier otra se ignora (el horario de la tienda, por ejemplo): mejor ninguna que una inventada.
 */
function findTime(lines: string[], date: string | null): string | null {
  const dated = lines.map((line) => date !== null && datesIn(line).includes(date));
  let best = { time: null as string | null, score: 0 };
  for (const [i, line] of lines.entries()) {
    const times = timesIn(line);
    // Sin fecha, dos horas en una línea son un horario: "DE 9:00 A 21:00".
    if (times.length === 0 || (!dated[i] && (times.length > 1 || OTHER_TIME_RE.test(line)))) continue;
    const near = dated[i] ? 4 : TIME_LABEL_RE.test(line) ? 3 : dated[i - 1] || dated[i + 1] ? 2 : 0;
    const score = near && TIME_BEFORE_PAYING_RE.test(line) ? 1 : near;
    if (score > best.score) best = { time: times[0], score };
  }
  return best.time;
}

// ───────────────────────────── IVA ─────────────────────────────

const VAT_RATES = [4, 5, 10, 21, 7, 3, 2, 0];

interface TaxInfo {
  taxCents: number | null;
  baseCents: number | null;
  /** Líneas de IVA con tipo pero cuyas cifras no cuadran (p. ej. un dígito mal leído). */
  unresolved?: { rate: number; amounts: number[] }[];
}

function findTax(lines: string[]): TaxInfo {
  // 1) Línea explícita de total de IVA.
  for (const line of lines) {
    if (TAX_TOTAL_RE.test(line) && !BASE_RE.test(line) && !IVA_INCL_RE.test(line)) {
      const a = amountsIn(line).filter((x) => x.cents > 0);
      if (a.length === 1) return { taxCents: a[0].cents, baseCents: null };
    }
  }
  // 2) Desglose por tipos: "21% 10,00 2,10 12,10", "IVA 10% BASE 9,09 CUOTA 0,91".
  const seen = new Set<string>();
  const unresolved: { rate: number; amounts: number[] }[] = [];
  let tax = 0;
  let base = 0;
  let found = false;
  for (const line of lines) {
    const rateMatch = line.match(/(?<![\d.,])(\d{1,2})(?:[.,]0{1,2})?\s?%/);
    if (!rateMatch) continue;
    const rate = Number(rateMatch[1]);
    if (!VAT_RATES.includes(rate) || rate === 0) continue;
    // En una fila de IVA, un guion suelto antes de la cifra ("21% -   7,69") es ruido del OCR,
    // no un signo: solo es negativo si va pegado ("-2,00").
    const amounts = amountsIn(line.replace(/-\s+(?=\d)/g, " "))
      .map((a) => a.cents)
      .filter((c) => c > 0);
    let pair: [number, number] | null = null;
    for (let i = 0; i < amounts.length && !pair; i++) {
      for (let j = 0; j < amounts.length; j++) {
        if (i === j) continue;
        const expected = Math.round((amounts[i] * rate) / 100);
        if (Math.abs(expected - amounts[j]) <= 2 && amounts[j] < amounts[i]) {
          pair = [amounts[i], amounts[j]];
          break;
        }
      }
    }
    // Total con IVA + cuota (sin base): cuota ≈ total·r/(100+r).
    if (!pair) {
      for (let i = 0; i < amounts.length && !pair; i++) {
        for (let j = 0; j < amounts.length; j++) {
          if (i === j) continue;
          const expected = Math.round((amounts[i] * rate) / (100 + rate));
          if (Math.abs(expected - amounts[j]) <= 2 && amounts[j] < amounts[i]) {
            pair = [amounts[i] - amounts[j], amounts[j]];
            break;
          }
        }
      }
    }
    if (pair) {
      const key = `${rate}:${pair[0]}:${pair[1]}`;
      if (seen.has(key)) continue;
      seen.add(key);
      base += pair[0];
      tax += pair[1];
      found = true;
    } else if (IVA_RE.test(line) && !IVA_INCL_RE.test(line) && amounts.length === 1 && !TOTAL_WORD_RE.test(line)) {
      // "IVA 21% 2,10" — una sola cifra en una línea de IVA: es la cuota.
      const key = `${rate}:?:${amounts[0]}`;
      if (seen.has(key)) continue;
      seen.add(key);
      tax += amounts[0];
      found = true;
    } else if (amounts.length >= 2) {
      unresolved.push({ rate, amounts });
    }
  }
  if (found) return { taxCents: tax, baseCents: base > 0 ? base : null };
  // 3) "CUOTA 2,10" / "IVA 2,10" sin porcentaje.
  for (const line of lines) {
    if ((CUOTA_RE.test(line) || IVA_RE.test(line)) && !BASE_RE.test(line) && !IVA_INCL_RE.test(line) && !TOTAL_WORD_RE.test(line)) {
      const a = amountsIn(line).filter((x) => x.cents > 0);
      if (a.length === 1) return { taxCents: a[0].cents, baseCents: null };
    }
  }
  return { taxCents: null, baseCents: null, unresolved };
}

/**
 * Si la única línea de IVA no cuadra (cuota mal leída), pero alguna de sus cifras es una
 * base coherente con el total (base + base·tipo ≈ total), la cuota es total − base.
 */
function recoverTaxFromTotal(tax: TaxInfo, totalCents: number | null): TaxInfo {
  if (tax.taxCents !== null || totalCents === null || tax.unresolved?.length !== 1) return tax;
  const { rate, amounts } = tax.unresolved[0];
  for (const b of amounts) {
    if (b >= totalCents) continue;
    if (Math.abs(b + Math.round((b * rate) / 100) - totalCents) <= 2) {
      return { taxCents: totalCents - b, baseCents: b };
    }
  }
  return tax;
}

// ───────────────────────────── total ─────────────────────────────

interface TotalCandidate {
  cents: number;
  score: number;
  line: number;
}

const MAX_PLAUSIBLE_CENTS = 50_000_00;
const isPlausible = (a: Amount) => Math.abs(a.cents) <= (a.whole ? MAX_PLAUSIBLE_CENTS * 100 : MAX_PLAUSIBLE_CENTS);

/** Línea compuesta casi solo por un importe (para etiquetas con el importe en la línea siguiente). */
function isAmountOnlyLine(line: string): boolean {
  const amounts = amountsIn(line);
  if (amounts.length !== 1) return false;
  const rest = stripNonAmounts(line)
    .replace(AMOUNT_RE, " ")
    .replace(/€|EUR(?:OS)?/g, " ");
  return (rest.match(/[A-Z]/g) ?? []).length <= 2;
}

// ───────────────────────────── cuadro de IVA ─────────────────────────────

/** Tipo máximo de IVA en España: sirve para saber si "total − base" puede ser un IVA. */
const MAX_VAT_RATE = 21;

interface VatTable {
  /** Línea de la fila "TOTAL" del cuadro (su primera cifra es la base, no lo que se paga). */
  totalLine: number;
  baseCents: number;
}

/**
 * Busca la fila de totales del cuadro de IVA ("BASE IMPONIBLE  CUOTA" … "TOTAL  29,11  3,57").
 * Esa línea dice TOTAL pero NO es lo que se paga. Solo cuenta como tal si, tras la base, trae
 * otra cifra (la cuota, aunque el OCR la lea mal); si además trae el total con IVA como
 * tercera cifra, no se descarta.
 */
function findVatTable(lines: string[]): VatTable | null {
  const header = lines.findIndex((l) => BASE_RE.test(l) && (CUOTA_RE.test(l) || IVA_RE.test(l)) && amountsIn(l).length === 0);
  if (header < 0) return null;
  for (let i = header + 1; i <= Math.min(header + 10, lines.length - 1); i++) {
    const line = lines[i];
    if (!TOTAL_WORD_RE.test(line)) continue;
    const amounts = amountsIn(line);
    if (amounts.length === 0 || amounts[0].cents <= 0) return null;
    const [base, tax, gross] = amounts.map((a) => a.cents);
    if (amounts.length >= 3 && Math.abs(base + tax - gross) <= 2) return null;
    const afterBase = stripNonAmounts(line).slice(amounts[0].index).replace(/^\d[\d.,\s]*?[.,]\s?\d{2}/, "");
    return /\d/.test(afterBase) ? { totalLine: i, baseCents: base } : null;
  }
  return null;
}

/** ¿Puede `total` ser la base más su IVA? */
function isGrossOf(total: number, base: number): boolean {
  return total > base && total - base <= Math.round((base * MAX_VAT_RATE) / 100) + 2;
}

/** Importe con un dígito de más pegado ("32,688"): ruido del OCR, solo se mira en líneas de total. */
const NOISY_AMOUNT_RE = /(?<![\d.,])(\d{1,5}),(\d{2})\d(?![\d.,])/;

function findTotal(lines: string[], tax: TaxInfo, table: VatTable | null): { cents: number | null; certainty: Certainty; line: number } {
  const candidates: (TotalCandidate & { noisy: boolean })[] = [];
  lines.forEach((line, i) => {
    if (table && i === table.totalLine) return;
    // "TOTAL CON PROPINA" / "TOTAL CON DTO." son totales finales aunque nombren propina o descuento.
    const withTip = TOTAL_WITH_TIP_RE.test(line) || TOTAL_AFTER_DISCOUNT_RE.test(line);
    // "TOTAL (IVA INCL.)" es un total válido aunque contenga "TOTAL IVA".
    if (!withTip && NOT_TOTAL_RE.test(line.replace(IVA_INCL_RE_G, " "))) return;
    // Las líneas de desglose de IVA ("21% 10,00 2,10 12,10") no son el total aunque digan TOTAL en la cabecera.
    if (IVA_RE.test(line) && !IVA_INCL_RE.test(line) && /\d\s?%/.test(line)) return;
    let weight = 0;
    for (const k of TOTAL_KEYWORDS) {
      if (k.re.test(line)) {
        weight = k.weight;
        break;
      }
    }
    if (weight === 0) return;
    const last = (l: string): Amount | null => {
      const a = amountsIn(l);
      return a.length ? a[a.length - 1] : null;
    };
    let found = last(line);
    let noisy = false;
    if (found === null) {
      const m = stripNonAmounts(line).match(NOISY_AMOUNT_RE);
      if (m) {
        found = { cents: Number(m[1]) * 100 + Number(m[2]), index: m.index ?? 0, decimal: true };
        noisy = true;
      }
    }
    // Importe en la(s) línea(s) siguiente(s): "TOTAL" y debajo "12,50 €".
    if (found === null) {
      const shortLabel = line.replace(/[^A-Z ]/g, " ").trim().split(/\s+/).length <= 4;
      if (!shortLabel) return;
      for (let k = i + 1; k <= Math.min(i + 2, lines.length - 1); k++) {
        if (isAmountOnlyLine(lines[k])) {
          found = last(lines[k]);
          break;
        }
        if (amountsIn(lines[k]).length > 0) break;
      }
    }
    if (found === null || found.cents <= 0 || !isPlausible(found)) return;
    // Sin decimales ("15 €") nunca alcanza certeza alta: es fácil que el OCR haya perdido "5,".
    const penalty = (found.decimal ? 0 : 3) + (noisy ? 2 : 0);
    // Con cuadro de IVA, lo que se paga es mayor que la base: una cifra igual o menor no es el total.
    if (table && found.cents <= table.baseCents && !withTip) return;
    candidates.push({ cents: found.cents, score: weight - penalty + i * 0.01, line: i, noisy });
  });

  // Validaciones cruzadas.
  let given: number | null = null;
  let change: number | null = null;
  for (const line of lines) {
    if (CHANGE_RE.test(line)) change ??= lastAmount(line);
    else if (GIVEN_RE.test(line)) given ??= lastAmount(line);
  }
  const cashTotal = given !== null && change !== null && given > change ? given - change : null;
  let vatTotal = tax.baseCents !== null && tax.taxCents !== null ? tax.baseCents + tax.taxCents : null;
  // Si las filas leídas no suman la base del cuadro, falta alguna: su suma no es el total.
  if (table && (tax.baseCents === null || Math.abs(tax.baseCents - table.baseCents) > 2)) vatTotal = null;

  const sameAmount = new Map<number, number>();
  for (const c of candidates) sameAmount.set(c.cents, (sameAmount.get(c.cents) ?? 0) + 1);
  for (const c of candidates) {
    if (cashTotal !== null && Math.abs(c.cents - cashTotal) <= 1) c.score += 3;
    if (vatTotal !== null && Math.abs(c.cents - vatTotal) <= 2) c.score += 3;
    // Coincidencia entre varias etiquetas (TOTAL = TARJETA) refuerza el importe.
    const agree = (sameAmount.get(c.cents) ?? 1) - 1;
    c.score += Math.min(agree, 2) * 0.5;
  }

  if (candidates.length > 0) {
    candidates.sort((a, b) => b.score - a.score);
    const top = candidates[0];
    let strong = top.score >= 8 || (top.score >= 6 && (top.cents === cashTotal || top.cents === vatTotal));
    // Una lectura con ruido, o que no cuadra con el cuadro de IVA, pide otra pasada del OCR.
    if (table && !isGrossOf(top.cents, table.baseCents)) strong = false;
    if (top.noisy && !(table && isGrossOf(top.cents, table.baseCents)) && top.cents !== vatTotal) strong = false;
    return { cents: top.cents, certainty: strong ? "high" : "low", line: top.line };
  }
  if (cashTotal !== null) return { cents: cashTotal, certainty: "low", line: -1 };
  if (vatTotal !== null) return { cents: vatTotal, certainty: "low", line: -1 };

  // Último recurso: el mayor importe plausible fuera de líneas de cambio/entregado/descuento.
  let fallback: { cents: number; line: number } | null = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    // Con cuadro de IVA no se adivina con "el mayor importe": sería la base o una de sus filas.
    if (table) break;
    if (NOT_TOTAL_RE.test(line) || GIVEN_RE.test(line)) continue;
    // Una línea de IVA ("IVA 21% 2,10") nunca es el total.
    if (IVA_RE.test(line) && !IVA_INCL_RE.test(line)) continue;
    for (const a of amountsIn(line)) {
      if (a.cents > 0 && isPlausible(a) && (!fallback || a.cents > fallback.cents)) fallback = { cents: a.cents, line: i };
    }
  }
  return fallback ? { cents: fallback.cents, certainty: "low", line: fallback.line } : { cents: null, certainty: "none", line: -1 };
}

// ───────────────────────────── otros campos ─────────────────────────────

function findPaymentMethod(lines: string[]): "card" | "cash" | null {
  let card = 0;
  let cash = 0;
  for (const line of lines) {
    if (CARD_RE.test(line)) card += /\*{2,}|X{4,}|\d{4}\s*$/.test(line) ? 2 : 1;
    if (CASH_RE.test(line)) {
      // "CAMBIO 0,00" en un pago con tarjeta no indica efectivo.
      const amt = lastAmount(line);
      cash += amt === 0 ? 0 : CHANGE_RE.test(line) || GIVEN_RE.test(line) ? 2 : 1;
    }
  }
  if (card === 0 && cash === 0) return null;
  return card >= cash ? "card" : "cash";
}

/** Símbolos de dólar que sí dicen de qué moneda son ("R$", "NT$"). "C$" no: es de Nicaragua y también de Canadá. */
const PREFIXED_DOLLARS = SUPPORTED_CURRENCIES.filter((c) => /^[A-Z]{1,2}\$$/.test(c.symbol) && c.symbol !== "C$").map((c) => ({
  code: c.code,
  re: new RegExp(`(?<![A-Z])${c.symbol.replace("$", "\\$")}`),
}));

/** Moneda que dice el ticket: su código, o el símbolo si lo comparten varias ("$", "¥"). null si no la dice. */
function findCurrency(text: string): string | null {
  const u = upper(text);
  const count = (re: RegExp) => (u.match(re) ?? []).length;
  const eur = count(/€|\bEUR\b|\bEUROS?\b/g);
  const dollar = count(/\$|\bUSD\b/g);
  const gbp = count(/£|\bGBP\b/g);
  // Solo con importes sin decimales: un "12,50 ¥" en un ticket de aquí es un € mal leído.
  const yen = count(/[¥￥]\s?(?:\d{1,3}(?:[.,]\d{3})+|\d{1,9})(?!\d|[.,]\d)/g);
  if (eur > 0 && eur >= dollar && eur >= gbp && eur >= yen) return "EUR";
  if (yen > dollar && yen > gbp) return "¥";
  if (dollar > gbp) {
    // "TIPO DE CAMBIO USD 18,50" no es la moneda del ticket.
    if (u.split("\n").some((line) => /\bUSD\b|\bUS\$/.test(line) && !/CAMBIO|EXCHANGE|\bRATE\b/.test(line))) return "USD";
    return PREFIXED_DOLLARS.find(({ re }) => re.test(u))?.code ?? "$";
  }
  return gbp > 0 ? "GBP" : null;
}

const ITEM_SKIP_RE = kwRegex([
  "TOTAL", "SUBTOTAL", "IVA", "BASE", "CUOTA", "CAMBIO", "ENTREGADO", "EFECTIVO", "TARJETA", "VISA", "MASTERCARD",
  "IMPORTE", "FECHA", "HORA", "NIF", "CIF", "TEL", "PAGAR", "SUMA", "PROPINA", "GRACIAS", "AUTORIZACION", "OPERACION",
]);

function findItems(lines: string[], fixed: string[], startLine: number, endLine: number): ParsedReceipt["items"] {
  const items: ParsedReceipt["items"] = [];
  for (let i = startLine; i < endLine && items.length < 60; i++) {
    const line = fixed[i];
    if (ITEM_SKIP_RE.test(line)) continue;
    const amounts = amountsIn(line);
    if (amounts.length === 0) continue;
    const last = amounts[amounts.length - 1];
    const original = lines[i];
    // Descripción: el texto anterior al primer importe, sin cantidades sueltas al principio.
    const firstIdx = stripNonAmounts(fixDigits(original)).search(AMOUNT_RE);
    let description = (firstIdx > 0 ? original.slice(0, firstIdx) : original)
      .replace(/^\s*\d+(?:[.,]\d+)?\s*(?:X|UDS?\.?|UN\.?)?\s+/i, "")
      .replace(/\s+\d+(?:[.,]\d+)?\s*(?:X|KG|UDS?\.?)?\s*$/i, "")
      .replace(/[*_=~#<>{}[\]"`^|]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if ((description.match(/\p{L}/gu) ?? []).length < 3) continue;
    description = description.slice(0, 80);
    items.push({ description, amountCents: isPlausible(last) ? last.cents : null });
  }
  return items;
}

// ───────────────────────────── punto de entrada ─────────────────────────────

/** Confianza global 0–1 según qué datos se encontraron y con qué seguridad. */
export function scoreConfidence(
  certainty: ReceiptAnalysis["certainty"],
  fields: Pick<ParsedReceipt, "date" | "categoryId" | "taxCents" | "paymentMethod">,
): number {
  let confidence = 0;
  confidence += certainty.total === "high" ? 0.45 : certainty.total === "low" ? 0.2 : 0;
  confidence += fields.date ? 0.2 : 0;
  confidence += certainty.merchant === "high" ? 0.2 : certainty.merchant === "low" ? 0.1 : 0;
  confidence += fields.categoryId ? 0.05 : 0;
  confidence += fields.taxCents !== null ? 0.05 : 0;
  confidence += fields.paymentMethod ? 0.05 : 0;
  return Math.round(Math.min(1, confidence) * 100) / 100;
}

/**
 * Límites de entrada: el texto de un ticket ocupa unos pocos KB. Sin ellos, un texto de
 * cientos de KB (OCR de una imagen que no es un ticket) bloquearía el móvil varios segundos.
 */
const MAX_INPUT_CHARS = 60_000;
const MAX_LINE_CHARS = 160;
const MAX_LINES = 400;

/** Análisis completo con el grado de certeza de cada campo. */
export function analyzeReceiptText(text: string, opts: ParseOptions = {}): ReceiptAnalysis {
  const today = opts.today && isISODate(opts.today) ? opts.today : todayISO();
  const allLines = (typeof text === "string" ? text.slice(0, MAX_INPUT_CHARS) : "")
    .replace(/\r/g, "")
    .split("\n")
    // Se colapsan los espacios ANTES de recortar: el OCR conserva los huecos entre descripción e importe.
    .map((l) => l.replace(/[ \t]+/g, " ").slice(0, MAX_LINE_CHARS))
    .map((l) => l.replace(/[\t ]+/g, " ").replace(/\s{2,}/g, "  ").trim())
    .filter((l) => l.replace(/[^\p{L}\d]/gu, "").length > 0);
  // Un ticket real tiene decenas de líneas (los largos, ~200). Con texto basura enorme se
  // conservan la cabecera (comercio, fecha) y el pie (total, pago).
  const lines =
    allLines.length > MAX_LINES ? [...allLines.slice(0, MAX_LINES / 2), ...allLines.slice(-MAX_LINES / 2)] : allLines;
  // Copia normalizada para números y palabras clave: mayúsculas, sin acentos, dígitos corregidos.
  const fixed = lines.map((l) => upper(fixDigits(l)).replace(/\s{2,}/g, " "));

  const tax = findTax(fixed);
  const table = findVatTable(fixed);
  const total = findTotal(fixed, tax, table);
  const date = findDate(fixed, today);
  const chain = findChain(lines);
  const generic = chain ? null : genericMerchant(lines);
  const merchant = chain?.chain.name ?? generic?.name ?? null;

  const keywordCategory = categorizeByKeywords(fixed);
  const categoryId = chain?.chain.category ?? keywordCategory?.category ?? null;

  const firstAmountLine = fixed.findIndex((l) => amountsIn(l).length > 0);
  const itemsEnd = total.line >= 0 ? total.line : fixed.length;
  const items = firstAmountLine >= 0 ? findItems(lines, fixed, firstAmountLine, itemsEnd) : [];

  // El IVA no puede superar el total.
  const recovered = recoverTaxFromTotal(tax, total.cents);
  let taxCents = recovered.taxCents;
  if (taxCents !== null && total.cents !== null && taxCents >= total.cents) taxCents = null;
  // Con la base del cuadro y el total pagado, el IVA es exacto aunque alguna fila se lea mal.
  taxCents = vatFromTable(total.cents, table?.baseCents ?? null, taxCents);

  const certainty: ReceiptAnalysis["certainty"] = {
    total: total.certainty,
    date: date ? "high" : "none",
    merchant: chain ? (chain.exact ? "high" : "low") : generic ? "low" : "none",
    category: chain ? "high" : keywordCategory ? (keywordCategory.score >= 4 ? "high" : "low") : "none",
  };

  const payment = findPaymentMethod(fixed);
  const confidence = scoreConfidence(certainty, { date, categoryId, taxCents, paymentMethod: payment });
  return {
    parsed: {
      merchant,
      date,
      time: findTime(fixed, date),
      totalCents: total.cents,
      taxCents,
      currency: findCurrency(lines.join("\n")),
      categoryId,
      paymentMethod: payment,
      items,
      confidence,
    },
    certainty,
    baseCents: recovered.baseCents,
    vatBaseCents: table?.baseCents ?? null,
  };
}

/**
 * IVA = total pagado − base del cuadro, si es un IVA posible y no contradice las filas leídas
 * (si faltan filas, su suma solo puede quedarse corta). Si no, se conserva `fallback`.
 */
export function vatFromTable(totalCents: number | null, vatBaseCents: number | null, fallback: number | null): number | null {
  if (totalCents === null || vatBaseCents === null || !isGrossOf(totalCents, vatBaseCents)) return fallback;
  const exact = totalCents - vatBaseCents;
  return fallback !== null && fallback > exact + 2 ? fallback : exact;
}

/** Interpreta el texto OCR de un ticket español y devuelve los datos del gasto. */
export function parseReceiptText(text: string, opts: ParseOptions = {}): ParsedReceipt {
  return analyzeReceiptText(text, opts).parsed;
}
