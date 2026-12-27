import type { Metadata } from "next";
import { connectionsEnabled } from "@/features/connections/server/vault";
import { PortfolioScreen } from "@/features/investments/components/portfolio-screen";
import { getIncomeSummary } from "@/features/investments/dividends/service";
import { getPortfolioSafe } from "@/features/investments/service";
import { InvestorTools } from "@/features/investor/components/tools-card";
import { getPlanAccess } from "@/features/plans/access";
import { getI18n } from "@/server/i18n";
import { requireUser } from "@/server/session";
import { getUserSettings } from "@/server/settings";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("Inversiones", "Investments") };
}
/** Cotizaciones en frío y las Server Actions de alta (precio histórico, cambio, splits) pueden tardar. */
export const maxDuration = 30;

export default async function InvestmentsPage({ searchParams }: PageProps<"/app/inversiones">) {
  const user = await requireUser();
  const { t, lang } = await getI18n(); // fija también el idioma para los textos de los servicios
  const [{ baseCurrency }, access, sp] = await Promise.all([getUserSettings(user.id), getPlanAccess(user), searchParams]);
  const [portfolio, income] = await Promise.all([getPortfolioSafe(user.id, baseCurrency), getIncomeSummary(user.id, baseCurrency).catch(() => null)]);
  const nueva = Array.isArray(sp.nueva) ? sp.nueva[0] : sp.nueva;
  return <PortfolioScreen initial={portfolio} income={income} openAdd={nueva === "1"} connections={connectionsEnabled()} tools={access.plan === "investor" ? <InvestorTools t={t} lang={lang} /> : undefined} />;
}
