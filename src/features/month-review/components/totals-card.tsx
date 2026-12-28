import Link from "next/link";
import { ChevronRight, Info } from "lucide-react";
import { Card } from "@/components/ui";
import { cn } from "@/lib/cn";
import { formatMoney } from "@/lib/money";
import { movementsHref } from "../links";
import type { MonthReview } from "../service";
import { difference, monthName, shortDate, type Texts } from "../text";

/** Por qué no hay con qué comparar, o qué falta para que lo haya. */
function missingComparison({ comparison, firstDate }: MonthReview, { t, locale }: Texts): string | null {
  const day = (date: string) => shortDate(date, locale);
  switch (comparison.kind) {
    case "ready":
      return null;
    case "open":
      return t("El mes no ha terminado: hasta entonces no se compara con meses enteros.", "The month isn’t over yet, so it isn’t compared with full months.");
    case "first":
      return firstDate
        ? t(
            `Lo primero que tienes apuntado es del ${day(firstDate)}: no hay meses anteriores con los que comparar. Al cerrar el siguiente verás aquí qué ha cambiado.`,
            `Your first entry is from ${day(firstDate)}, so there are no earlier months to compare with. Once the next one ends, you’ll see what changed here.`,
          )
        : null;
    case "partial":
      return t(
        `Lo primero que tienes apuntado es del ${day(comparison.from)}, así que ${monthName(comparison.month, locale)} está a medias y no sirve para comparar. Con el siguiente mes entero ya se podrá.`,
        `Your first entry is from ${day(comparison.from)}, so ${monthName(comparison.month, locale)} is incomplete and can’t be compared. The next full month will be.`,
      );
    case "gap":
      return t(
        `No hay nada apuntado en ${monthName(comparison.month, locale)}: sin el mes anterior no se puede decir qué ha cambiado.`,
        `There’s nothing recorded in ${monthName(comparison.month, locale)}, and without the previous month there’s no way to tell what changed.`,
      );
  }
}

/** Lo que conviene saber para leer bien las cifras. */
function notes(review: MonthReview, { t, locale }: Texts): string[] {
  const { refundsCents, futureCount, hasShared, approximate, currency } = review;
  const refunds = formatMoney(refundsCents, currency, { locale });
  return [
    ...(futureCount > 0
      ? [
          futureCount === 1
            ? t("Incluye 1 movimiento con fecha posterior a hoy.", "Includes 1 transaction dated after today.")
            : t(`Incluye ${futureCount} movimientos con fecha posterior a hoy.`, `Includes ${futureCount} transactions dated after today.`),
        ]
      : []),
    ...(refundsCents > 0 ? [t(`Los ingresos incluyen ${refunds} de reembolsos.`, `Income includes ${refunds} in refunds.`)] : []),
    ...(hasShared
      ? [t("Los movimientos de tus cuentas repartidas cuentan enteros, como en Movimientos.", "Transactions in accounts you share by percentage count in full, as they do in Transactions.")]
      : []),
    ...(approximate ? [t("Importes aproximados: algún tipo de cambio no está disponible ahora mismo.", "Approximate amounts: an exchange rate isn’t available right now.")] : []),
  ];
}

/** Ingresos, gastos y ahorro del mes, con el mes anterior y la media al lado. */
export function TotalsCard({ review, i18n }: { review: MonthReview; i18n: Texts }) {
  const { t, locale } = i18n;
  const { totals, previous, average, currency, comparison } = review;
  const name = monthName(review.month, locale);
  const rows = [
    { label: t("Ingresos", "Income"), key: "incomeCents", tone: "text-income" },
    { label: t("Gastos", "Expenses"), key: "expenseCents", tone: "text-expense" },
    { label: t("Ahorro", "Savings"), key: "netCents", tone: "text-fg" },
  ] as const;
  const missing = missingComparison(review, i18n);
  const footnotes = notes(review, i18n);
  return (
    <Card as="section" aria-label={t(`Totales de ${name}`, `${name} totals`)} className="flex flex-col gap-4">
      <dl className="grid gap-4 sm:grid-cols-3">
        {rows.map(({ label, key, tone }) => (
          <div key={key} className="min-w-0">
            <dt className="text-sm font-medium text-fg-muted">{label}</dt>
            <dd className={cn("money mt-0.5 font-display text-2xl font-bold whitespace-normal! [overflow-wrap:anywhere]", tone)}>
              {formatMoney(totals[key], currency, { locale, signed: key === "netCents" })}
            </dd>
            {previous && comparison.kind === "ready" && (
              <dd className="mt-1 text-sm text-fg-muted">
                {difference(totals[key], previous[key], currency, t(`en ${monthName(comparison.month, locale)}`, `in ${monthName(comparison.month, locale)}`), i18n, key !== "netCents")}
              </dd>
            )}
            {average && (
              <dd className="mt-0.5 text-sm text-fg-muted">{difference(totals[key], average[key], currency, t("de media", "average"), i18n, key !== "netCents")}</dd>
            )}
          </div>
        ))}
      </dl>
      {average && (
        <p className="text-sm text-fg-subtle">
          {t(`La media es de los ${average.months} meses anteriores completos con movimientos.`, `The average covers the ${average.months} previous full months with transactions.`)}
        </p>
      )}
      {!average && comparison.kind === "ready" && (
        <p className="text-sm text-fg-subtle">
          {t("La media saldrá cuando haya al menos dos meses anteriores completos.", "The average will appear once there are at least two full previous months.")}
        </p>
      )}
      {missing && <p className="rounded-btn bg-surface-sunken px-4 py-3 text-sm text-fg-muted">{missing}</p>}
      {footnotes.length > 0 && (
        <ul className="flex flex-col gap-1 text-sm text-fg-muted">
          {footnotes.map((note) => (
            <li key={note} className="flex items-start gap-1.5">
              <Info aria-hidden className="mt-0.5 size-3.5 shrink-0" />
              {note}
            </li>
          ))}
        </ul>
      )}
      <Link
        href={movementsHref({ month: review.month })}
        className="-mx-2 -mb-2 inline-flex min-h-11 w-fit items-center gap-1 rounded-btn px-2 text-sm font-semibold text-brand-fg transition-colors hover:bg-brand-500/10"
      >
        {t(`Ver los movimientos de ${name}`, `See ${name} transactions`)}
        <ChevronRight aria-hidden className="size-4" />
      </Link>
    </Card>
  );
}
