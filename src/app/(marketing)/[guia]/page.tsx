import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { JsonLd } from "@/components/legal/json-ld";
import { GuideArticle } from "@/components/marketing/guide-article";
import { findGuide, guides } from "@/components/marketing/guides";
import { FinalCta } from "@/components/marketing/sections";
import { breadcrumbJsonLd, faqJsonLd, guideJsonLd, organizationJsonLd } from "@/components/marketing/structured-data";
import { routes } from "@/lib/site";
import { socialMeta } from "@/lib/social-meta";

/** Páginas que explican cada función. Estáticas: cualquier otra dirección da la 404 de siempre. */
export const dynamicParams = false;
export const dynamic = "force-static";

export function generateStaticParams() {
  return guides.map((guide) => ({ guia: guide.path.slice(1) }));
}

interface Props {
  params: Promise<{ guia: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const guide = findGuide((await params).guia);
  if (!guide) return {};
  const { title, description, path } = guide;
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: path },
    ...socialMeta({ title, description, path, type: "article" }),
  };
}

export default async function GuidePage({ params }: Props) {
  const guide = findGuide((await params).guia);
  if (!guide) notFound();
  return (
    <>
      <JsonLd
        data={[
          guideJsonLd(guide),
          organizationJsonLd(),
          breadcrumbJsonLd([
            { name: "Inicio", path: routes.home },
            { name: guide.label, path: guide.path },
          ]),
          faqJsonLd(guide.faq),
        ]}
      />
      <GuideArticle guide={guide} />
      <FinalCta />
    </>
  );
}
