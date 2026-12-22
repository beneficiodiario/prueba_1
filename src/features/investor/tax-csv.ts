import { kindLabel } from "@/features/investments/types";
import { CSV_BOM, CSV_SEPARATOR, csvCell, decimalComma } from "@/features/settings/export";
import type { Lang } from "@/lib/i18n";
import type { TaxReport, TaxSale } from "./server";

const HEADERS: Record<Lang, string[]> = {
  es: ["fecha de venta", "activo", "símbolo", "tipo", "unidades", "primera compra", "última compra", "valor de transmisión", "valor de adquisición", "ganancia o pérdida", "moneda", "revisar"],
  en: ["sale date", "asset", "symbol", "type", "units", "first purchase", "last purchase", "sale value", "purchase value", "gain or loss", "currency", "check"],
};

function reviewText(sale: TaxSale, lang: Lang): string {
  const es = lang === "es";
  return [
    sale.missingUnits > 0 && (es ? "falta la compra de parte de lo vendido" : "part of what was sold has no purchase"),
    sale.approximate && (es ? "falta un cambio de divisa" : "an exchange rate is missing"),
    sale.rebought && (es ? "recompra en dos meses: la pérdida puede no restar este año" : "bought back within two months: the loss may not count this year"),
  ]
    .filter(Boolean)
    .join("; ");
}

/** Informe de la renta en CSV, una fila por venta. Mismos separadores que el de movimientos. */
export function buildTaxCsv(report: TaxReport, lang: Lang): string {
  const separator = lang === "en" ? "," : CSV_SEPARATOR;
  const amount = (cents: number) => (lang === "en" ? decimalComma(cents, "EUR").replace(",", ".") : decimalComma(cents, "EUR"));
  const units = (n: number) => {
    const text = n.toFixed(10).replace(/\.?0+$/, "");
    return lang === "en" ? text : text.replace(".", ",");
  };
  // Las pérdidas empiezan por "-": son números nuestros, no texto que pueda llevar una fórmula.
  const number = (text: string) => (text.includes(separator) ? `"${text}"` : text);
  const rows = report.groups.flatMap((group) =>
    group.sales.map((sale) => [
      sale.date,
      csvCell(sale.name, separator),
      csvCell(sale.symbol, separator),
      csvCell(kindLabel(sale.kind, lang), separator),
      number(units(sale.units)),
      sale.lots[0]?.date ?? "",
      sale.lots.at(-1)?.date ?? "",
      number(amount(sale.proceedsCents)),
      number(amount(sale.costCents)),
      number(amount(sale.gainCents)),
      "EUR",
      csvCell(reviewText(sale, lang), separator),
    ]),
  );
  return `${CSV_BOM}${[HEADERS[lang], ...rows].map((row) => row.join(separator)).join("\r\n")}\r\n`;
}
