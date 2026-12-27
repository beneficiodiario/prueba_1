import type { ReactNode } from "react";
import Link from "@/components/host/link";
import { CalendarDays, ChevronRight, Coins, Info, Users } from "lucide-react";
import { Card, Delta, IconTile, ProgressBar } from "@/components/ui";
import { AccountTile } from "@/features/accounts/components/account-tile";
import { PartLine } from "@/features/accounts/components/part-line";
import type { AgendaEvent } from "@/features/agenda/types";
import { CashflowBars, CategoryDonut } from "@/features/dashboard/charts";
import { DashboardHero } from "@/features/dashboard/hero";
import { WealthBreakdown } from "@/features/dashboard/wealth-breakdown";
import { GoalSummary } from "@/features/goals/components/goal-card";
import { AssetLogo } from "@/features/investments/components/bits";
import { INCOME_PATH } from "@/features/investments/types";
import { PropertyTile } from "@/features/property/components/bits";
import { CategoryTile, TransactionRow } from "@/features/transactions/components";
import { ChainLogo } from "@/features/wallets/chain-logo";
import { findCategory } from "@/lib/categories";
import { cn } from "@/lib/cn";
import { formatDate, parseISODate, type ISODate } from "@/lib/dates";
import { i18nFor, type Lang } from "@/lib/i18n";
import { formatMoney, formatUnits } from "@/lib/money";
import { routes } from "@/lib/site";
import { SAMPLE_CURRENCY, type SampleData } from "../sample";

const IDS = { transactions: "ejemplo-movimientos", accounts: "ejemplo-cuentas", investments: "ejemplo-inversiones", wallets: "ejemplo-wallets", properties: "ejemplo-inmuebles", recurring: "ejemplo-recurrentes" } as const;

const MAX_RECENT = 7;
const MAX_POSITIONS = 5;

const EVENT_COLOR: Record<AgendaEvent["kind"], string> = { expense: "var(--danger)", income: "var(--success)", info: "var(--info)" };

export interface SampleHomeProps {
  sample: SampleData;
  today: ISODate;
  lang: Lang;
  /** En la demo cada bloque lleva a su pantalla. En la vista de ejemplo no: la de verdad está vacía. */
  links?: boolean;
}

