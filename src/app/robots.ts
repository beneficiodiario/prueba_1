import type { MetadataRoute } from "next";
import { AI_CRAWLERS, PRIVATE_PATHS } from "@/components/marketing/seo";
import { FEATURE_PATHS } from "@/lib/public-features";
import { site } from "@/lib/site";

/** La zona privada está bloqueada, menos las pantallas que sin sesión enseñan su resumen: la regla más larga manda. */
export default function robots(): MetadataRoute.Robots {
  const allow = ["/", ...FEATURE_PATHS];
  const disallow = [...PRIVATE_PATHS];
  return {
    rules: [
      { userAgent: "*", allow, disallow },
      { userAgent: [...AI_CRAWLERS], allow: [...allow, "/llms.txt", "/llms-full.txt"], disallow },
    ],
    sitemap: `${site.url}/sitemap.xml`,
    host: site.url,
  };
}
