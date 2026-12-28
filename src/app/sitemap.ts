import type { MetadataRoute } from "next";
import { bankArticlesEs, bankIndex } from "@/components/marketing/banks";
import { CONSULTED } from "@/components/marketing/calculator-sources";
import { calculators } from "@/components/marketing/calculators";
import { comparisonIndex, comparisonsFor } from "@/components/marketing/comparisons";
import { FEATURES_UPDATED } from "@/components/marketing/features";
import { guides } from "@/components/marketing/guides";
import { taxGuidesFor } from "@/components/marketing/tax-guides";
import { FEATURE_PATHS } from "@/lib/public-features";
import { legal, routes, site } from "@/lib/site";

/** Última vez que cambió el contenido de la portada. Cámbiala al editarla, no en cada despliegue. */
const HOME_UPDATED = "2026-12-28";
/** Lo mismo para lo que se puede hacer en la demo. */
const DEMO_UPDATED = "2026-12-27";

/**
 * Todas las URL públicas e indexables. De la zona privada (/app), solo las pantallas que sin
 * sesión enseñan su resumen. Las de acceso (/login, /registro…) llevan `noindex` en su layout.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  const legalDate = new Date(`${legal.lastUpdated}T00:00:00Z`);
  const url = (path: string) => (path === routes.home ? `${site.url}/` : `${site.url}${path}`);
  const article = (page: { path: string; updated: string }, priority: number) => ({
    url: url(page.path),
    lastModified: new Date(page.updated),
    changeFrequency: "monthly" as const,
    priority,
  });

  return [
    { url: url(routes.home), lastModified: new Date(HOME_UPDATED), changeFrequency: "weekly", priority: 1 },
    { url: url(routes.demo), lastModified: new Date(DEMO_UPDATED), changeFrequency: "monthly", priority: 0.7 },
    ...guides.map((guide) => ({
      url: url(guide.path),
      lastModified: new Date(guide.updated),
      changeFrequency: "monthly" as const,
      priority: 0.8,
    })),
    ...FEATURE_PATHS.map((path) => article({ path, updated: FEATURES_UPDATED }, 0.7)),
    { url: url(routes.calculators.index), lastModified: new Date(CONSULTED), changeFrequency: "monthly", priority: 0.7 },
    ...calculators.map((page) => ({
      url: url(page.path),
      lastModified: new Date(page.updated),
      changeFrequency: "monthly" as const,
      priority: 0.8,
    })),
    article({ ...bankIndex.es, path: routes.banks }, 0.7),
    ...bankArticlesEs.map((page) => article(page, 0.6)),
    article({ ...comparisonIndex.es, path: routes.comparisons.index }, 0.6),
    ...comparisonsFor("es").map((page) => article(page, 0.7)),
    ...taxGuidesFor("es").map((page) => article(page, 0.8)),
    { url: url(routes.legal.privacy), lastModified: legalDate, changeFrequency: "yearly", priority: 0.4 },
    { url: url(routes.legal.terms), lastModified: legalDate, changeFrequency: "yearly", priority: 0.4 },
    { url: url(routes.legal.cookies), lastModified: legalDate, changeFrequency: "yearly", priority: 0.3 },
    { url: url(routes.legal.notice), lastModified: legalDate, changeFrequency: "yearly", priority: 0.3 },
    { url: url(routes.legal.deleteAccount), lastModified: legalDate, changeFrequency: "yearly", priority: 0.3 },
  ];
}
