"use client";

import { useMemo, useState, type ReactNode } from "react";
import Link from "@/components/host/link";
import { useAllows } from "@/components/host/host";
import { useRouter } from "@/components/host/navigation";
import { motion } from "motion/react";
import { Cable, FileUp, Plus, Sprout } from "lucide-react";
import { useReducedMotion } from "@/components/motion";
import { DonutChart, Sparkline, colorAt } from "@/components/charts";
import { useI18n } from "@/components/i18n/provider";
import { AnimatedNumber, Button, Card, CardHeader, CardTitle, Delta, EmptyState, IconTile, ListGroup, ListRow, Money, PageHeader, SegmentedControl } from "@/components/ui";
import { BROKER_IMPORT_PATH } from "@/features/connections/paths";
import { cn } from "@/lib/cn";
import { todayISO } from "@/lib/dates";
import type { Translate } from "@/lib/i18n";
import { formatMoney, formatPercent, formatPrice, formatUnits } from "@/lib/money";
import { routes } from "@/lib/site";
import type { AssetKind } from "@/lib/db/schema/investments";
import { addOperationAction } from "../actions";
import { IncomeCard, type IncomeSummary } from "../dividends/components/income-section";
import { positionText } from "../product-text";
import { kindLabel, type Portfolio, type PositionView } from "../types";
import { AddInvestmentSheet } from "./add-investment-sheet";
import { AssetLogo, LiveIndicator, MarketDisclaimer, PnlPill } from "./bits";
import { usePortfolio } from "./data";
import { ValueChart } from "./value-chart";

type SortKey = "value" | "pnl" | "name";
const sortOptions = (t: Translate): { value: SortKey; label: string }[] => [
  { value: "value", label: t("Valor", "Value") },
  { value: "pnl", label: t("Rentabilidad", "Return") },
  { value: "name", label: t("Nombre", "Name") },
];

/** `connections`: si se puede conectar con brókers. `tools`: accesos a las herramientas de Investor. Los pinta el servidor, para que nadie más los descargue. */
export function PortfolioScreen({ initial, income, openAdd, connections, tools }: { initial: Portfolio; income: IncomeSummary | null; openAdd: boolean; connections: boolean; tools?: ReactNode }) {
  const { t } = useI18n();
  const router = useRouter();
  const { data, isValidating, mutate } = usePortfolio(initial);
  const p = data ?? initial;
  const allows = useAllows();
  const [sheetOpen, setSheetOpen] = useState(openAdd);
  const [prevOpenAdd, setPrevOpenAdd] = useState(openAdd);
  // `?nueva=1` puede llegar estando ya en la pantalla (navegación de cliente).
  if (openAdd !== prevOpenAdd) {
    setPrevOpenAdd(openAdd);
    if (openAdd) setSheetOpen(true);
  }

  const openSheet = () => {
    if (allows(addOperationAction)) setSheetOpen(true);
  };

  const closeSheet = () => {
    setSheetOpen(false);
    if (openAdd) router.replace(routes.investments, { scroll: false });
  };

  const onSaved = async () => {
    closeSheet();
    await mutate();
    router.refresh();
  };

  const base = p.baseCurrency;
  const empty = p.positions.length === 0;

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-5">
      <PageHeader
        title={t("Inversiones", "Investments")}
        subtitle={empty ? undefined : <LiveIndicator asOf={p.asOf} stale={p.stale} validating={isValidating} />}
        actions={
          empty ? undefined : (
            <Button onClick={openSheet} leftIcon={<Plus />} className="max-sm:hidden">
              {t("Añadir inversión", "Add investment")}
            </Button>
          )
        }
        className="pb-1"
      />
      {tools}

      {empty ? (
        <Card padding="lg" radius="blob" className="overflow-hidden">
          <EmptyState
            icon={<Sprout />}
            title={t("Sigue tus inversiones en vivo", "Track your investments live")}
            description={t(
              "Dinos cuánto pusiste y cuándo, y te enseñamos lo que vale hoy: cripto, acciones, ETF o lo que quieras.",
              "Tell us how much you put in and when, and we’ll show you what it’s worth today: crypto, stocks, ETFs or anything else.",
            )}
            action={
              <Button size="lg" onClick={openSheet} leftIcon={<Plus />}>
                {t("Añadir inversión", "Add investment")}
              </Button>
            }
          />
        </Card>
      ) : (
        <>
          <HeroCard portfolio={p} incomeCents={income?.totalNetCents ?? 0} />
          {income && <IncomeCard summary={income} currency={initial.baseCurrency} />}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
            <PositionsCard positions={p.positions} base={base} />
            <AllocationCard portfolio={p} />
          </div>
          <Button size="lg" fullWidth onClick={openSheet} leftIcon={<Plus />} className="sm:hidden">
            {t("Añadir inversión", "Add investment")}
          </Button>
        </>
      )}

      <BrokerLinks connections={connections} />

      <MarketDisclaimer />

      <AddInvestmentSheet open={sheetOpen} onClose={closeSheet} baseCurrency={base} onSaved={onSaved} />
    </div>
  );
}

