/**
 * Dinero: todos los importes se guardan como enteros en unidades menores
 * (céntimos) para evitar errores de coma flotante.
 */

import type { Lang } from "./i18n";

/**
 * Monedas que se pueden elegir. Todas tienen tipo de cambio en `server/market/fx.ts`. Las de tres
 * decimales (dinar kuwaití, tunecino…) no están: aquí la unidad menor tiene dos o ninguno.
 */
export const SUPPORTED_CURRENCIES = [
  { code: "EUR", name: "Euro", nameEn: "Euro", symbol: "€" },
  { code: "USD", name: "Dólar estadounidense", nameEn: "US dollar", symbol: "$" },
  { code: "GBP", name: "Libra esterlina", nameEn: "Pound sterling", symbol: "£" },
  { code: "JPY", name: "Yen japonés", nameEn: "Japanese yen", symbol: "¥" },
  { code: "CHF", name: "Franco suizo", nameEn: "Swiss franc", symbol: "CHF" },
  { code: "CNY", name: "Yuan chino", nameEn: "Chinese yuan", symbol: "¥" },
  { code: "AED", name: "Dírham de los Emiratos", nameEn: "UAE dirham", symbol: "AED" },
  { code: "ARS", name: "Peso argentino", nameEn: "Argentine peso", symbol: "$" },
  { code: "AUD", name: "Dólar australiano", nameEn: "Australian dollar", symbol: "$" },
  { code: "BAM", name: "Marco bosnio", nameEn: "Bosnian mark", symbol: "KM" },
  { code: "BDT", name: "Taka bangladesí", nameEn: "Bangladeshi taka", symbol: "৳" },
  { code: "BOB", name: "Boliviano", nameEn: "Bolivian boliviano", symbol: "Bs" },
  { code: "BRL", name: "Real brasileño", nameEn: "Brazilian real", symbol: "R$" },
  { code: "CAD", name: "Dólar canadiense", nameEn: "Canadian dollar", symbol: "$" },
  { code: "CLP", name: "Peso chileno", nameEn: "Chilean peso", symbol: "$" },
  { code: "COP", name: "Peso colombiano", nameEn: "Colombian peso", symbol: "$" },
  { code: "CRC", name: "Colón costarricense", nameEn: "Costa Rican colón", symbol: "₡" },
  { code: "CZK", name: "Corona checa", nameEn: "Czech koruna", symbol: "Kč" },
  { code: "DKK", name: "Corona danesa", nameEn: "Danish krone", symbol: "kr" },
  { code: "DOP", name: "Peso dominicano", nameEn: "Dominican peso", symbol: "RD$" },
  { code: "EGP", name: "Libra egipcia", nameEn: "Egyptian pound", symbol: "E£" },
  { code: "GEL", name: "Lari georgiano", nameEn: "Georgian lari", symbol: "₾" },
  { code: "GHS", name: "Cedi ghanés", nameEn: "Ghanaian cedi", symbol: "GH₵" },
  { code: "GTQ", name: "Quetzal guatemalteco", nameEn: "Guatemalan quetzal", symbol: "Q" },
  { code: "HKD", name: "Dólar de Hong Kong", nameEn: "Hong Kong dollar", symbol: "HK$" },
  { code: "HNL", name: "Lempira hondureño", nameEn: "Honduran lempira", symbol: "L" },
  { code: "HUF", name: "Forinto húngaro", nameEn: "Hungarian forint", symbol: "Ft" },
  { code: "IDR", name: "Rupia indonesia", nameEn: "Indonesian rupiah", symbol: "Rp" },
  { code: "ILS", name: "Séquel israelí", nameEn: "Israeli shekel", symbol: "₪" },
  { code: "INR", name: "Rupia india", nameEn: "Indian rupee", symbol: "₹" },
  { code: "ISK", name: "Corona islandesa", nameEn: "Icelandic króna", symbol: "kr" },
  { code: "KES", name: "Chelín keniano", nameEn: "Kenyan shilling", symbol: "KSh" },
  { code: "KRW", name: "Won surcoreano", nameEn: "South Korean won", symbol: "₩" },
  { code: "KZT", name: "Tenge kazajo", nameEn: "Kazakhstani tenge", symbol: "₸" },
  { code: "LKR", name: "Rupia de Sri Lanka", nameEn: "Sri Lankan rupee", symbol: "Rs" },
  { code: "MAD", name: "Dírham marroquí", nameEn: "Moroccan dirham", symbol: "DH" },
  { code: "MDL", name: "Leu moldavo", nameEn: "Moldovan leu", symbol: "L" },
  { code: "MKD", name: "Denar macedonio", nameEn: "Macedonian denar", symbol: "ден" },
  { code: "MXN", name: "Peso mexicano", nameEn: "Mexican peso", symbol: "$" },
  { code: "MYR", name: "Ringgit malasio", nameEn: "Malaysian ringgit", symbol: "RM" },
  { code: "NGN", name: "Naira nigeriano", nameEn: "Nigerian naira", symbol: "₦" },
  { code: "NIO", name: "Córdoba nicaragüense", nameEn: "Nicaraguan córdoba", symbol: "C$" },
  { code: "NOK", name: "Corona noruega", nameEn: "Norwegian krone", symbol: "kr" },
  { code: "NZD", name: "Dólar neozelandés", nameEn: "New Zealand dollar", symbol: "$" },
  { code: "PEN", name: "Sol peruano", nameEn: "Peruvian sol", symbol: "S/" },
  { code: "PHP", name: "Peso filipino", nameEn: "Philippine peso", symbol: "₱" },
  { code: "PKR", name: "Rupia pakistaní", nameEn: "Pakistani rupee", symbol: "Rs" },
  { code: "PLN", name: "Esloti polaco", nameEn: "Polish zloty", symbol: "zł" },
  { code: "PYG", name: "Guaraní paraguayo", nameEn: "Paraguayan guaraní", symbol: "₲" },
  { code: "QAR", name: "Riyal catarí", nameEn: "Qatari riyal", symbol: "QR" },
  { code: "RON", name: "Leu rumano", nameEn: "Romanian leu", symbol: "lei" },
  { code: "RSD", name: "Dinar serbio", nameEn: "Serbian dinar", symbol: "din" },
  { code: "RUB", name: "Rublo ruso", nameEn: "Russian rouble", symbol: "₽" },
  { code: "SAR", name: "Riyal saudí", nameEn: "Saudi riyal", symbol: "SR" },
  { code: "SEK", name: "Corona sueca", nameEn: "Swedish krona", symbol: "kr" },
  { code: "SGD", name: "Dólar de Singapur", nameEn: "Singapore dollar", symbol: "S$" },
  { code: "THB", name: "Baht tailandés", nameEn: "Thai baht", symbol: "฿" },
  { code: "TRY", name: "Lira turca", nameEn: "Turkish lira", symbol: "₺" },
  { code: "TWD", name: "Dólar taiwanés", nameEn: "New Taiwan dollar", symbol: "NT$" },
  { code: "UAH", name: "Grivna ucraniana", nameEn: "Ukrainian hryvnia", symbol: "₴" },
  { code: "UYU", name: "Peso uruguayo", nameEn: "Uruguayan peso", symbol: "$U" },
  { code: "VND", name: "Dong vietnamita", nameEn: "Vietnamese dong", symbol: "₫" },
  { code: "XAF", name: "Franco CFA de África Central", nameEn: "Central African CFA franc", symbol: "FCFA" },
  { code: "XOF", name: "Franco CFA de África Occidental", nameEn: "West African CFA franc", symbol: "CFA" },
  { code: "ZAR", name: "Rand sudafricano", nameEn: "South African rand", symbol: "R" },
] as const;

