/** Textos de los tipos con campos propios: qué es, cómo va y cómo se llama cada operación. Puro. */

import type { AssetDetails, LoanStatus, Metal, Payout } from "@/lib/db/schema/investments";
import { priceSource } from "@/features/connections/providers";
import { formatDate } from "@/lib/dates";
import type { Translate } from "@/lib/i18n";
import { formatMoney, formatPrice, formatUnits } from "@/lib/money";
import { grossGrams, openingSide } from "./products";
import type { OperationView, PositionView } from "./types";

export const metalLabel = (metal: Metal, t: Translate): string => ({ gold: t("Oro", "Gold"), silver: t("Plata", "Silver"), platinum: t("Platino", "Platinum") })[metal];

export const payoutLabel = (payout: Payout, t: Translate): string =>
  ({
    maturity: t("Al vencimiento", "At maturity"),
    month: t("Cada mes", "Monthly"),
    quarter: t("Cada trimestre", "Quarterly"),
    half: t("Cada semestre", "Every six months"),
    year: t("Cada año", "Yearly"),
  })[payout];

export const loanStatusLabel = (status: LoanStatus, t: Translate): string =>
  ({ active: t("Al día", "On track"), late: t("Con retraso", "Late"), default: t("En impago", "In default") })[status];

/** Qué es exactamente dentro de su tipo. */
export function typeLabel(details: AssetDetails, t: Translate): string {
  switch (details.kind) {
    case "crowdfunding":
      return details.type === "property" ? t("Inmobiliario", "Property") : t("Préstamo", "Loan");
    case "fixed":
      return { deposit: t("Depósito", "Deposit"), bill: t("Letra", "Bill"), bond: t("Bono", "Bond") }[details.type];
    case "option":
      return `${details.position === "short" ? t("Vendida", "Sold") : t("Comprada", "Bought")} · ${details.type === "call" ? "Call" : "Put"}`;
    case "metal":
      return metalLabel(details.metal, t);
    case "pension":
      return t("Plan de pensiones", "Pension plan");
  }
}

export const contractsText = (n: number, locale: string, t: Translate): string =>
  Math.abs(n) === 1 ? t("1 contrato", "1 contract") : t(`${formatUnits(Math.abs(n), locale)} contratos`, `${formatUnits(Math.abs(n), locale)} contracts`);

export const gramsText = (ounces: number, purity: number, locale: string): string => `${new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(grossGrams(ounces, purity))} g`;

const dueText = (date: string, today: string, locale: string, t: Translate): string => {
  const day = formatDate(date, "medium", locale);
  // Corto: tiene que caber entero en la lista de un móvil.
  return date < today ? t(`venció ${day}`, `was due ${day}`) : t(`vence ${day}`, `due ${day}`);
};

/** Línea bajo el nombre en la lista de posiciones, para lo que no tiene un precio que enseñar. */
export function positionText(pos: Pick<PositionView, "details" | "units" | "providerId">, today: string, locale: string, t: Translate): string {
  const { details, units } = pos;
  if (!details) {
    const broker = priceSource(pos.providerId, t);
    return broker ? t(`Precio de ${broker}`, `Price from ${broker}`) : t("Valor fijado a mano", "Value set manually");
  }
  switch (details.kind) {
    case "option":
      return `${details.position === "short" ? t("Vendida", "Sold") : t("Comprada", "Bought")} · ${dueText(details.expiry, today, locale, t)}`;
    case "metal":
      return gramsText(units, details.purity, locale);
    case "pension":
      return details.byUnits ? t(`${formatUnits(units, locale)} participaciones`, `${formatUnits(units, locale)} units`) : t("Valor fijado a mano", "Value set manually");
    default: {
      const status = details.kind === "crowdfunding" && details.status !== "active" ? loanStatusLabel(details.status, t) : null;
      const due = details.maturityDate ? dueText(details.maturityDate, today, locale, t) : null;
      return [typeLabel(details, t), status ?? due].filter(Boolean).join(" · ");
    }
  }
}

/** Nombre de una operación: «Compra», «Devolución», «Venció sin valor»… */
export function operationLabel(op: Pick<OperationView, "side" | "closing">, details: AssetDetails | null, t: Translate): string {
  switch (op.closing) {
    case "expired":
      return t("Venció sin valor", "Expired worthless");
    case "exercised":
      return t("Ejercida", "Exercised");
    case "repaid":
      return t("Devolución", "Repayment");
    case "defaulted":
      return t("Impago", "Default");
    default:
  }
  const opening = op.side === openingSide(details);
  if (details?.kind === "option" && details.position === "short") return opening ? t("Venta de apertura", "Sale to open") : t("Recompra", "Buy to close");
  if (details?.kind === "pension") return opening ? t("Aportación", "Contribution") : t("Rescate", "Withdrawal");
  if (opening && (details?.kind === "crowdfunding" || details?.kind === "fixed")) return t("Inversión", "Investment");
  return op.side === "buy" ? t("Compra", "Purchase") : t("Venta", "Sale");
}

/** Detalle de una operación de estos tipos, o null si el importe ya lo dice todo. */
export function operationText(op: OperationView, details: AssetDetails, quoteCurrency: string, locale: string, t: Translate): string | null {
  switch (details.kind) {
    case "option": {
      const contracts = contractsText(op.units, locale, t);
      if (op.closing) return contracts;
      const premium = formatPrice(op.unitPrice / details.multiplier, quoteCurrency, locale);
      return t(`${contracts} · prima ${premium}`, `${contracts} · premium ${premium}`);
    }
    case "metal": {
      const weight = gramsText(op.units, details.purity, locale);
      if (op.premiumCents == null || op.premiumCents === 0) return weight;
      const over = formatMoney(op.premiumCents, op.currency, { signed: true, locale });
      return t(`${weight} · ${over} sobre el metal`, `${weight} · ${over} over the metal`);
    }
    case "pension":
      return details.byUnits ? `${formatUnits(op.units, locale)} ${t("a", "at")} ${formatPrice(op.unitPrice, quoteCurrency, locale)}` : null;
    default: {
      const nominal = formatPrice(op.units, quoteCurrency, locale);
      return Math.abs(op.unitPrice - 1) < 1e-6 ? null : t(`Nominal ${nominal}`, `Face value ${nominal}`);
    }
  }
}
