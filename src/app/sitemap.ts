import type { MetadataRoute } from "next";
import { CONSULTED } from "@/components/marketing/calculator-sources";
import { calculators } from "@/components/marketing/calculators";
import { guides } from "@/components/marketing/guides";
import { legal, routes, site } from "@/lib/site";

/** Última vez que cambió el contenido de la portada. Cámbiala al editarla, no en cada despliegue. */
const HOME_UPDATED = "2026-12-22";
/** Lo mismo para lo que se puede hacer en la demo. */
const DEMO_UPDATED = "2026-12-27";

/**
 * Todas las URL públicas e indexables. Ni la zona privada (/app) ni las pantallas
 * de acceso (/login, /registro…), que llevan `noindex` en su layout.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  const legalDate = new Date(`${legal.lastUpdated}T00:00:00Z`);
  const url = (path: string) => (path === routes.home ? `${site.url}/` : `${site.url}${path}`);

  return [
    { url: url(routes.home), lastModified: new Date(HOME_UPDATED), changeFrequency: "weekly", priority: 1 },
    { url: url(routes.demo), lastModified: new Date(DEMO_UPDATED), changeFrequency: "monthly", priority: 0.7 },
    ...guides.map((guide) => ({
      url: url(guide.path),
      lastModified: new Date(guide.updated),
      changeFrequency: "monthly" as const,
      priority: 0.8,
    })),
    { url: url(routes.calculators.index), lastModified: new Date(CONSULTED), changeFrequency: "monthly", priority: 0.7 },
    ...calculators.map((page) => ({
      url: url(page.path),
      lastModified: new Date(page.updated),
      changeFrequency: "monthly" as const,
      priority: 0.8,
    })),
    { url: url(routes.legal.privacy), lastModified: legalDate, changeFrequency: "yearly", priority: 0.4 },
    { url: url(routes.legal.terms), lastModified: legalDate, changeFrequency: "yearly", priority: 0.4 },
    { url: url(routes.legal.cookies), lastModified: legalDate, changeFrequency: "yearly", priority: 0.3 },
    { url: url(routes.legal.notice), lastModified: legalDate, changeFrequency: "yearly", priority: 0.3 },
    { url: url(routes.legal.deleteAccount), lastModified: legalDate, changeFrequency: "yearly", priority: 0.3 },
  ];
}