/** Traer las operaciones en vez de escribirlas. */
function BrokerLinks({ connections }: { connections: boolean }) {
  const { t } = useI18n();
  return (
    <ListGroup label={t("Traer tus operaciones", "Bring in your transactions")}>
      {connections && (
        <ListRow
          href={routes.connections}
          leading={<IconTile icon={<Cable />} size="sm" />}
          title={t("Conectar brókers y exchanges", "Connect brokers and exchanges")}
          subtitle={t("Solo lectura, y se actualiza cada día", "Read-only, and updated every day")}
          chevron
        />
      )}
      <ListRow
        href={BROKER_IMPORT_PATH}
        leading={<IconTile icon={<FileUp />} size="sm" />}
        title={t("Importar un archivo de tu bróker", "Import a file from your broker")}
        subtitle={t("El historial que descargas en CSV o Excel", "The history you download as CSV or Excel")}
        chevron
      />
    </ListGroup>
  );
}

function HeroCard({ portfolio: p, incomeCents }: { portfolio: Portfolio; incomeCents: number }) {
  const { t, locale } = useI18n();
  const base = p.baseCurrency;
  const totals = p.totals;
  return (
    <Card variant="glass" radius="blob" padding="none" className="overflow-hidden">
      <div aria-hidden className="pointer-events-none absolute -right-24 -top-28 size-72 rounded-full bg-brand-500/18 blur-3xl" />
      <div className="relative flex flex-col gap-4 p-5 sm:p-7">
        <div>
          <p className="text-sm font-medium text-fg-muted">{t("Valor de tu cartera", "Your portfolio’s value")}</p>
          <AnimatedNumber
            value={totals.valueCents}
            format={(n) => formatMoney(Math.round(n), base, { locale })}
            className="mt-1 block text-[44px] font-extrabold leading-none tracking-[-0.04em] text-fg sm:text-[56px]"
          />
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
            <span className="inline-flex items-center gap-2">
              <Delta ratio={totals.pnlRatio} />
              <Money cents={totals.pnlCents} currency={base} signed colored className="font-semibold" />
              <span className="text-fg-muted">{t("en total", "in total")}</span>
            </span>
            {totals.dayChangeCents !== null && (
              <span className="inline-flex items-center gap-1.5">
                <Money cents={totals.dayChangeCents} currency={base} signed colored className="font-semibold" />
                <span className="text-fg-muted">{t("hoy", "today")}</span>
              </span>
            )}
          </div>
          <p className="mt-2 text-[13px] text-fg-subtle">
            {t("Has invertido", "You’ve invested")} {formatMoney(totals.investedCents, base, { locale })}
            {totals.realizedCents !== 0
              ? t(
                  ` · ventas: ${formatMoney(totals.realizedCents, base, { signed: true, locale })} realizados`,
                  ` · sales: ${formatMoney(totals.realizedCents, base, { signed: true, locale })} realised`,
                )
              : ""}
            {incomeCents > 0
              ? t(` · cobros: ${formatMoney(incomeCents, base, { signed: true, locale })} netos`, ` · payments: ${formatMoney(incomeCents, base, { signed: true, locale })} net`)
              : ""}
          </p>
        </div>
        <ValueChart baseCurrency={base} liveValueCents={totals.valueCents} height={190} />
      </div>
    </Card>
  );
}

