import type { Metadata } from "next";
import { JsonLd } from "@/components/legal/json-ld";
import { landingContent } from "@/components/marketing/content-i18n";
import { AllFeatures } from "@/components/marketing/all-features";
import { Hero } from "@/components/marketing/hero";
import { Faq, Features, FinalCta, HowItWorks, Pricing, PrivacySection } from "@/components/marketing/sections";
import {
  faqJsonLd,
  organizationJsonLd,
  softwareApplicationJsonLd,
  websiteJsonLd,
} from "@/components/marketing/structured-data";
import { site } from "@/lib/site";
import { socialMeta } from "@/lib/social-meta";
import { getI18n } from "@/server/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t, lang } = await getI18n();
  const title = t(
    `${site.name} · Control de gastos e inversiones con escáner de tickets`,
    `${site.name} · Expense and investment tracker with receipt scanner`,
  );
  const description = t(
    "Apunta gastos escaneando el ticket, sigue el valor de tus criptomonedas, acciones y ETF y consulta tus wallets en solo lectura. Gratis y sin rastreadores de terceros.",
    "Log expenses by scanning the receipt, follow the value of your crypto, shares and ETFs, and check your wallets in read-only mode. Free, with no third-party trackers.",
  );
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: "/" },
    ...socialMeta({ title, description, path: "/", lang }),
  };
}

export default async function HomePage() {
  const { lang } = await getI18n();
  return (
    <>
      <JsonLd
        data={[
          websiteJsonLd(lang),
          organizationJsonLd(lang),
          softwareApplicationJsonLd(lang),
          faqJsonLd(landingContent(lang).faq),
        ]}
      />
      <Hero lang={lang} />
      <Features lang={lang} />
      <AllFeatures lang={lang} />
      <HowItWorks lang={lang} />
      <Pricing lang={lang} />
      <PrivacySection lang={lang} />
      <Faq lang={lang} />
      <FinalCta lang={lang} />
    </>
  );
}
