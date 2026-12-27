"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowDownLeft, ArrowUpRight, ChevronRight, LockKeyhole } from "lucide-react";
import { CategoryIcon } from "@/components/category-icon";
import { BarChart } from "@/components/charts";
import { useI18n } from "@/components/i18n/provider";
import { Button, Card, IconTile, Money } from "@/components/ui";
import { AccountTile } from "@/features/accounts/components/account-tile";
import { Ledger } from "@/features/accounts/components/ledger";
import { AssetLogo, LiveIndicator, PnlPill } from "@/features/investments/components/bits";
import { cn } from "@/lib/cn";
import { formatDate } from "@/lib/dates";
import { formatMoney, formatPercent, formatPrice, formatUnits, fromCents } from "@/lib/money";
import { site } from "@/lib/site";
import type { SharedAccount, SharedInvestments, SharedOperation, SharedOutline, SharedOverview, SharedPosition, SharedToken } from "../share";
import { sharedAccountPath } from "../ui-logic";

/**
 * Lo que alguien enseña en su perfil público. Todo es de lectura: no hay botones que cambien nada.
 * `SharedOutlineView` es lo que ve quien no tiene cuenta y ni siquiera recibe los números.
 */

const listClass = "divide-y divide-line/80 overflow-hidden rounded-card border border-line bg-surface shadow-e1";
const rowClass = "flex min-h-[64px] items-center gap-3 px-4 py-2.5";

