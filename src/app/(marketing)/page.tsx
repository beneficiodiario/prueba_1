import type { Metadata } from "next";
import { JsonLd } from "@/components/legal/json-ld";
import { faq } from "@/components/marketing/content";
import { Hero } from "@/components/marketing/hero";
import { Faq, Features, FinalCta, HowItWorks, PrivacySection } from "@/components/marketing/sections";
import {
  faqJsonLd,
  organizationJsonLd,
  softwareApplicationJsonLd,
  websiteJsonLd,
} from "@/components/marketing/structured-data";
import { site } from "@/lib/site";

const title = `${site.name} · Control de gastos e inversiones con escáner de tickets`;
const description =
  "Apunta gastos escaneando el ticket, sigue el valor de tus criptomonedas, acciones y ETF y consulta tus wallets en solo lectura. Gratis, sin anuncios y sin rastreadores.";

export const metadata: Metadata = {
  title: { absolute: title },
  description,
  alternates: { canonical: "/" },
  openGraph: { title, description, url: "/", type: "website", siteName: site.name, locale: "es_ES" },
  twitter: { title, description },
};

/** Página estática: no lee cookies ni sesión en el servidor. */
export const dynamic = "force-static";

export default function HomePage() {
  return (
    <>
      <JsonLd data={[websiteJsonLd(), organizationJsonLd(), softwareApplicationJsonLd(), faqJsonLd(faq)]} />
      <Hero />
      <Features />
      <HowItWorks />
      <PrivacySection />
      <Faq />
      <FinalCta />
    </>
  );
}