/** El inicio con datos inventados: lo comparten la vista de ejemplo y la demo. */
export function SampleHome({ sample, today, lang, links = false }: SampleHomeProps) {
  const { t, locale } = i18nFor(lang);
  const month = new Intl.DateTimeFormat(locale, { month: "long" }).format(parseISODate(today));
  const euros = (cents: number, trimZeros = false) => formatMoney(cents, SAMPLE_CURRENCY, { locale, trimZeros });
  const debtsCents = sample.wealth.mortgagesCents + sample.wealth.loansCents;
  const to = (href: string) => (links ? href : undefined);
  const all = (href: string, linkLabel = t("Ver todo", "View all")) => (links ? { href, linkLabel } : undefined);
  const cellHref = (route: string, id: string) => (links ? route : `#${id}`);

  return (
    <>
      <DashboardHero
        label={t("Patrimonio neto, hoy", "Net worth, today")}
        valueCents={sample.netWorthCents}
        currency={SAMPLE_CURRENCY}
        deltaRatio={sample.pnlRatio}
        deltaCents={sample.pnlCents}
        deltaCaption={t("en las inversiones", "on investments")}
        cells={[
          { label: t("Cuentas", "Accounts"), cents: sample.accountsCents, href: cellHref(routes.accounts, IDS.accounts) },
          { label: t("Inversiones", "Investments"), cents: sample.investmentsCents, href: cellHref(routes.investments, IDS.investments) },
          { label: t("Carteras", "Wallets"), cents: sample.walletsCents, href: cellHref(routes.wallets, IDS.wallets) },
          { label: t("Inmuebles", "Property"), cents: sample.wealth.propertiesCents, href: cellHref(routes.properties, IDS.properties) },
          { label: t("Deudas", "Debts"), cents: -debtsCents, href: cellHref(routes.recurring, IDS.recurring) },
          { label: t("Balance del mes", "This month"), cents: sample.incomeCents - sample.expenseCents, href: cellHref(routes.transactions, IDS.transactions), signed: true },
        ]}
      />
      <WealthBreakdown
        wealth={sample.wealth}
        accountsCents={sample.accountsCents}
        investmentsCents={sample.investmentsCents}
        walletsCents={sample.walletsCents}
        currency={SAMPLE_CURRENCY}
        lang={lang}
        links={links}
      />

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2 xl:gap-6 [&>*]:min-w-0">
        <Panel title={t("Ingresos y gastos", "Income and expenses")} more={all(routes.transactions, t("Ver movimientos", "View transactions"))}>
          <CashflowBars months={sample.months} currency={SAMPLE_CURRENCY} />
        </Panel>

        <Panel title={t(`En qué se va ${month}`, `Your ${month} spending`)} more={all(`${routes.transactions}?tipo=gastos`, t("Ver detalle", "View details"))}>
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

        <Panel id={IDS.transactions} title={t("Movimientos", "Transactions")} more={all(routes.transactions)}>
          <ul className="-mx-4 divide-y divide-line">
            {sample.transactions.slice(0, MAX_RECENT).map((tx) => (
              <li key={tx.id}>
                <TransactionRow
                  transaction={tx}
                  category={findCategory(tx.categoryId, undefined, tx.kind)}
                  href={to(`${routes.transactions}?editar=${encodeURIComponent(tx.id)}`)}
                  showDate
                  lang={lang}
                />
              </li>
            ))}
          </ul>
        </Panel>

        <Panel id={IDS.recurring} title={t("Próximos pagos y cobros", "Coming up")} more={all(routes.agenda, t("Ver agenda", "View agenda"))}>
          <p className="text-[15px] text-fg-muted">
            {t(`Los gastos que se repiten suman ${euros(sample.recurringCents, true)} al mes.`, `Repeating expenses add up to ${euros(sample.recurringCents, true)} a month.`)}
          </p>
          <ul className="flex flex-col gap-1">
            {sample.upcoming.map((event) => (
              <SampleRow
                key={event.id}
                href={to(event.kind === "info" ? (event.href ?? routes.agenda) : routes.recurring)}
                leading={<IconTile icon={event.kind === "info" ? <Info /> : <CalendarDays />} color={EVENT_COLOR[event.kind]} />}
                title={event.title}
                detail={event.status === "pending" ? t("Por confirmar", "To confirm") : formatDate(event.date, "day-month", locale)}
                value={event.amountCents === null ? null : `${event.kind === "income" ? "+" : ""}${euros(event.amountCents)}`}
              />
            ))}
          </ul>
        </Panel>

        <div className="flex flex-col gap-5 xl:gap-6">
          <Panel id={IDS.accounts} title={t("Cuentas", "Accounts")} more={all(routes.accounts)}>
            <ul className="flex flex-col gap-1">
              {sample.accounts.map((account) => {
                const partner = sample.sharedWith[account.id];
                return (
                  <SampleRow
                    key={account.id}
                    href={to(`${routes.accounts}/${encodeURIComponent(account.id)}`)}
                    leading={<AccountTile account={account} />}
                    title={account.name}
                    detail={partner ? <PartLine cents={account.partCents} currency={account.currency} /> : undefined}
                    value={euros(account.balanceCents)}
                    extra={partner ? <span className="text-xs text-fg-muted">{t(`con ${partner}`, `with ${partner}`)}</span> : undefined}
                  />
                );
              })}
            </ul>
          </Panel>

          <Panel id={IDS.properties} title={t("Inmuebles", "Property")} more={all(routes.properties)}>
            {sample.properties.map((property) => (
              <div key={property.id}>
                <ul>
                  <SampleRow
                    href={to(`${routes.properties}/${encodeURIComponent(property.id)}`)}
                    leading={<PropertyTile kind="second" />}
                    title={property.name}
                    detail={t(`tu ${property.ownershipPercent} %`, `your ${property.ownershipPercent}%`)}
                    value={euros(property.equityCents, true)}
                    extra={<span className="text-xs text-fg-muted">{t("ya es tuyo", "already yours")}</span>}
                  />
                </ul>
                <ProgressBar value={1 - property.pendingCents / property.valueCents} size="sm" ariaLabel={t("Parte ya tuya", "Share already yours")} />
              </div>
            ))}
          </Panel>

          <Panel title={t("Gastos divididos", "Split bills")} more={all(routes.splits)}>
            <ul className="flex flex-col gap-1">
              {sample.splits.map((split) => (
                <SampleRow
                  key={split.id}
                  href={to(routes.splits)}
                  leading={<IconTile icon={<Users />} color="var(--brand-fg)" />}
                  title={split.title}
                  detail={formatDate(split.date, "day-month", locale)}
                  value={euros(split.owedCents)}
                  extra={<span className="text-xs text-fg-muted">{t("te deben", "owed to you")}</span>}
                />
              ))}
            </ul>
          </Panel>
        </div>

        <div className="flex flex-col gap-5 xl:gap-6">
          <Panel id={IDS.investments} title={t("Inversiones", "Investments")} more={all(routes.investments, t("Ver cartera", "View portfolio"))}>
            <ul className="flex flex-col gap-1">
              {sample.positions.slice(0, MAX_POSITIONS).map((position) => (
                <SampleRow
                  key={position.assetId}
                  href={to(`${routes.investments}/${encodeURIComponent(position.assetId)}`)}
                  leading={<AssetLogo logoUrl={null} kind={position.kind} />}
                  title={position.name}
                  detail={position.symbol || undefined}
                  value={euros(position.valueCents)}
                  extra={<Delta ratio={position.pnlRatio} size="sm" />}
                />
              ))}
              <SampleRow
                href={to(INCOME_PATH)}
                leading={<IconTile icon={<Coins />} color="var(--success)" />}
                title={t("Dividendos e intereses", "Dividends and interest")}
                detail={t("cobrado, ya sin impuestos", "received, after tax")}
                value={euros(sample.dividendsCents)}
              />
            </ul>
          </Panel>

          <Panel id={IDS.wallets} title={t("Wallets, en solo lectura", "Wallets, read-only")} more={all(routes.wallets)}>
            <ul className="flex flex-col gap-1">
              {sample.wallets.map((wallet) => (
                <SampleRow
                  key={wallet.id}
                  href={to(routes.wallets)}
                  leading={<ChainLogo chain={wallet.chain} />}
                  title={wallet.label}
                  detail={`${formatUnits(wallet.amount, locale)} ${wallet.symbol}`}
                  value={euros(wallet.valueCents)}
                />
              ))}
            </ul>
          </Panel>
        </div>

        <Panel title={t("Objetivos", "Goals")} more={all(routes.goals)} className="xl:col-span-2">
          <p className="text-[15px] text-fg-muted">
            {t("Dinero que ya tienes, apartado para algo: no es un gasto ni suma en tu patrimonio.", "Money you already have, set aside for something: it isn't an expense and doesn't add to your net worth.")}
          </p>
          <ul className="grid grid-cols-1 gap-x-8 gap-y-6 md:grid-cols-3">
            {sample.goals.map((goal) => (
              <li key={goal.id} className="min-w-0">
                {links ? (
                  <Link href={`${routes.goals}/${encodeURIComponent(goal.id)}`} className="block h-full rounded-card">
                    <GoalSummary goal={goal} i18n={{ t, locale }} />
                  </Link>
                ) : (
                  <GoalSummary goal={goal} i18n={{ t, locale }} />
                )}
              </li>
            ))}
          </ul>
        </Panel>
      </div>
    </>
  );
}