/** Las más usadas: salen las primeras en los selectores. */
export const MAIN_CURRENCIES: readonly string[] = ["EUR", "USD", "GBP", "JPY", "CHF", "CNY"];

/** Nombre de la moneda en el idioma pedido (el propio código si no está en la lista). */
export function currencyName(code: string, lang: Lang = "es"): string {
  const found = SUPPORTED_CURRENCIES.find((c) => c.code === code);
  if (!found) return code;
  return lang === "en" ? found.nameEn : found.name;
}

export type CurrencyCode = (typeof SUPPORTED_CURRENCIES)[number]["code"] | (string & {});

export const DEFAULT_CURRENCY = "EUR";
export const DEFAULT_LOCALE = "es-ES";

/** Monedas sin decimales (su unidad menor es la propia unidad). */
const ZERO_DECIMAL = new Set(["JPY", "CLP", "KRW", "VND", "ISK", "HUF", "PYG", "XAF", "XOF"]);

export function minorUnitDigits(currency: string): number {
  return ZERO_DECIMAL.has(currency.toUpperCase()) ? 0 : 2;
}

/**
 * 12.34 → 1234. Redondea la mitad alejándose de cero (1.005 → 101, -1.005 → -101)
 * desplazando la coma sobre la representación decimal, así 1.005 * 100 = 100.4999…
 * no pierde el céntimo. Nunca devuelve -0.
 */