function sortPositions(list: PositionView[], key: SortKey, locale: string): PositionView[] {
  const open = list.filter((p) => p.units !== 0);
  const closed = list.filter((p) => p.units === 0);
  const cmp: Record<SortKey, (a: PositionView, b: PositionView) => number> = {
    value: (a, b) => b.valueCents - a.valueCents,
    pnl: (a, b) => (b.pnlRatio ?? -Infinity) - (a.pnlRatio ?? -Infinity),
    name: (a, b) => a.name.localeCompare(b.name, locale),
  };
  return [...open.sort(cmp[key]), ...closed.sort(cmp.name)];
}

function PositionsCard({ positions, base }: { positions: PositionView[]; base: string }) {
  const { t, locale } = useI18n();
  const [sort, setSort] = useState<SortKey>("value");
  const reduced = useReducedMotion();
  const sorted = useMemo(() => sortPositions(positions, sort, locale), [positions, sort, locale]);
  return (
    <section aria-labelledby="positions-title" className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3 px-1">
        <h2 id="positions-title" className="font-display text-xl font-bold tracking-tight text-fg">
          {t("Tus posiciones", "Your holdings")}
        </h2>
        <SegmentedControl options={sortOptions(t)} value={sort} onChange={setSort} size="sm" ariaLabel={t("Ordenar posiciones", "Sort holdings")} />
      </div>
      <ul className="divide-y divide-line/80 overflow-hidden rounded-card border border-line bg-surface shadow-e1">
        {sorted.map((pos, i) => (
          <motion.li
            key={pos.assetId}
            layout={!reduced}
            initial={reduced ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, delay: reduced ? 0 : Math.min(i, 8) * 0.03, ease: [0.16, 1, 0.3, 1] }}
          >
            <PositionRow pos={pos} base={base} />
          </motion.li>
        ))}
      </ul>
    </section>
  );
}

function PositionRow({ pos, base }: { pos: PositionView; base: string }) {
  const { t, locale } = useI18n();
  const closed = pos.units === 0;
  const manual = pos.provider === "manual";
  return (
    <Link
      href={`${routes.investments}/${pos.assetId}`}
      className={cn(
        "flex min-h-[72px] items-center gap-3 px-4 py-3 transition-[background-color,transform] duration-200 ease-out-quart hover:bg-surface-sunken/70 active:scale-[0.99] focus-visible:-outline-offset-2",
        closed && "opacity-70",
      )}
    >
      <AssetLogo logoUrl={pos.logoUrl} kind={pos.kind} />
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-2">
          <span className="truncate text-[15px] font-medium text-fg">{pos.name}</span>
          {!manual && pos.symbol && <span className="shrink-0 font-mono text-xs text-fg-subtle">{pos.symbol}</span>}
        </span>
        <span className="mt-0.5 block truncate text-sm text-fg-muted">
          {closed
            ? pos.opsCount > 0
              ? t("Posición cerrada", "Closed position")
              : t("Solo cobros", "Payments only")
            : manual || pos.details
              ? positionText(pos, todayISO(), locale, t)
              : `${formatUnits(pos.units, locale)} · ${pos.price !== null ? formatPrice(pos.price, pos.quoteCurrency, locale) : t("sin precio", "no price")}`}
        </span>
      </span>
      {pos.sparkline.length > 1 && (
        <Sparkline data={pos.sparkline} trend width={64} height={28} className="shrink-0 max-[400px]:hidden" />
      )}
      <span className="flex shrink-0 flex-col items-end gap-1">
        <Money cents={pos.valueCents} currency={base} className="text-[15px] font-bold text-fg" />
        {closed ? (
          <span className="text-xs text-fg-muted">
            {formatMoney(pos.realizedCents, base, { signed: true, locale })} {t("realizado", "realised")}
          </span>
        ) : (
          <PnlPill cents={pos.pnlCents} ratio={pos.pnlRatio} currency={base} />
        )}
      </span>
    </Link>
  );
}

