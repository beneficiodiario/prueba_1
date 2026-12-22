import type { Metadata } from "next";
import { PortfolioScreen } from "@/features/investments/components/portfolio-screen";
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
  const portfolio = await getPortfolioSafe(user.id, baseCurrency);
  const nueva = Array.isArray(sp.nueva) ? sp.nueva[0] : sp.nueva;
  return <PortfolioScreen initial={portfolio} openAdd={nueva === "1"} tools={access.plan === "investor" ? <InvestorTools t={t} lang={lang} /> : undefined} />;
}
