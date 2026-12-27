/** Números que se escriben en las calculadoras públicas, con coma o con punto. Puro. */

import type { Lang } from "@/lib/i18n";

/** Porcentajes y años: "3,25", "3.25 %" o "0". No hay miles, así que cualquier separador es el decimal. */
export function parseShortDecimal(text: string): number | null {
  const s = text.normalize("NFKC").replace(/[\s%]/g, "");
  return /^(\d{1,6}([.,]\d*)?|[.,]\d+)$/.test(s) ? Number(s.replace(",", ".")) : null;
}

const grouped = (s: string, group: string, decimal: string): number | null => {
  const [whole, fraction = "", ...rest] = s.split(decimal);
  const groups = whole.split(group);
  if (rest.length > 0 || !/^\d*$/.test(fraction) || !/^[1-9]\d{0,2}$/.test(groups[0]) || !groups.slice(1).every((g) => /^\d{3}$/.test(g))) return null;
  return Number(`${groups.join("")}.${fraction}`);
};

/**
 * Unidades de un valor o una moneda: "0,5", "1234", "1.234,5". `ambiguous` si no se sabe si el separador es
 * de miles o decimal ("1.234" en español): equivocarse ahí multiplica por mil, así que se pregunta.
 */
export function parseUnits(text: string, lang: Lang): number | "ambiguous" | null {
  const s = text.normalize("NFKC").replace(/\s/g, "");
  if (!/^[\d.,]*\d[\d.,]*$/.test(s)) return null;
  const separators = s.replace(/\d/g, "");
  if (separators.length === 0) return positive(Number(s));
  if (separators.length === 1) {
    const group = lang === "en" ? "," : ".";
    if (separators === group && /^[1-9]\d{0,2}[.,]\d{3}$/.test(s)) return "ambiguous";
    return positive(Number(s.replace(",", ".")));
  }
  return positive(grouped(s, ".", ",") ?? grouped(s, ",", "."));
}

const positive = (value: number | null): number | null => (value !== null && value > 0 && Number.isFinite(value) ? value : null);
