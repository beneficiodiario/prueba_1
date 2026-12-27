import type { Translate } from "@/lib/i18n";
import { formatDate } from "@/lib/dates";
import { formatMoney, formatUnits } from "@/lib/money";
import type { FileBroker } from "./file/table";
import type { RowView } from "./types";

/** Textos comunes a la pantalla de conexiones y a la de importar. */

export const BROKER_NAMES: Record<FileBroker, string> = {
  ibkr: "Interactive Brokers",
  trading212: "Trading 212",
  bitvavo: "Bitvavo",
  degiro: "DEGIRO",
  traderepublic: "Trade Republic",
};

const plural = (n: number, one: string, many: string, locale: string) => `${n.toLocaleString(locale)} ${n === 1 ? one : many}`;

/** "42 operaciones y 8 cobros", sin lo que sea cero. */
export function rowsLabel(operations: number, payments: number, t: Translate, locale: string): string {
  const parts = [
    operations > 0 || payments === 0 ? plural(operations, t("operación", "transaction"), t("operaciones", "transactions"), locale) : null,
    payments > 0 ? plural(payments, t("cobro", "payment"), t("cobros", "payments"), locale) : null,
  ];
  return parts.filter(Boolean).join(t(" y ", " and "));
}

export const unitsLabel = (units: number, t: Translate, locale: string): string => `${formatUnits(units, locale)} ${units === 1 ? t("unidad", "unit") : t("unidades", "units")}`;

/** "5 mar 2026 · 10 unidades · 200,00 €" */
export const rowLabel = ({ date, units, amountCents, currency }: RowView, t: Translate, locale: string): string =>
  [formatDate(date, "medium", locale), units === null ? null : unitsLabel(units, t, locale), formatMoney(amountCents, currency, { locale })].filter(Boolean).join(" · ");
