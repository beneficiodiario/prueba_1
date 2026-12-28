import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { JsonLd } from "@/components/legal/json-ld";
import { FeatureSummary } from "@/components/marketing/feature-summary";
import { featureAt, FEATURES_UPDATED, type Feature } from "@/components/marketing/features";
import { FinalCta } from "@/components/marketing/sections";
import { breadcrumbJsonLd, guideJsonLd, organizationJsonLd } from "@/components/marketing/structured-data";
import type { Lang } from "@/lib/i18n";
import { featureImage, isFeaturePath } from "@/lib/public-features";
import { routes } from "@/lib/site";
import { socialMeta } from "@/lib/social-meta";
import { getI18n } from "@/server/i18n";

/**
 * Resumen público de una pantalla de la aplicación. Se ve en la dirección de esa pantalla (`/app/…`) cuando se abre
 * sin sesión: lo decide `src/proxy.ts`, y entrar aquí por `/funciones/…` lleva a ella.
 */
interface Props {
  params: Promise<{ funcion: string[] }>;
}

async function findFeature(params: Props["params"], lang: Lang): Promise<Feature | undefined> {
  const path = `${routes.app}/${(await params).funcion.join("/")}`;
  return isFeaturePath(path) ? featureAt(path, lang) : undefined;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang } = await getI18n();
  const feature = await findFeature(params, lang);
  if (!feature) return {};
  const { title, description, path, heading } = feature;
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: path, languages: { es: path, en: path, "x-default": path } },
    ...socialMeta({ title, description, path, lang, image: { url: featureImage(path, lang), alt: heading } }),
  };
}

export default async function FeaturePage({ params }: Props) {
  const { t, lang } = await getI18n();
  const feature = await findFeature(params, lang);
  if (!feature) notFound();
  return (
    <>
      <JsonLd
        data={[
          guideJsonLd({ ...feature, updated: FEATURES_UPDATED }, lang),
          organizationJsonLd(lang),
          breadcrumbJsonLd([
            { name: t("Inicio", "Home"), path: routes.home },
            { name: feature.label, path: feature.path },
          ]),
        ]}
      />
      <FeatureSummary feature={feature} lang={lang} />
      <FinalCta lang={lang} next={feature.path} />
    </>
  );
}