export function toCents(amount: number, currency: string = DEFAULT_CURRENCY): number {
  const digits = minorUnitDigits(currency);
  const abs = Math.abs(amount);
  const shifted = Number(`${abs}e${digits}`);
  const cents = Math.round(Number.isFinite(shifted) ? shifted : abs * 10 ** digits);
  return amount < 0 ? -cents || 0 : cents;
}

/** 1234 → 12.34 */
export function fromCents(cents: number, currency: string = DEFAULT_CURRENCY): number {
  return cents / 10 ** minorUnitDigits(currency);
}

/**
 * El mismo número escrito, en la unidad menor de otra moneda (12,50 € → 13 ¥, no 1250 ¥). Es lo que
 * toca al cambiar la moneda de un importe ya puesto: no lo convierte, solo evita que cambie de tamaño.
 */
export function rescaleCents<T extends number | null>(cents: T, from: string | undefined, to: string | undefined): T;
export function rescaleCents(cents: number | null, from: string | undefined, to: string | undefined): number | null {
  return cents === null ? null : toCents(fromCents(cents, from), to);
}

export interface FormatMoneyOptions {
  locale?: string;
  /** Muestra "+" en positivos (útil en variaciones). */
  signed?: boolean;
  /** 1 234 567 € → 1,2 M € */
  compact?: boolean;
  /** Oculta decimales cuando son ,00 */
  trimZeros?: boolean;
}

/** Formatea céntimos como importe localizado: 123456 → "1.234,56 €". */
export function formatMoney(
  cents: number,
  currency: string = DEFAULT_CURRENCY,
  opts: FormatMoneyOptions = {},
): string {
  const { locale = DEFAULT_LOCALE, signed = false, compact = false, trimZeros = false } = opts;
  const digits = minorUnitDigits(currency);
  // -0 se mostraría como "-0,00 €".
  const value = fromCents(cents, currency) || 0;
  let formatted: string;
  try {
    formatted = new Intl.NumberFormat(locale, {
      style: "currency",
      currency,
      notation: compact ? "compact" : "standard",
      minimumFractionDigits: compact || (trimZeros && Number.isInteger(value)) ? 0 : digits,
      maximumFractionDigits: compact ? 1 : digits,
      signDisplay: signed ? "exceptZero" : "auto",
      // "always" para que es-ES agrupe también los millares de 4 cifras (1.234,56 €)
      useGrouping: "always",
    } as Intl.NumberFormatOptions).format(value);
  } catch {
    formatted = `${value.toFixed(digits)} ${currency}`;
  }
  return formatted;
}

/** Formatea un precio unitario (no en céntimos) con decimales adaptativos. */
export function formatPrice(price: number, currency: string = DEFAULT_CURRENCY, locale: string = DEFAULT_LOCALE): string {
  const abs = Math.abs(price);
  const maxDigits = abs >= 100 ? 2 : abs >= 1 ? 4 : abs >= 0.01 ? 6 : 8;
  try {
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: maxDigits,
      useGrouping: "always",
    } as Intl.NumberFormatOptions).format(price);
  } catch {
    return `${price.toFixed(2)} ${currency}`;
  }
}

/** 0.1234 → "+12,34 %" */
export function formatPercent(
  ratio: number,
  opts: { locale?: string; signed?: boolean; digits?: number } = {},
): string {
  const { locale = DEFAULT_LOCALE, signed = true, digits = 2 } = opts;
  if (!Number.isFinite(ratio)) return "—";
  return new Intl.NumberFormat(locale, {
    style: "percent",
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
    signDisplay: signed ? "exceptZero" : "auto",
  }).format(ratio);
}