function Block({ id, title, aside, children }: { id: string; title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex w-full flex-col gap-3 text-left">
      <div className="flex items-end justify-between gap-3 px-1">
        <h2 id={id} className="font-display text-xl font-bold tracking-tight text-fg">
          {title}
        </h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

function RowText({ title, code, detail }: { title: string; code?: string; detail?: string }) {
  return (
    <span className="min-w-0 flex-1">
      <span className="flex items-baseline gap-2">
        <span className="truncate text-[15px] font-medium text-fg">{title}</span>
        {code && <span className="shrink-0 font-mono text-xs text-fg-subtle">{code}</span>}
      </span>
      {detail && <span className="mt-0.5 block truncate text-sm text-fg-muted">{detail}</span>}
    </span>
  );
}

/** Fijo en todos los perfiles con datos: cada uno apunta los suyos y nadie los comprueba. */
export function SharedDisclaimer({ name }: { name: string }) {
  const { t } = useI18n();
  return (
    <p className="w-full px-1 text-left text-sm leading-relaxed text-fg-muted">
      {t(
        `Datos apuntados por ${name}. ${site.name} no los comprueba, y nada de esto es una recomendación para invertir.`,
        `Data entered by ${name}. ${site.name} doesn’t check it, and none of this is a recommendation to invest.`,
      )}
    </p>
  );
}

// ───────────────────────── Sin cuenta: solo nombres ─────────────────────────

function Locked() {
  const { t } = useI18n();
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-pill bg-surface-sunken px-2.5 py-1 text-xs font-medium text-fg-muted">
      <LockKeyhole aria-hidden className="size-3.5" />
      {t("Con cuenta", "Members only")}
    </span>
  );
}

export function SharedOutlineView({ outline }: { outline: SharedOutline }) {
  const { t } = useI18n();
  return (
    <>
      {outline.accounts.length > 0 && (
        <Block id="compartido-cuentas" title={t("Cuentas", "Accounts")}>
          <ul className={listClass}>
            {outline.accounts.map((account, i) => (
              <li key={i} className={rowClass}>
                <AccountTile account={account} />
                <RowText title={account.name} detail={account.categories.join(", ") || undefined} />
                <Locked />
              </li>
            ))}
          </ul>
        </Block>
      )}
      {outline.assets.length > 0 && (
        <Block id="compartido-inversiones" title={t("Inversiones", "Investments")}>
          <ul className={listClass}>
            {outline.assets.map((asset, i) => (
              <li key={i} className={rowClass}>
                <AssetLogo logoUrl={asset.logoUrl} kind={asset.kind} />
                <RowText title={asset.name} code={asset.symbol} />
                <Locked />
              </li>
            ))}
          </ul>
        </Block>
      )}
      {outline.tokens.length > 0 && (
        <Block id="compartido-cripto" title={t("Cripto en sus wallets", "Crypto in their wallets")}>
          <ul className={listClass}>
            {outline.tokens.map((token, i) => (
              <li key={i} className={rowClass}>
                <AssetLogo logoUrl={token.logoUrl} kind="crypto" />
                <RowText title={token.name} code={token.symbol} />
                <Locked />
              </li>
            ))}
          </ul>
        </Block>
      )}
    </>
  );
}

// ───────────────────────── Con cuenta: los números, en solo lectura ─────────────────────────

const PREVIEW_ROWS = 5;

export function SharedNumbersView({ numbers, handle }: { numbers: SharedOverview; handle: string }) {
  const { t, locale } = useI18n();
  const { currency, accounts, investments, wallets } = numbers;
  const withBalance = accounts.filter((a) => a.balanceCents !== null);
  return (
    <>
      {(withBalance.length > 0 || investments || wallets) && (
        <Card padding="lg" className="w-full text-left">
          <p className="text-sm text-fg-muted">{t("Total que comparte", "Total shared")}</p>
          <p className="money text-[clamp(2rem,9vw,3rem)] font-extrabold leading-tight text-fg [overflow-wrap:anywhere]">
            {formatMoney(numbers.totalCents, currency, { locale })}
          </p>
          <LiveIndicator asOf={numbers.asOf} stale={numbers.stale} />
        </Card>
      )}
      {accounts.length > 0 && (
        <Block id="compartido-cuentas" title={t("Cuentas", "Accounts")}>
          <ul className="flex flex-col gap-3">
            {accounts.map((account) => (
              <li key={account.id}>
                <AccountCard account={account} handle={handle} />
              </li>
            ))}
          </ul>
        </Block>
      )}
      {investments && <InvestmentsBlock investments={investments} currency={currency} />}
      {investments?.operations && investments.operations.length > 0 && <OperationsBlock operations={investments.operations} />}
      {wallets && wallets.tokens.length > 0 && (
        <Block
          id="compartido-cripto"
          title={t("Cripto en sus wallets", "Crypto in their wallets")}
          aside={<Money cents={wallets.totalCents} currency={currency} className="text-lg font-bold text-fg" />}
        >
          <ul className={listClass}>
            {wallets.tokens.map((token) => (
              <TokenRow key={`${token.symbol}${token.name}`} token={token} currency={currency} />
            ))}
          </ul>
          <p className="px-1 text-xs text-fg-subtle">{t("Cantidades redondeadas.", "Amounts are rounded.")}</p>
        </Block>
      )}
    </>
  );
}

function AccountCard({ account, handle }: { account: SharedOverview["accounts"][number]; handle: string }) {
  const { t } = useI18n();
  const month = account.months.at(-1);
  return (
    <Card padding="none" className="overflow-hidden">
      <div className="flex items-center gap-3 p-4">
        <AccountTile account={account} />
        <h3 className="min-w-0 flex-1 truncate font-display text-lg font-bold text-fg">{account.name}</h3>
        {account.balanceCents !== null && (
          <Money
            cents={account.balanceCents}
            currency={account.currency}
            className={cn("shrink-0 text-lg font-bold", account.balanceCents < 0 ? "text-danger-fg" : "text-fg")}
          />
        )}
      </div>
      {month && (
        <dl className="grid grid-cols-2 gap-3 border-t border-line px-4 py-3">
          <div>
            <dt className="text-sm text-fg-muted">{t("Ingresos este mes", "Income this month")}</dt>
            <dd>
              <Money cents={month.incomeCents} currency={account.currency} className="font-semibold text-success-fg" />
            </dd>
          </div>
          <div>
            <dt className="text-sm text-fg-muted">{t("Gastos este mes", "Expenses this month")}</dt>
            <dd>
              <Money cents={month.expenseCents} currency={account.currency} className="font-semibold text-fg" />
            </dd>
          </div>
        </dl>
      )}
      <Link
        href={sharedAccountPath(handle, account.id)}
        // Sin precarga: cada una pinta la cuenta entera y gasta del límite por IP.
        prefetch={false}
        className="flex min-h-12 items-center justify-between gap-2 border-t border-line px-4 text-sm font-semibold text-brand-fg transition-colors duration-200 hover:bg-surface-sunken/70 focus-visible:-outline-offset-2"
      >
        <span>
          {t("Ver sus movimientos", "See its transactions")}
          <span className="sr-only">: {account.name}</span>
        </span>
        <ChevronRight aria-hidden className="size-4" />
      </Link>
    </Card>
  );
}

function InvestmentsBlock({ investments: inv, currency }: { investments: SharedInvestments; currency: string }) {
  const { t, locale } = useI18n();
  return (
    <Block
      id="compartido-inversiones"
      title={t("Inversiones", "Investments")}
      aside={
        <span className="flex items-center gap-2">
          <Money cents={inv.valueCents} currency={currency} className="text-lg font-bold text-fg" />
          <PnlPill cents={inv.pnlCents} ratio={inv.pnlRatio} currency={currency} />
        </span>
      }
    >
      {inv.positions.length === 0 ? (
        <p className="px-1 text-sm text-fg-muted">{t("Ahora mismo no tiene ninguna inversión abierta.", "No open investments right now.")}</p>
      ) : (
        <ul className={listClass}>
          {inv.positions.map((position, i) => (
            <PositionRow key={i} position={position} currency={currency} />
          ))}
        </ul>
      )}
      <p className="px-1 text-xs text-fg-subtle">
        {t("Invertido", "Invested")}: {formatMoney(inv.investedCents, currency, { locale })}
      </p>
    </Block>
  );
}

function PositionRow({ position: p, currency }: { position: SharedPosition; currency: string }) {
  const { locale } = useI18n();
  const detail = [
    formatPercent(p.weight, { digits: 0, signed: false, locale }),
    p.units === null ? null : `${formatUnits(p.units, locale)}${p.kind === "metal" ? " oz" : ""}`,
    p.price === null ? null : formatPrice(p.price, p.quoteCurrency, locale),
  ];
  return (
    <li className={rowClass}>
      <AssetLogo logoUrl={p.logoUrl} kind={p.kind} />
      <RowText title={p.name} code={p.symbol} detail={detail.filter(Boolean).join(" · ")} />
      <span className="flex shrink-0 flex-col items-end gap-1">
        <Money cents={p.valueCents} currency={currency} className="text-[15px] font-bold text-fg" />
        <PnlPill cents={p.pnlCents} ratio={p.pnlRatio} currency={currency} />
      </span>
    </li>
  );
}

function OperationsBlock({ operations }: { operations: SharedOperation[] }) {
  const { t, locale } = useI18n();
  const [all, setAll] = useState(false);
  const row = (op: SharedOperation, i: number) => (
    <li key={i} className={rowClass}>
      <IconTile
        icon={op.side === "buy" ? <ArrowDownLeft /> : <ArrowUpRight />}
        color={op.side === "buy" ? "var(--brand-500)" : "var(--success)"}
      />
      <RowText
        title={op.side === "buy" ? t(`Compra de ${op.asset}`, `Bought ${op.asset}`) : t(`Venta de ${op.asset}`, `Sold ${op.asset}`)}
        detail={`${formatDate(op.date, "medium", locale)} · ${formatUnits(op.units, locale)} ${op.symbol}`}
      />
      <Money cents={op.amountCents} currency={op.currency} className="shrink-0 text-[15px] font-semibold text-fg" />
    </li>
  );
  const rest = operations.length - PREVIEW_ROWS;
  return (
    <Block id="compartido-operaciones" title={t("Compras y ventas", "Buys and sells")}>
      <ul className={listClass}>{(all ? operations : operations.slice(0, PREVIEW_ROWS)).map(row)}</ul>
      {rest > 0 && (
        <Button variant="ghost" size="sm" aria-expanded={all} onClick={() => setAll(!all)} className="self-center">
          {all ? t("Ver menos", "See fewer") : t(`Ver ${rest} más`, `See ${rest} more`)}
        </Button>
      )}
    </Block>
  );
}

function TokenRow({ token, currency }: { token: SharedToken; currency: string }) {
  const { t, locale } = useI18n();
  return (
    <li className={rowClass}>
      <AssetLogo logoUrl={token.logoUrl} kind="crypto" />
      <RowText title={token.name} code={token.symbol} detail={`${formatUnits(token.amount, locale)} · ${token.chains.join(", ")}`} />
      {token.valueCents === null ? (
        <span className="shrink-0 text-sm text-fg-muted">{t("Sin precio ahora", "No price right now")}</span>
      ) : (
        <Money cents={token.valueCents} currency={currency} className="shrink-0 text-[15px] font-bold text-fg" />
      )}
    </li>
  );
}

/** Una cuenta compartida entera: saldo, meses, en qué gasta y sus movimientos. */
export function SharedAccountView({ account }: { account: SharedAccount }) {
  const { t, locale } = useI18n();
  const money = (cents: number) => formatMoney(cents, account.currency, { locale });
  const monthLabel = (month: string) => new Intl.DateTimeFormat(locale, { month: "short", timeZone: "UTC" }).format(new Date(`${month}-15T00:00:00Z`));
  const active = account.months.some((m) => m.incomeCents > 0 || m.expenseCents > 0);
  return (
    <>
      {account.balanceCents !== null && (
        <Card className="w-full text-left">
          <p className="text-sm text-fg-muted">{account.split ? t("Su parte del saldo hoy", "Their share of the balance today") : t("Saldo hoy", "Balance today")}</p>
          <p
            className={cn(
              "money text-[clamp(2rem,9vw,3rem)] font-extrabold leading-tight [overflow-wrap:anywhere]",
              account.balanceCents < 0 ? "text-danger-fg" : "text-fg",
            )}
          >
            {money(account.balanceCents)}
          </p>
        </Card>
      )}
      {active && (
        <Block id="cuenta-meses" title={t("Ingresos y gastos", "Income and expenses")}>
          <Card padding="sm">
            <BarChart
              data={account.months.map((m) => ({
                label: monthLabel(m.month),
                values: [
                  { key: "income", value: fromCents(m.incomeCents, account.currency) },
                  { key: "expense", value: fromCents(m.expenseCents, account.currency) },
                ],
              }))}
              series={[
                { key: "income", label: t("Ingresos", "Income"), color: "var(--success-fg)" },
                { key: "expense", label: t("Gastos", "Expenses"), color: "var(--brand-fg)" },
              ]}
              height={180}
              formatValue={(n) => new Intl.NumberFormat(locale, { style: "currency", currency: account.currency, maximumFractionDigits: 0 }).format(n)}
              ariaLabel={t("Ingresos y gastos de los últimos meses", "Income and expenses over the last few months")}
            />
          </Card>
        </Block>
      )}
      {account.categories.length > 0 && (
        <Block id="cuenta-categorias" title={t("En qué gasta", "Where it goes")}>
          <ul className={listClass}>
            {account.categories.slice(0, 6).map((category) => (
              <li key={category.name} className={rowClass}>
                <IconTile icon={<CategoryIcon name={category.icon} />} color={category.color} />
                <RowText title={category.name} />
                <Money cents={category.cents} currency={account.currency} className="shrink-0 text-[15px] font-semibold text-fg" />
              </li>
            ))}
          </ul>
          <p className="px-1 text-xs text-fg-subtle">{t("Suma de los últimos 6 meses.", "Total for the last 6 months.")}</p>
        </Block>
      )}
      {account.split ? (
        <p className="w-full px-1 text-left text-sm text-fg-muted">
          {t(
            "Es una cuenta compartida: aquí solo sale su parte. Los movimientos no se enseñan porque también son de otras personas.",
            "This is a shared account, so only their share is shown. Transactions are hidden because they belong to other people too.",
          )}
        </p>
      ) : (
        <div className="w-full text-left">
          <Ledger
            rows={account.rows}
            total={account.total}
            currency={account.currency}
            showBalance={account.balanceCents !== null}
            emptyText={t("Cuando apunte algo en esta cuenta, saldrá aquí.", "When something is added to this account, it will show up here.")}
          />
        </div>
      )}
    </>
  );
}
