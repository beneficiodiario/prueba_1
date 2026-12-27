"use client";

import { useState } from "react";
import { Coins } from "lucide-react";
import { BarChart } from "@/components/charts";
import { useI18n } from "@/components/i18n/provider";
import { Card, EmptyState, SegmentedControl } from "@/components/ui";
import { AssetLogo } from "@/features/investments/components/bits";
import { addMonths, formatDate, monthKey, startOfMonth } from "@/lib/dates";
import { formatMoney, formatPrice, formatUnits } from "@/lib/money";
import type { DividendEntry } from "../dividends";
import type { DividendsView } from "../server";
import { Notes, Notice, Stat } from "./bits";

const PAGE = 20;

export function DividendsPanel({ view, today }: { view: DividendsView; today: string }) {
  const { t, locale } = useI18n();
  const [tab, setTab] = useState<"received" | "expected">("received");
  const [shown, setShown] = useState(PAGE);
  const money = (cents: number) => formatMoney(Math.round(cents), view.baseCurrency, { locale });

  if (view.received.length + view.expected.length === 0) {
    return (
      <div className="flex flex-col gap-4">
        <Card padding="lg">
          <EmptyState
            icon={<Coins />}
            title={t("Ninguna de tus inversiones ha pagado dividendos", "None of your investments has paid dividends")}
            description={t(
              "Aquí saldrán los de tus acciones, ETF y fondos que reparten. Los que acumulan los reinvierten solos y no aparecen.",
              "Dividends from your stocks, ETFs and distributing funds will show up here. Accumulating funds reinvest them and don’t appear.",
            )}
          />
        </Card>
        <Unknown names={view.unknown} />
      </div>
    );
  }

  // Los 12 meses anteriores (con el actual) o los 12 siguientes.
  const first = tab === "received" ? addMonths(startOfMonth(today), -11) : startOfMonth(today);
  const months = Array.from({ length: tab === "received" ? 12 : 13 }, (_, i) => addMonths(first, i));
  const entries = view[tab];
  const byMonth = new Map<string, number>();
  for (const e of entries) byMonth.set(monthKey(e.date), (byMonth.get(monthKey(e.date)) ?? 0) + (e.baseCents ?? 0));
  const color = tab === "received" ? "var(--brand-500)" : "var(--fg-subtle)";
  const label = tab === "received" ? t("Cobrado", "Received") : t("Estimado", "Estimated");

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-3">
          <Stat label={t(`Cobrado en ${today.slice(0, 4)}`, `Received in ${today.slice(0, 4)}`)}>{money(view.thisYearCents)}</Stat>
          <Stat label={t(`Cobrado en ${Number(today.slice(0, 4)) - 1}`, `Received in ${Number(today.slice(0, 4)) - 1}`)}>{money(view.lastYearCents)}</Stat>
          <Stat label={t("Próximos 12 meses", "Next 12 months")} note={t("estimado", "estimated")}>
            {money(view.next12Cents)}
          </Stat>
        </dl>
      </Card>

      <Card className="flex flex-col gap-5">
        <SegmentedControl
          fullWidth
          ariaLabel={t("Dividendos", "Dividends")}
          options={[
            { value: "received", label: t("Cobrados", "Received") },
            { value: "expected", label: t("Próximos", "Upcoming") },
          ]}
          value={tab}
          onChange={(value) => {
            setTab(value);
            setShown(PAGE);
          }}
        />
        <BarChart
          key={tab}
          data={months.map((m) => ({ label: new Intl.DateTimeFormat(locale, { month: "short", timeZone: "UTC" }).format(new Date(`${m}T00:00:00Z`)), values: [{ key: "div", value: byMonth.get(monthKey(m)) ?? 0 }] }))}
          series={[{ key: "div", label, color }]}
          formatValue={money}
          height={180}
          showLegend={false}
          ariaLabel={tab === "received" ? t("Dividendos cobrados por mes", "Dividends received per month") : t("Dividendos estimados por mes", "Estimated dividends per month")}
        />
        {entries.length === 0 ? (
          <p className="text-sm text-fg-muted">
            {tab === "received"
              ? t("Todavía no has cobrado ninguno.", "You haven’t received any yet.")
              : t("Nada de lo que tienes hoy ha pagado en los últimos 12 meses.", "Nothing you hold today has paid in the last 12 months.")}
          </p>
        ) : (
          <ul className="-mx-1 divide-y divide-line/80">
            {entries.slice(0, shown).map((e) => (
              <EntryRow key={`${e.assetId}:${e.date}`} entry={e} view={view} />
            ))}
          </ul>
        )}
        {entries.length > shown && (
          <button type="button" onClick={() => setShown((n) => n + PAGE)} className="h-11 rounded-pill text-sm font-semibold text-brand-fg hover:bg-surface-sunken active:scale-[0.99]">
            {t("Ver más", "Show more")}
          </button>
        )}
      </Card>

      {view.unconverted && (
        <Notice>{t("De algún cobro no tenemos el cambio de divisa de ese día: sale en su moneda y no suma en los totales.", "For some payments we don’t have that day’s exchange rate: they’re shown in their own currency and aren’t in the totals.")}</Notice>
      )}
      <Unknown names={view.unknown} />
      <Notes>
        <p>
          {t(
            "Se calculan con las unidades que tenías el día antes de la fecha ex-dividendo, que es la que se enseña; el dinero suele llegar unos días o semanas después. Son importes brutos, antes de retenciones.",
            "They’re worked out from the units you held the day before the ex-dividend date, which is the one shown; the money usually arrives days or weeks later. Amounts are gross, before withholding tax.",
          )}
        </p>
        <p>
          {t(
            "Los próximos son una estimación: suponen que cada empresa repita lo que pagó en los últimos 12 meses. Nadie lo garantiza. Los que ya has apuntado como cobrados no salen.",
            "Upcoming ones are an estimate: they assume each company repeats what it paid over the last 12 months. Nobody guarantees that. The ones you’ve already recorded as received aren’t shown.",
          )}
        </p>
      </Notes>
    </div>
  );
}

function EntryRow({ entry: e, view }: { entry: DividendEntry; view: DividendsView }) {
  const { t, locale } = useI18n();
  const asset = view.assets[e.assetId];
  if (!asset) return null;
  return (
    <li className="flex min-h-[60px] items-center gap-3 px-1 py-2.5">
      <AssetLogo logoUrl={asset.logoUrl} kind={asset.kind} size="sm" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-medium text-fg">{asset.name}</span>
        <span className="block truncate text-sm text-fg-muted">
          {formatDate(e.date, "medium", locale)} · {formatUnits(e.units, locale)} × {formatPrice(e.perUnit, e.currency, locale)}
        </span>
      </span>
      <span className="money shrink-0 text-right text-[15px] font-semibold text-fg">
        {e.baseCents !== null ? formatMoney(e.baseCents, view.baseCurrency, { locale }) : <span title={t("Sin cambio de divisa", "No exchange rate")}>{formatPrice(e.units * e.perUnit, e.currency, locale)}</span>}
      </span>
    </li>
  );
}

function Unknown({ names }: { names: string[] }) {
  const { t, locale } = useI18n();
  if (names.length === 0) return null;
  const list = new Intl.ListFormat(locale, { type: "conjunction" }).format(names);
  return <Notice>{t(`Ahora mismo no podemos saber si pagan dividendos: ${list}. Vuelve a mirar dentro de un rato.`, `Right now we can’t tell whether these pay dividends: ${list}. Check again in a while.`)}</Notice>;
}
