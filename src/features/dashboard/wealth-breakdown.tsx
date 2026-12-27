import Link from "@/components/host/link";
import { ChevronDown, ChevronRight, House } from "lucide-react";
import { formatMoney } from "@/lib/money";
import { i18nFor, type Lang } from "@/lib/i18n";
import { cn } from "@/lib/cn";
import { routes } from "@/lib/site";
import type { Wealth } from "./wealth";

/** Las cifras que se enseñan. */
export type WealthFigures = Pick<Wealth, "propertiesCents" | "propertiesCount" | "mortgagesCents" | "loansCents" | "overdrawnCents" | "mortgageWithoutProperty">;

export interface WealthBreakdownProps {
  wealth: WealthFigures;
  /** Total de las cuentas, con las que están en negativo ya restadas. */
  accountsCents: number;
  investmentsCents: number;
  walletsCents: number;
  currency: string;
  lang: Lang;
  /** Sin enlaces, para enseñarlo con datos inventados. */
  links?: boolean;
  className?: string;
}

interface Row {
  label: string;
  cents: number;
  href: string;
}

/** Solo con inmuebles o deudas: sin ellos el Inicio enseña lo de siempre. */
export function hasBreakdown(wealth: WealthFigures): boolean {
  return wealth.propertiesCount > 0 || wealth.mortgagesCents + wealth.loansCents > 0;
}

/** Lo que tienes y lo que debes: una línea que se despliega con el detalle. */
export function WealthBreakdown({ wealth, accountsCents, investmentsCents, walletsCents, currency, lang, links = true, className }: WealthBreakdownProps) {
  const { t, locale } = i18nFor(lang);
  const money = (cents: number) => formatMoney(cents, currency, { locale, trimZeros: true });
  const filled = (rows: Row[]) => rows.filter((row) => row.cents !== 0);
  const total = (rows: Row[]) => rows.reduce((sum, row) => sum + row.cents, 0);

  const assets = filled([
    { label: t("Cuentas", "Accounts"), cents: accountsCents + wealth.overdrawnCents, href: routes.accounts },
    { label: t("Inversiones", "Investments"), cents: investmentsCents, href: routes.investments },
    { label: t("Carteras", "Wallets"), cents: walletsCents, href: routes.wallets },
    { label: t("Inmuebles, tu parte", "Property, your share"), cents: wealth.propertiesCents, href: routes.properties },
  ]);
  const debts = filled([
    { label: t("Hipotecas", "Mortgages"), cents: wealth.mortgagesCents, href: wealth.propertiesCount > 0 ? routes.properties : routes.recurring },
    { label: t("Préstamos", "Loans"), cents: wealth.loansCents, href: routes.recurring },
    { label: t("Cuentas y tarjetas en negativo", "Overdrawn accounts and cards"), cents: wealth.overdrawnCents, href: routes.accounts },
  ]);

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <details className="group overflow-hidden rounded-card border border-line bg-surface shadow-e1">
        <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-4 py-2.5 transition-colors hover:bg-surface-sunken/60 [&::-webkit-details-marker]:hidden">
          <span className="grid min-w-0 flex-1 grid-cols-2 gap-3">
            <Figure label={t("Lo que tienes", "What you own")} value={money(total(assets))} />
            <Figure label={t("Lo que debes", "What you owe")} value={money(total(debts))} />
          </span>
          <ChevronDown aria-hidden className="size-5 shrink-0 text-fg-subtle transition-transform duration-200 ease-out-quart group-open:rotate-180" />
        </summary>
        <div className="grid gap-x-8 gap-y-4 border-t border-line px-4 py-3 sm:grid-cols-2">
          <Column title={t("Lo que tienes", "What you own")} rows={assets} empty={t("Nada apuntado todavía", "Nothing added yet")} money={money} links={links} />
          <Column title={t("Lo que debes", "What you owe")} rows={debts} empty={t("No debes nada", "You don't owe anything")} money={money} links={links} />
          <p className="flex items-baseline justify-between gap-3 border-t border-line pt-3 text-[15px] font-semibold text-fg sm:col-span-2">
            {t("Patrimonio neto", "Net worth")}
            <span className="money font-bold">{money(total(assets) - total(debts))}</span>
          </p>
        </div>
      </details>
      {wealth.mortgageWithoutProperty ? (
        <Link
          href={`${routes.properties}?nuevo=1`}
          className="group flex min-h-12 items-center gap-3 rounded-card bg-surface-sunken px-4 py-2.5 text-sm text-fg-muted transition-colors hover:text-fg"
        >
          <House aria-hidden className="size-5 shrink-0 text-brand-fg" />
          <span className="min-w-0 flex-1">
            {t("Tu hipoteca ya resta, pero la casa aún no suma. ", "Your mortgage already counts, but the home doesn't yet. ")}
            <span className="font-semibold text-brand-fg">{t("Añade el inmueble", "Add the property")}</span>
          </span>
          <ChevronRight aria-hidden className="size-4 shrink-0" />
        </Link>
      ) : null}
    </div>
  );
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <span className="min-w-0">
      <span className="block text-[13px] text-fg-muted">{label}</span>
      <span className="money block text-[clamp(0.9375rem,4.5vw,1.125rem)] font-bold text-fg [overflow-wrap:anywhere]">{value}</span>
    </span>
  );
}

function Column({ title, rows, empty, money, links }: { title: string; rows: Row[]; empty: string; money: (cents: number) => string; links: boolean }) {
  const classes = "flex min-h-11 items-center justify-between gap-3 py-2 text-[15px] text-fg";
  return (
    <div className="min-w-0">
      <p className="text-xs font-semibold uppercase tracking-wide text-fg-subtle">{title}</p>
      {rows.length === 0 ? (
        <p className="py-2.5 text-sm text-fg-muted">{empty}</p>
      ) : (
        <ul className="divide-y divide-line">
          {rows.map((row) => {
            const content = (
              <>
                <span className="min-w-0">{row.label}</span>
                <span className="money shrink-0 font-semibold">{money(row.cents)}</span>
              </>
            );
            return (
              <li key={row.label}>
                {links ? (
                  <Link href={row.href} className={cn(classes, "transition-colors hover:text-brand-fg")}>
                    {content}
                  </Link>
                ) : (
                  <span className={classes}>{content}</span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