/** Unidades de un activo (0,00213 BTC): hasta 8 decimales, sin ceros de relleno. */
export function formatUnits(units: number, locale: string = DEFAULT_LOCALE): string {
  const abs = Math.abs(units);
  const max = abs >= 1000 ? 2 : abs >= 1 ? 4 : 8;
  return new Intl.NumberFormat(locale, { minimumFractionDigits: 0, maximumFractionDigits: max }).format(units);
}

/**
 * Convierte texto libre en céntimos. Acepta formato español e inglés:
 * "12,50" · "1.234,56" · "1,234.56" · "12.5" · "€ 12" · "12 €" · "-3,20" · "1 234,56"
 * Devuelve null si no es un importe válido: letras entre cifras ("12abc34"), operaciones
 * ("0,1+0,2"), notación científica ("1e5"), grupos de miles mal formados ("1.2.3") o
 * importes que no caben en un entero seguro.
 */
export function parseAmountToCents(input: string, currency: string = DEFAULT_CURRENCY): number | null {
  if (typeof input !== "string") return null;
  // NFKC convierte las cifras de ancho completo ("１２") en ASCII.
  let s = input.normalize("NFKC").trim();
  const affix = /^[\s\p{L}\p{Sc}/]+/u;
  s = s.replace(affix, ""); // "€ 12", "EUR 12", "R$12"
  let negative = false;
  if (/^[-−]/.test(s)) {
    negative = true;
    s = s.slice(1).replace(affix, ""); // "-€12"
  }
  s = s.replace(/[\s\p{L}\p{Sc}/]+$/u, ""); // "12 €", "12 EUR", "12 kr"
  s = s.replace(/[\s  ']/g, ""); // separadores de miles con espacio o apóstrofo
  if (!/^[\d.,]*\d[\d.,]*$/.test(s)) return null;

  // Parte entera con miles: primer grupo de 1–3 cifras y el resto de 3 exactas.
  const validGroups = (intPart: string, sep: string) => {
    const groups = intPart.split(sep);
    return /^\d{1,3}$/.test(groups[0]) && groups.slice(1).every((g) => /^\d{3}$/.test(g));
  };

  const lastComma = s.lastIndexOf(",");
  const lastDot = s.lastIndexOf(".");
  let normalized: string;
  if (lastComma !== -1 && lastDot !== -1) {
    // El separador que aparece más a la derecha es el decimal.
    const decimalSep = lastComma > lastDot ? "," : ".";
    const thousandsSep = decimalSep === "," ? "." : ",";
    const cut = Math.max(lastComma, lastDot);
    const intPart = s.slice(0, cut);
    const fraction = s.slice(cut + 1);
    if (intPart.includes(decimalSep) || !validGroups(intPart, thousandsSep) || !/^\d*$/.test(fraction)) return null;
    normalized = `${intPart.split(thousandsSep).join("")}.${fraction}`;
  } else if (lastComma !== -1 || lastDot !== -1) {
    const sep = lastComma !== -1 ? "," : ".";
    const parts = s.split(sep);
    const tail = parts[parts.length - 1];
    if (parts.length > 2) {
      // "1.234.567" o "1,000,000": solo puede ser separador de miles.
      if (!validGroups(s, sep)) return null;
      normalized = parts.join("");
    } else {
      // "1.234" → miles; "12,5", "12.50" o "0,125" → decimal.
      const isThousands = tail.length === 3 && /^[1-9]\d{0,2}$/.test(parts[0]);
      normalized = isThousands ? parts.join("") : `${parts[0]}.${tail}`;
    }
  } else {
    normalized = s;
  }
  const value = Number(normalized);
  if (!Number.isFinite(value)) return null;
  const cents = toCents(value, currency);
  if (!Number.isSafeInteger(cents)) return null;
  return negative ? -cents || 0 : cents;
}

export function currencySymbol(currency: string, locale: string = DEFAULT_LOCALE): string {
  try {
    const parts = new Intl.NumberFormat(locale, { style: "currency", currency, currencyDisplay: "narrowSymbol" }).formatToParts(0);
    return parts.find((p) => p.type === "currency")?.value ?? currency;
  } catch {
    return currency;
  }
}
