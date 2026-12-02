import type { MetadataRoute } from "next";
import { legal, routes, site } from "@/lib/site";

/**
 * Todas las URL públicas e indexables. Ni la zona privada (/app) ni las pantallas
 * de acceso (/login, /registro…), que llevan `noindex` en su layout.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  const legalDate = new Date(`${legal.lastUpdated}T00:00:00Z`);
  const now = new Date();
  const url = (path: string) => (path === routes.home ? `${site.url}/` : `${site.url}${path}`);

  return [
    { url: url(routes.home), lastModified: now, changeFrequency: "weekly", priority: 1 },
    { url: url(routes.legal.privacy), lastModified: legalDate, changeFrequency: "yearly", priority: 0.4 },
    { url: url(routes.legal.terms), lastModified: legalDate, changeFrequency: "yearly", priority: 0.4 },
    { url: url(routes.legal.cookies), lastModified: legalDate, changeFrequency: "yearly", priority: 0.3 },
    { url: url(routes.legal.notice), lastModified: legalDate, changeFrequency: "yearly", priority: 0.3 },
  ];
}
