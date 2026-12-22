import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader, buttonClasses } from "@/components/ui";
import { Notice } from "@/features/investor/components/bits";
import { getPlanAccess, plansOnSale, type PlanAccess } from "@/features/plans/access";
import { BuyPlanButton } from "@/features/plans/components/buy-plan-button";
import { PlanCards } from "@/features/plans/components/plan-cards";
import { TaxReportList } from "@/features/plans/components/tax-report-list";
import { canRenew } from "@/features/plans/server";
import { formatDate } from "@/lib/dates";
import { LOCALES, type Lang, type Translate } from "@/lib/i18n";
import { routes } from "@/lib/site";
import { getI18n } from "@/server/i18n";
import { requireUser } from "@/server/session";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("Planes", "Plans") };
}

export default async function PlanPage({ searchParams }: PageProps<"/app/plan">) {
  const { t, lang } = await getI18n();
  const user = await requireUser();
  const [access, { pago, desde }] = await Promise.all([getPlanAccess(user), searchParams]);
  const onSale = plansOnSale();
  const investor = access.plan === "investor";
  const openTools = (
    <Link href={routes.investor} className={buttonClasses({ size: "lg", fullWidth: true, variant: "secondary" })}>
      {t("Abrir las herramientas", "Open the tools")}
    </Link>
  );

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-5">
      <PageHeader back={desde === "perfil" ? { href: routes.profile, label: t("Mi perfil", "My profile") } : { href: routes.settings, label: t("Ajustes", "Settings") }} title={t("Planes", "Plans")} subtitle={subtitle(access, t, lang)} className="pb-1" />
      {pago === "ok" &&
        (access.source === "paid" ? (
          <Notice tone="success">{t("Pago recibido. Ya tienes Investor.", "Payment received. You now have Investor.")}</Notice>
        ) : (
          <Notice tone="neutral">{t("Pago recibido. Tu plan cambia en cuanto Stripe nos lo confirme: recarga en unos segundos.", "Payment received. Your plan changes as soon as Stripe confirms it: reload in a few seconds.")}</Notice>
        ))}
      {pago === "cancelado" && <Notice tone="neutral">{t("No se ha cobrado nada.", "Nothing was charged.")}</Notice>}
      <PlanCards
        lang={lang}
        heading="h2"
        onSale={onSale}
        showInvestor={onSale || investor}
        current={access.plan}
        actions={{
          investor:
            onSale && canRenew(access.until) ? (
              <div className="flex flex-col gap-3">
                <BuyPlanButton label={access.source === "paid" ? t("Renovar otros 12 meses", "Renew for 12 more months") : t("Comprar 12 meses", "Buy 12 months")} />
                {investor && openTools}
              </div>
            ) : investor ? (
              openTools
            ) : undefined,
        }}
      />
      {!investor && access.taxYears.length > 0 && <TaxReportList years={[...access.taxYears].sort((a, b) => b - a)} />}
      {onSale && (
        <p className="px-1 text-[13px] leading-relaxed text-fg-subtle">
          {t("Pagas en la página de Stripe; no guardamos tu tarjeta. Las condiciones están en los", "You pay on Stripe’s page; we don’t store your card. The conditions are in the")}{" "}
          <Link href={routes.legal.terms} className="font-medium text-brand-fg underline underline-offset-2">
            {t("términos de uso", "terms of use")}
          </Link>
          .
        </p>
      )}
    </div>
  );
}

function subtitle({ source, until }: PlanAccess, t: Translate, lang: Lang): string {
  if (source === "paid" && until) {
    const day = formatDate(until, "long", LOCALES[lang]);
    return t(`Tienes Investor hasta el ${day}.`, `You have Investor until ${day}.`);
  }
  if (source === "preview") return t("Tienes Investor antes de que salga a la venta.", "You have Investor before it goes on sale.");
  return t("Tienes el plan gratis.", "You’re on the free plan.");
}
