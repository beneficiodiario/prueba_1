"use client";

import { TriangleAlert } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import { Card } from "@/components/ui";
import type { AssetDetails } from "@/lib/db/schema/investments";
import { formatDate, todayISO } from "@/lib/dates";
import { formatMoney, formatPercent, formatPrice, formatUnits, toCents } from "@/lib/money";
import { contractsText, gramsText, loanStatusLabel, payoutLabel, typeLabel } from "../product-text";
import type { PositionView } from "../types";
import { Stat } from "./stat";

/** Lo que solo tiene cada tipo: condiciones de un préstamo, de una opción, el peso y la pureza de un metal… */
export function ProductDetails({ details, position }: { details: AssetDetails; position: PositionView }) {
  const { t, locale } = useI18n();
  const today = todayISO();
  const { units, quoteCurrency } = position;
  if (details.kind === "pension" && !details.byUnits) return null;

  const rows: { label: string; value: string }[] = [];
  let due: string | null = null;
  if (details.kind === "option") {
    due = details.expiry;
    rows.push(
      { label: t("Subyacente", "Underlying"), value: details.underlying },
      { label: t("Tipo", "Type"), value: typeLabel(details, t) },
      { label: t("Precio de ejercicio", "Strike price"), value: formatPrice(details.strike, quoteCurrency, locale) },
      { label: t("Vence", "Expires"), value: formatDate(details.expiry, "medium", locale) },
      { label: t("Contratos", "Contracts"), value: contractsText(units, locale, t) },
      { label: t("Multiplicador", "Multiplier"), value: formatUnits(details.multiplier, locale) },
    );
    if (position.price !== null) rows.push({ label: t("Prima actual por unidad", "Current premium per unit"), value: formatPrice(position.price / details.multiplier, quoteCurrency, locale) });
  } else if (details.kind === "metal") {
    rows.push(
      { label: t("Metal", "Metal"), value: typeLabel(details, t) },
      { label: t("Peso", "Weight"), value: gramsText(units, details.purity, locale) },
      { label: t("Pureza", "Purity"), value: `${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(details.purity * 1000)} ‰` },
      { label: t("Metal puro", "Pure metal"), value: `${formatUnits(units, locale)} oz` },
    );
  } else if (details.kind === "pension") {
    rows.push(
      { label: t("Participaciones", "Units"), value: formatUnits(units, locale) },
      { label: t("Valor liquidativo", "Net asset value"), value: position.price === null ? "—" : formatPrice(position.price, quoteCurrency, locale) },
    );
  } else {
    due = details.maturityDate;
    rows.push({ label: t("Tipo", "Type"), value: typeLabel(details, t) });
    if (details.kind === "crowdfunding") {
      rows.push({ label: t("Cómo va", "How it’s going"), value: loanStatusLabel(details.status, t) });
      if (details.platform) rows.push({ label: t("Plataforma", "Platform"), value: details.platform });
    }
    rows.push({ label: t("Capital pendiente", "Outstanding capital"), value: formatMoney(toCents(units, quoteCurrency), quoteCurrency, { locale }) });
    if (details.annualRate !== null) {
      rows.push(
        { label: t("Interés anual", "Yearly interest"), value: formatPercent(details.annualRate, { signed: false, locale }) },
        { label: t("Paga", "Pays"), value: payoutLabel(details.payout, t) },
      );
    }
    if (details.maturityDate) rows.push({ label: t("Vence", "Matures"), value: formatDate(details.maturityDate, "medium", locale) });
  }

  const overdue = due !== null && due < today && units !== 0;
  return (
    <Card as="section" aria-label={t("Condiciones", "Terms")} padding="sm">
      {overdue && (
        <p className="mx-1 mb-4 flex items-start gap-2 rounded-field bg-warning/12 px-3 py-2.5 text-sm text-fg">
          <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-warning-fg" />
          {details.kind === "option"
            ? t("Ya ha vencido: ciérrala para que no siga contando en tu cartera.", "It has expired: close it so it stops counting in your portfolio.")
            : t("Ya ha vencido: registra la devolución o cambia cómo va.", "It’s past maturity: record the repayment or update how it’s going.")}
        </p>
      )}
      <dl className="grid grid-cols-2 gap-x-4 gap-y-4 p-1 sm:grid-cols-3">
        {rows.map((row) => (
          <Stat key={row.label} {...row} />
        ))}
      </dl>
    </Card>
  );
}
