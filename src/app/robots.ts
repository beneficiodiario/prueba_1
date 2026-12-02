import type { MetadataRoute } from "next";
import { AI_CRAWLERS, PRIVATE_PATHS } from "@/components/marketing/seo";
import { site } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
  const disallow = [...PRIVATE_PATHS];
  return {
    rules: [
      { userAgent: "*", allow: "/", disallow },
      { userAgent: [...AI_CRAWLERS], allow: ["/", "/llms.txt", "/llms-full.txt"], disallow },
    ],
    sitemap: `${site.url}/sitemap.xml`,
    host: site.url,
  };
}
