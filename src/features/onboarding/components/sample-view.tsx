import type { ReactNode } from "react";
import Link from "next/link";
import { Eye, Plus } from "lucide-react";
import { Card, Delta, ProgressBar, buttonClasses } from "@/components/ui";
import { CashflowBars, CategoryDonut } from "@/features/dashboard/charts";
import { DashboardHero } from "@/features/dashboard/hero";
import { GoalSummary } from "@/features/goals/components/goal-card";
import { AssetLogo } from "@/features/investments/components/bits";
import { PropertyTile } from "@/features/property/components/bits";
import { CategoryTile, TransactionRow } from "@/features/transactions/components";
import { ChainLogo } from "@/features/wallets/chain-logo";
import { findCategory } from "@/lib/categories";
import { cn } from "@/lib/cn";
import { parseISODate, type ISODate } from "@/lib/dates";
import { i18nFor, type Lang } from "@/lib/i18n";
import { formatMoney, formatUnits } from "@/lib/money";
import { routes } from "@/lib/site";
import { SAMPLE_CURRENCY, buildSample } from "../sample";

const IDS = { transactions: "ejemplo-movimientos", investments: "ejemplo-inversiones", wallets: "ejemplo-wallets" } as const;

/**
 * El inicio con datos inventados, para ver qué hace la aplicación antes de apuntar nada. No lee ni
 * escribe en la cuenta: las filas no se pueden abrir y el rótulo acompaña siempre a la pantalla.
 */
