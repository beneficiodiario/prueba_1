"use client";

import { AreaChart } from "@/components/charts";
import { useI18n } from "@/components/i18n/provider";
import { AnimatedNumber, Delta, Skeleton } from "@/components/ui";
import { useValueSeries } from "@/features/investments/components/data";
import { cn } from "@/lib/cn";
import { formatDate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { monthChange, netWorthSeries, type HistoryPoint } from "./net-worth";

const CHART_HEIGHT = 150;

export interface NetWorthPanelProps {
  totalCents: number;
  walletsCents: number;
  currency: string;
  today: string;
  /** Saldo de las cuentas en el tiempo; null = no se pudo cargar y no hay gráfica que enseñar. */
  accountsHistory: HistoryPoint[] | null;
  hasInvestments: boolean;
  /** Los precios son de ahora mismo. */
  live: boolean;
  note?: string;
}

/** "Patrimonio total": la cifra, lo que ha cambiado este mes y su evolución. */
export function NetWorthPanel({ accountsHistory, hasInvestments, ...props }: NetWorthPanelProps) {
  return hasInvestments && accountsHistory ? (
    <WithInvestments {...props} accountsHistory={accountsHistory} />
  ) : (
    <Figures {...props} accountsHistory={accountsHistory} investments={[]} />
  );
}

type FiguresProps = Omit<NetWorthPanelProps, "hasInvestments">;

function WithInvestments(props: FiguresProps) {
  // El año da la curva; los tres meses van día a día, y hacen falta para clavar el cierre del mes pasado.
  const year = useValueSeries("1Y");
  const quarter = useValueSeries("3M");
  const investments =
    year.data && quarter.data ? [...year.data.points, ...quarter.data.points].sort((a, b) => a.date.localeCompare(b.date)) : null;
  return <Figures {...props} investments={investments} failed={!investments && Boolean(year.error ?? quarter.error)} />;
}

function Figures({
  totalCents,
  walletsCents,
  currency,
  today,
  accountsHistory,
  investments,
  failed = false,
  live,
  note,
}: FiguresProps & { /** null = aún cargando (o ha fallado). */ investments: HistoryPoint[] | null; failed?: boolean }) {
  const { t, locale } = useI18n();
  const money = (n: number) => formatMoney(Math.round(n), currency, { locale });
  const series = accountsHistory && investments ? netWorthSeries({ accounts: accountsHistory, investments, walletsCents, totalCents }) : null;
  const change = series ? monthChange(series, today) : null;

  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <h1 className="font-sans text-[15px] font-medium tracking-normal text-fg-muted">{t("Patrimonio total", "Total net worth")}</h1>
        {live ? (
          <span className="inline-flex items-center gap-1.5 text-xs text-fg-subtle">
            <span className="live-dot scale-75" /> {t("En directo", "Live")}
          </span>
        ) : null}
      </div>
      <AnimatedNumber
        value={totalCents}
        format={money}
        className={cn(
          "money block font-extrabold leading-none text-fg",
          money(totalCents).length > 11 ? "text-[clamp(2rem,9.5vw,3.5rem)]" : "text-[clamp(2.5rem,12vw,4rem)]",
        )}
      />
      {change ? (
        <p className="flex min-h-7 flex-wrap items-center gap-x-2 gap-y-1 text-sm text-fg-muted">
          {change.ratio !== null ? <Delta ratio={change.ratio} /> : null}
          <span className="money font-semibold text-fg">{formatMoney(change.cents, currency, { locale, signed: true })}</span>
          {t("este mes", "this month")}
        </p>
      ) : accountsHistory && !failed ? (
        <Skeleton className="h-7 w-40" />
      ) : null}
      {note ? <p className="text-[13px] text-fg-muted">{note}</p> : null}

      {series ? (
        // Con el dedo, aquí se desliza para volver: el cursor del gráfico queda para ratón y teclado.
        <div className="-mx-2 pointer-coarse:pointer-events-none">
          <AreaChart
            data={series.map((p) => ({ label: formatDate(p.date, "day-month", locale), value: p.valueCents }))}
            height={CHART_HEIGHT}
            showAxis={false}
            showGrid={false}
            formatValue={money}
            ariaLabel={t("Evolución de tu patrimonio", "Your net worth over time")}
          />
          <p aria-hidden className="flex justify-between px-2 text-xs text-fg-subtle">
            <span>{formatDate(series[0].date, "medium", locale)}</span>
            <span>{t("Hoy", "Today")}</span>
          </p>
        </div>
      ) : failed ? (
        <p className="rounded-card bg-surface-sunken p-5 text-[15px] text-fg-muted">
          {t("No hemos podido cargar la evolución. Lo intentaremos de nuevo en un momento.", "We couldn’t load the chart. We’ll try again in a moment.")}
        </p>
      ) : accountsHistory ? (
        <div style={{ height: CHART_HEIGHT }} aria-busy="true">
          <Skeleton className="size-full" />
        </div>
      ) : null}
      {series && walletsCents !== 0 ? (
        <p className="text-xs text-fg-subtle">
          {t("Las carteras cuentan con su saldo de hoy en toda la gráfica.", "Wallets count at today's balance across the whole chart.")}
        </p>
      ) : null}
    </section>
  );
}
