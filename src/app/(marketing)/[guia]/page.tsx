import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { JsonLd } from "@/components/legal/json-ld";
import { GuideArticle } from "@/components/marketing/guide-article";
import { findGuide } from "@/components/marketing/guides";
import { GuideUnit } from "@/components/marketing/guide-unit";
import { FinalCta } from "@/components/marketing/sections";
import { breadcrumbJsonLd, faqJsonLd, guideJsonLd, organizationJsonLd } from "@/components/marketing/structured-data";
import { ADS_NONCE_HEADER, adSlot } from "@/lib/ads";
import { routes } from "@/lib/site";
import { socialMeta } from "@/lib/social-meta";
import { getI18n } from "@/server/i18n";

/** Páginas que explican cada función, en el idioma de quien entra. Cualquier otra dirección da la 404 de siempre. */
interface Props {
  params: Promise<{ guia: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang } = await getI18n();
  const guide = findGuide((await params).guia, lang);
  if (!guide) return {};
  const { title, description, path } = guide;
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: path },
    ...socialMeta({ title, description, path, type: "article", lang }),
  };
}

export default async function GuidePage({ params }: Props) {
  const { t, lang } = await getI18n();
  const guide = findGuide((await params).guia, lang);
  if (!guide) notFound();
  const slot = adSlot();
  const nonce = slot && (await headers()).get(ADS_NONCE_HEADER);
  return (
    <>
      <JsonLd
        data={[
          guideJsonLd(guide, lang),
          organizationJsonLd(lang),
          breadcrumbJsonLd([
            { name: t("Inicio", "Home"), path: routes.home },
            { name: guide.label, path: guide.path },
          ]),
          faqJsonLd(guide.faq),
        ]}
      />
      <GuideArticle guide={guide} lang={lang} unit={slot && nonce ? <GuideUnit slot={slot} nonce={nonce} /> : null} />
      <FinalCta lang={lang} />
    </>
  );
}
