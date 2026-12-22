import type { Metadata } from "next";
import { PageHeader } from "@/components/ui";
import { canSeeTaxReport, requireInvestorPage } from "@/features/investor/access";
import { BENCHMARKS, DEFAULT_BENCHMARK } from "@/features/investor/benchmark";
import { AlertsPanel } from "@/features/investor/components/alerts-panel";
import { BenchmarkPanel } from "@/features/investor/components/benchmark-panel";
import { Notice } from "@/features/investor/components/bits";
import { DividendsPanel } from "@/features/investor/components/dividends-panel";
import { Model721Panel } from "@/features/investor/components/model721-panel";
import { RebalancePanel } from "@/features/investor/components/rebalance-panel";
import { TaxPanel } from "@/features/investor/components/tax-panel";
import { ToolNav } from "@/features/investor/components/tool-nav";
import { getAlertsView, getBenchmarkView, getDividendsView, getModel721View, getRebalanceView, getTaxReport } from "@/features/investor/server";
import { parseTool, type ToolId } from "@/features/investor/tools";
import { MarketDisclaimer } from "@/features/investments/components/bits";
import { plansOnSale, type PlanAccess } from "@/features/plans/access";
import { TAX_REPORT_CENTS } from "@/features/plans/prices";
import { FIRST_TAX_YEAR } from "@/features/plans/server";
import { todayISO } from "@/lib/dates";
import { routes } from "@/lib/site";
import { getI18n } from "@/server/i18n";
import { getUserSettings } from "@/server/settings";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("Herramientas de Investor", "Investor tools") };
}
/** Series de varios años y dividendos en frío pueden tardar. */
export const maxDuration = 30;

type Query = Record<string, string | string[] | undefined>;
const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

export default async function InvestorPage({ searchParams }: PageProps<"/app/inversor">) {
  const { user, access } = await requireInvestorPage();
  const { t } = await getI18n(); // fija también el idioma para los textos de los servicios
  const [{ baseCurrency }, query] = await Promise.all([getUserSettings(user.id), searchParams]);
  const tool = parseTool(one(query.ver));

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
      <PageHeader
        back={{ href: routes.investments, label: t("Inversiones", "Investments") }}
        title={t("Herramientas", "Tools")}
        subtitle={t("Para entender lo que ya tienes. Ninguna te dice qué comprar.", "To understand what you already hold. None of them tells you what to buy.")}
        className="pb-1"
      />
      <ToolNav active={tool} />
      <Tool tool={tool} userId={user.id} access={access} baseCurrency={baseCurrency} query={query} />
      <MarketDisclaimer />
    </div>
  );
}

async function Tool({ tool, userId, access, baseCurrency, query }: { tool: ToolId; userId: string; access: PlanAccess; baseCurrency: string; query: Query }) {
  switch (tool) {
    case "indice": {
      const benchmark = BENCHMARKS.find((b) => b.id === one(query.con)) ?? DEFAULT_BENCHMARK;
      const range = one(query.periodo) === "1Y" ? "1Y" : "MAX";
      return <BenchmarkPanel view={await getBenchmarkView(userId, baseCurrency, benchmark, range)} benchmarkId={benchmark.id} range={range} />;
    }
    case "dividendos":
      return <DividendsPanel view={await getDividendsView(userId, baseCurrency)} today={todayISO()} />;
    case "reparto":
      return <RebalancePanel view={await getRebalanceView(userId, baseCurrency)} />;
    case "alertas":
      return <AlertsPanel view={await getAlertsView(userId)} />;
    case "impuestos":
      return <Taxes userId={userId} access={access} query={query} />;
  }
}

async function Taxes({ userId, access, query }: { userId: string; access: PlanAccess; query: Query }) {
  const { t } = await getI18n();
  const today = todayISO();
  const current = Number(today.slice(0, 4));
  const asked = Number(one(query.ejercicio));
  // De enero a junio se declara el año anterior: es el que se suele buscar.
  const year = Number.isInteger(asked) && asked >= FIRST_TAX_YEAR && asked <= current ? asked : today.slice(5) <= "06-30" ? current - 1 : current;
  const [report, model721] = await Promise.all([getTaxReport(userId, year), getModel721View(userId)]);
  const paid = canSeeTaxReport(access, year);
  // Un año sin ventas se enseña siempre: no se vende un informe vacío.
  const view =
    paid || report.groups.length === 0
      ? ({ kind: "open", report } as const)
      : ({ kind: "locked", year, years: report.years, priceCents: TAX_REPORT_CENTS, forSale: plansOnSale() } as const);

  return (
    <div className="flex flex-col gap-8">
      {one(query.pago) === "ok" && !paid && (
        <Notice tone="neutral">{t("Pago recibido. El informe aparece en cuanto Stripe nos lo confirme: recarga en unos segundos.", "Payment received. The report appears as soon as Stripe confirms it: reload in a few seconds.")}</Notice>
      )}
      {one(query.pago) === "cancelado" && !paid && <Notice tone="neutral">{t("No se ha cobrado nada.", "Nothing was charged.")}</Notice>}
      <TaxPanel key={year} view={view} today={today} />
      <Model721Panel view={model721} />
    </div>
  );
}
