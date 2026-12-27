import type { Metadata } from "next";
import { ArrowRight, ChevronRight } from "lucide-react";
import { JsonLd } from "@/components/legal/json-ld";
import { calculatorMetadata } from "@/components/marketing/calculator-article";
import { CONSULTED } from "@/components/marketing/calculator-sources";
import { calculatorIndex, calculatorsFor } from "@/components/marketing/calculators";
import { ReferralLink } from "@/components/marketing/referral-link";
import { breadcrumbJsonLd, calculatorIndexJsonLd, organizationJsonLd } from "@/components/marketing/structured-data";
import { routes } from "@/lib/site";
import { getI18n } from "@/server/i18n";

const PATH = routes.calculators.index;

export async function generateMetadata(): Promise<Metadata> {
  const { lang } = await getI18n();
  return calculatorMetadata(calculatorIndex[lang], PATH, lang);
}

/** Índice de las calculadoras públicas. */
export default async function CalculatorsPage() {
  const { t, lang } = await getI18n();
  const index = calculatorIndex[lang];
  const pages = calculatorsFor(lang);
  const home = t("Inicio", "Home");
  return (
    <div className="mx-auto w-full max-w-6xl px-4 pt-10 pb-20 sm:px-6 sm:pt-14 lg:px-8">
      <JsonLd
        data={[
          calculatorIndexJsonLd(index, pages, CONSULTED, lang),
          organizationJsonLd(lang),
          breadcrumbJsonLd([
            { name: home, path: routes.home },
            { name: index.label, path: PATH },
          ]),
        ]}
      />
      <nav aria-label={t("Ruta de navegación", "Breadcrumb")} className="flex items-center gap-1.5 text-sm text-fg-muted">
        <ReferralLink href={routes.home} className="inline-flex min-h-11 items-center hover:text-brand-fg">
          {home}
        </ReferralLink>
        <ChevronRight aria-hidden className="size-4" />
        <span aria-current="page">{index.label}</span>
      </nav>
      <h1 className="mt-4 max-w-3xl font-display text-[36px] leading-[1.05] font-extrabold tracking-[-0.035em] text-balance text-fg sm:text-5xl">{index.heading}</h1>
      <p className="mt-5 max-w-2xl text-lg leading-relaxed text-fg-muted sm:text-xl">{index.intro}</p>
      <ul className="mt-10 divide-y divide-line border-y border-line">
        {pages.map((page) => (
          <li key={page.path}>
            <ReferralLink href={page.path} className="group flex items-center justify-between gap-6 rounded-field py-6">
              <span className="min-w-0">
                <span className="block font-display text-xl font-bold tracking-tight text-fg transition-colors duration-200 group-hover:text-brand-fg sm:text-2xl">{page.label}</span>
                <span className="mt-1.5 block max-w-3xl text-[17px] leading-relaxed text-fg-muted">{page.summary}</span>
              </span>
              <ArrowRight aria-hidden className="size-5 shrink-0 text-fg-subtle transition-transform duration-200 ease-out-quart group-hover:translate-x-1" />
            </ReferralLink>
          </li>
        ))}
      </ul>
    </div>
  );
}