export function SampleView({ today, lang }: { today: ISODate; lang: Lang }) {
  const { t, locale } = i18nFor(lang);
  const sample = buildSample(today, lang);
  const month = new Intl.DateTimeFormat(locale, { month: "long" }).format(parseISODate(today));
  const euros = (cents: number, trimZeros = false) => formatMoney(cents, SAMPLE_CURRENCY, { locale, trimZeros });

  return (
    <div className="flex flex-col gap-6 lg:gap-8">
      <div
        role="note"
        className="sticky top-[calc(var(--safe-top)+64px)] z-20 flex items-center gap-3 rounded-card border border-warning/45 bg-surface py-1.5 pl-4 pr-1.5 shadow-e3 lg:top-4"
      >
        <Eye aria-hidden className="size-5 shrink-0 text-warning-fg" />
        <p className="min-w-0 flex-1 text-sm font-semibold leading-snug text-fg">
          {t("Datos de ejemplo: no se guardan en tu cuenta", "Sample data: nothing is saved to your account")}
        </p>
        <Link href={routes.app} className={buttonClasses({ variant: "ghost", size: "sm" })}>
          {t("Salir", "Exit")}
        </Link>
      </div>

      <header className="flex flex-col gap-1">
        <h1 className="text-[28px] font-extrabold leading-tight sm:text-4xl">{t("Así se ve con datos", "What it looks like with data")}</h1>
        <p className="max-w-prose text-fg-muted">
          {t("Los importes y los precios de esta pantalla son inventados.", "The amounts and prices on this screen are made up.")}
        </p>
      </header>

      <DashboardHero
        label={t("Inversiones y wallets", "Investments and wallets")}
        valueCents={sample.investmentsCents + sample.walletsCents}
        currency={SAMPLE_CURRENCY}
        deltaRatio={sample.pnlRatio}
        deltaCents={sample.pnlCents}
        deltaCaption={t("en las inversiones", "on investments")}
        cells={[
          { label: t("Balance del mes", "This month"), cents: sample.incomeCents - sample.expenseCents, href: `#${IDS.transactions}`, signed: true },
          { label: t("Inversiones", "Investments"), cents: sample.investmentsCents, href: `#${IDS.investments}` },
          { label: "Wallets", cents: sample.walletsCents, href: `#${IDS.wallets}` },
        ]}
      />

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2 xl:gap-6 [&>*]:min-w-0">
        <Panel title={t("Ingresos y gastos", "Income and expenses")}>
          <CashflowBars months={sample.months} currency={SAMPLE_CURRENCY} />
        </Panel>

        <Panel title={t(`En qué se va ${month}`, `Your ${month} spending`)}>
          <div className="flex flex-col items-center gap-5 sm:flex-row">
            <div className="shrink-0">
              <CategoryDonut segments={sample.categories} totalCents={sample.expenseCents} currency={SAMPLE_CURRENCY} />
            </div>
            <ul className="flex w-full min-w-0 flex-col gap-2.5">
              {sample.categories.slice(0, 5).map((category) => (
                <li key={category.id} className="flex items-center gap-3">
                  <CategoryTile category={category} size="sm" />
                  <span className="min-w-0 flex-1 truncate text-[15px] font-medium text-fg">{category.label}</span>
                  <span className="money shrink-0 text-[15px] font-bold text-fg">{euros(category.value, true)}</span>
                </li>
              ))}
            </ul>
          </div>
        </Panel>

        <Panel id={IDS.transactions} title={t("Movimientos", "Transactions")}>
          <ul className="-mx-4 divide-y divide-line">
            {sample.transactions.map((tx) => (
              <li key={tx.id}>
                <TransactionRow transaction={tx} category={findCategory(tx.categoryId, undefined, tx.kind)} showDate lang={lang} />
              </li>
            ))}
          </ul>
        </Panel>

        <div className="flex flex-col gap-5 xl:gap-6">
          <Panel id={IDS.investments} title={t("Inversiones", "Investments")}>
            <ul className="flex flex-col gap-1">
              {sample.positions.map((position) => (
                <SampleRow
                  key={position.id}
                  leading={<AssetLogo logoUrl={null} kind={position.kind} />}
                  title={position.name}
                  detail={position.ticker}
                  value={euros(position.valueCents)}
                  extra={<Delta ratio={position.pnlRatio} size="sm" />}
                />
              ))}
            </ul>
          </Panel>

          <Panel id={IDS.wallets} title={t("Wallets, en solo lectura", "Wallets, read-only")}>
            <ul className="flex flex-col gap-1">
              {sample.wallets.map((wallet) => (
                <SampleRow
                  key={wallet.id}
                  leading={<ChainLogo chain={wallet.chain} />}
                  title={wallet.label}
                  detail={`${formatUnits(wallet.amount, locale)} ${wallet.symbol}`}
                  value={euros(wallet.valueCents)}
                />
              ))}
            </ul>
          </Panel>

          <Panel title={t("Inmuebles", "Property")}>
            <ul>
              <SampleRow
                leading={<PropertyTile kind="second" />}
                title={sample.property.name}
                detail={t(`tu ${sample.property.ownershipPercent} %`, `your ${sample.property.ownershipPercent}%`)}
                value={euros(sample.property.equityCents, true)}
                extra={<span className="text-xs text-fg-muted">{t("ya es tuyo", "already yours")}</span>}
              />
            </ul>
            <ProgressBar value={1 - sample.property.pendingCents / sample.property.valueCents} size="sm" ariaLabel={t("Parte ya tuya", "Share already yours")} />
          </Panel>
        </div>

        <Panel title={t("Objetivos", "Goals")} className="xl:col-span-2">
          <p className="text-[15px] text-fg-muted">
            {t("Dinero que ya tienes, apartado para algo: no es un gasto ni suma en tu patrimonio.", "Money you already have, set aside for something: it isn't an expense and doesn't add to your net worth.")}
          </p>
          <ul className="grid grid-cols-1 gap-x-8 gap-y-6 md:grid-cols-3">
            {sample.goals.map((goal) => (
              <li key={goal.id} className="min-w-0">
                <GoalSummary goal={goal} i18n={{ t, locale }} />
              </li>
            ))}
          </ul>
        </Panel>
      </div>

      <Card as="section" aria-labelledby="ejemplo-tuyo" radius="blob" padding="lg" className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 id="ejemplo-tuyo" className="text-xl font-bold">
            {t("Ahora, con lo tuyo", "Now with your own")}
          </h2>
          <p className="mt-1 text-[15px] text-fg-muted">{t("Empieza por lo último que hayas gastado.", "Start with the last thing you spent money on.")}</p>
        </div>
        <Link href={`${routes.transactions}?nuevo=gasto`} className={buttonClasses({ size: "lg" })}>
          <Plus aria-hidden strokeWidth={2.6} />
          {t("Apuntar un gasto", "Add an expense")}
        </Link>
      </Card>
    </div>
  );
}

function Panel({ id, title, className, children }: { id?: string; title: string; className?: string; children: ReactNode }) {
  return (
    <Card as="section" id={id} radius="blob" padding="lg" className={cn("flex scroll-mt-17 flex-col gap-4 lg:scroll-mt-14", className)}>
      <h2 className="text-xl font-bold">{title}</h2>
      {children}
    </Card>
  );
}

function SampleRow({ leading, title, detail, value, extra }: { leading: ReactNode; title: string; detail: string; value: string; extra?: ReactNode }) {
  return (
    <li className="flex min-h-[56px] items-center gap-3 py-1.5">
      {leading}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-semibold text-fg">{title}</span>
        <span className="block font-mono text-xs text-fg-subtle">{detail}</span>
      </span>
      <span className="flex flex-col items-end gap-1">
        <span className="money text-[15px] font-bold text-fg">{value}</span>
        {extra}
      </span>
    </li>
  );
}
