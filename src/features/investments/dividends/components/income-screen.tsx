"use client";

import { useState } from "react";
import { useAllows } from "@/components/host/host";
import Link from "@/components/host/link";
import { Coins, Plus } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import { Button, Card, Chip, EmptyState, PageHeader } from "@/components/ui";
import type { AccountOption } from "@/features/accounts/calc";
import { formatMoney } from "@/lib/money";
import { routes } from "@/lib/site";
import { addPaymentAction } from "../../actions";
import { AssetLogo } from "../../components/bits";
import { Stat } from "../../components/stat";
import { incomeByAsset, incomeTotals, incomeYears, yearOf, type PaymentView } from "../calc";
import type { PayingAsset } from "./payment-form";
import { Payments } from "./payments";

/** Dividendos e intereses cobrados: totales por año y por activo, y la lista. */
export function IncomeScreen({
  payments,
  assets,
  accounts,
  baseCurrency,
  openAdd,
}: {
  payments: PaymentView[];
  assets: PayingAsset[];
  accounts: AccountOption[];
  baseCurrency: string;
  openAdd: boolean;
}) {
  const { t, locale } = useI18n();
  const allows = useAllows();
  const [adding, setAdding] = useState(openAdd && assets.length > 0);
  const years = incomeYears(payments);
  const [picked, setPicked] = useState<string | null>(years[0] ?? null);
  // Un año que se queda sin cobros deja de estar en la lista.
  const year = picked !== null && years.includes(picked) ? picked : null;
  const visible = year ? payments.filter((p) => yearOf(p) === year) : payments;
  const totals = incomeTotals(visible);
  const byAsset = incomeByAsset(visible);
  const names = new Map(assets.map((a) => [a.id, a]));
  const money = (cents: number) => formatMoney(cents, baseCurrency, { locale });

  const addButton = (
    <Button onClick={() => allows(addPaymentAction) && setAdding(true)} leftIcon={<Plus />}>
      {t("Apuntar cobro", "Record payment")}
    </Button>
  );

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
      <PageHeader
        back={{ href: routes.investments, label: t("Inversiones", "Investments") }}
        title={t("Dividendos e intereses", "Dividends and interest")}
        subtitle={t("Lo que ya has cobrado de tus inversiones.", "What your investments have already paid you.")}
        actions={payments.length > 0 ? addButton : undefined}
        className="pb-1"
      />

      {payments.length === 0 ? (
        <Card padding="lg" radius="blob">
          <EmptyState
            icon={<Coins />}
            title={t("Aún no has apuntado ningún cobro", "You haven’t recorded any payments yet")}
            description={
              assets.length > 0
                ? t("Apunta el bruto y lo que te retuvieron, y lo sumamos a la rentabilidad de cada inversión.", "Enter the gross amount and the tax withheld, and we’ll add it to each investment’s return.")
                : t("Primero añade una inversión que pague dividendos o intereses.", "First add an investment that pays dividends or interest.")
            }
            action={assets.length > 0 ? addButton : undefined}
          />
        </Card>
      ) : (
        <>
          <div role="group" aria-label={t("Año", "Year")} className="flex flex-wrap gap-2">
            {years.map((y) => (
              <Chip key={y} selected={year === y} onClick={() => setPicked(y)}>
                {y}
              </Chip>
            ))}
            {years.length > 1 && (
              <Chip selected={year === null} onClick={() => setPicked(null)}>
                {t("Todos", "All")}
              </Chip>
            )}
          </div>

          <Card as="section" aria-label={t("Totales", "Totals")} padding="sm">
            <dl className="grid grid-cols-2 gap-4 p-1 sm:grid-cols-4">
              <Stat label={t("Neto", "Net")} value={money(totals.netCents)} tone={totals.netCents > 0 ? "up" : undefined} />
              <Stat label={t("Bruto", "Gross")} value={money(totals.grossCents)} />
              <Stat label={t("Retenido en origen", "Withheld abroad")} value={money(totals.originTaxCents)} />
              <Stat label={t("Retenido en España", "Withheld in Spain")} value={money(totals.spainTaxCents)} />
            </dl>
            {totals.missing > 0 && (
              <p className="mt-3 px-1 text-sm text-warning-fg">
                {t(`Falta el cambio de ${totals.missing} cobros: no están en la suma.`, `The exchange rate is missing for ${totals.missing} payments, so they aren’t in the total.`)}
              </p>
            )}
          </Card>

          <section aria-labelledby="income-by-asset" className="flex flex-col gap-3">
            <h2 id="income-by-asset" className="px-1 font-display text-xl font-bold tracking-tight text-fg">
              {t("Por inversión", "By investment")}
            </h2>
            <ul className="divide-y divide-line/80 overflow-hidden rounded-card border border-line bg-surface shadow-e1">
              {byAsset.map(({ assetId, count, totals: own }) => {
                const asset = names.get(assetId);
                return (
                  <li key={assetId}>
                    <Link
                      href={`${routes.investments}/${assetId}`}
                      className="flex min-h-[64px] items-center gap-3 px-4 py-2.5 transition-colors hover:bg-surface-sunken/70 focus-visible:-outline-offset-2"
                    >
                      <AssetLogo logoUrl={null} kind={asset?.kind ?? "custom"} size="sm" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[15px] font-medium text-fg">{asset?.name ?? "—"}</span>
                        <span className="block text-sm text-fg-muted">{count === 1 ? t("1 cobro", "1 payment") : t(`${count} cobros`, `${count} payments`)}</span>
                      </span>
                      <span className="money shrink-0 text-[15px] font-semibold text-fg">{money(own.netCents)}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>

          <h2 className="-mb-2 px-1 font-display text-xl font-bold tracking-tight text-fg">{t("Cobros", "Payments")}</h2>
        </>
      )}
      <Payments payments={visible} assets={assets} accounts={accounts} adding={adding} onAddingChange={setAdding} showAsset />
      <p className="px-1 text-xs leading-relaxed text-fg-subtle">
        {t(
          "Los importes en otra moneda se convierten al cambio del día del cobro. Es un resumen de lo que apuntas, no una declaración: compáralo con los datos fiscales de tu entidad.",
          "Amounts in other currencies are converted at the rate on the payment date. This is a summary of what you record, not a tax return: check it against your provider’s tax statement.",
        )}
      </p>
    </div>
  );
}