function AllocationCard({ portfolio: p }: { portfolio: Portfolio }) {
  const { t, lang, locale } = useI18n();
  const [by, setBy] = useState<"asset" | "kind">("asset");
  const [selected, setSelected] = useState<string | null>(null);
  // El tipo se traduce aquí por su id: así cambia al momento con el idioma.
  const slices = by === "asset" ? p.byAsset : p.byKind.map((s) => ({ ...s, label: kindLabel(s.id as AssetKind, lang) }));
  const top = slices.slice(0, 7);
  const rest = slices.slice(7);
  const shown = rest.length
    ? [...top, { id: "__rest", label: t("Otros", "Other"), valueCents: rest.reduce((s, r) => s + r.valueCents, 0), ratio: rest.reduce((s, r) => s + r.ratio, 0) }]
    : top;
  const segments = shown.map((s, i) => ({ id: s.id, label: s.label, value: s.valueCents, color: colorAt(i) }));
  const active = shown.find((s) => s.id === selected) ?? null;

  if (shown.length === 0) return null;
  return (
    <Card as="section" aria-labelledby="alloc-title" className="h-fit">
      <CardHeader>
        <CardTitle id="alloc-title">{t("Reparto", "Allocation")}</CardTitle>
      </CardHeader>
      <SegmentedControl
        options={[
          { value: "asset", label: t("Por activo", "By asset") },
          { value: "kind", label: t("Por tipo", "By type") },
        ]}
        value={by}
        onChange={(v) => {
          setBy(v);
          setSelected(null);
        }}
        size="sm"
        fullWidth
        ariaLabel={t("Agrupar reparto", "Group allocation")}
      />
      <div className="mt-5 flex justify-center">
        <DonutChart
          segments={segments}
          size={196}
          thickness={22}
          selectedId={selected}
          onSelect={setSelected}
          formatValue={(n) => formatMoney(n, p.baseCurrency, { locale })}
          ariaLabel={t("Reparto de la cartera", "Portfolio allocation")}
          centerLabel={
            <span className="flex flex-col items-center px-6 text-center">
              <span className="max-w-[120px] truncate text-xs text-fg-muted">{active ? active.label : "Total"}</span>
              <span className="money text-lg font-bold text-fg">
                {active ? formatPercent(active.ratio, { signed: false, digits: 1, locale }) : formatMoney(p.totals.valueCents, p.baseCurrency, { compact: true, locale })}
              </span>
            </span>
          }
        />
      </div>
      <ul className="mt-5 flex flex-col gap-2">
        {shown.map((s, i) => (
          <li key={s.id} className="flex items-center gap-2.5 text-sm">
            <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ background: colorAt(i) }} />
            <span className="min-w-0 flex-1 truncate text-fg">{s.label}</span>
            <span className="money shrink-0 text-fg-muted">{formatPercent(s.ratio, { signed: false, digits: 1, locale })}</span>
          </li>
        ))}
      </ul>
      {p.positions.some((pos) => pos.valueCents < 0) && (
        <p className="mt-4 text-xs leading-relaxed text-fg-subtle">
          {t("Las opciones vendidas restan del total, pero no salen en el reparto.", "Options you’ve sold are taken off the total but aren’t part of the allocation.")}
        </p>
      )}
    </Card>
  );
}