function Panel({ id, title, more, className, children }: { id?: string; title: string; more?: { href: string; linkLabel: string }; className?: string; children: ReactNode }) {
  return (
    <Card as="section" id={id} radius="blob" padding="lg" className={cn("flex scroll-mt-17 flex-col gap-4 lg:scroll-mt-14", className)}>
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-xl font-bold first-letter:uppercase">{title}</h2>
        {more && (
          <Link href={more.href} aria-label={`${more.linkLabel}: ${title}`} className="group -my-2 inline-flex min-h-11 shrink-0 items-center gap-0.5 text-sm font-semibold text-brand-fg">
            {more.linkLabel}
            <ChevronRight aria-hidden className="size-4 transition-transform duration-300 group-hover:translate-x-0.5" />
          </Link>
        )}
      </div>
      {children}
    </Card>
  );
}

interface SampleRowProps {
  leading: ReactNode;
  title: string;
  detail?: ReactNode;
  value: string | null;
  extra?: ReactNode;
  href?: string;
}

function SampleRow({ leading, title, detail, value, extra, href }: SampleRowProps) {
  const classes = "flex min-h-[56px] items-center gap-3 py-1.5";
  const content = (
    <>
      {leading}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-semibold text-fg">{title}</span>
        {detail && <span className="block text-[13px] text-fg-muted">{detail}</span>}
      </span>
      <span className="flex flex-col items-end gap-1">
        {value && <span className="money text-[15px] font-bold text-fg">{value}</span>}
        {extra}
      </span>
    </>
  );
  if (!href) return <li className={classes}>{content}</li>;
  return (
    <li>
      <Link href={href} className={cn(classes, "-mx-3 rounded-card px-3 transition-colors hover:bg-surface-sunken/70 active:bg-surface-sunken")}>
        {content}
      </Link>
    </li>
  );
}
