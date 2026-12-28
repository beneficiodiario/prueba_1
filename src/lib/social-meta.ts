import type { Metadata } from "next";
import type { Lang } from "@/lib/i18n";
import { site, siteText, social } from "@/lib/site";

const IMAGE_SIZE = { width: 1200, height: 630 } as const;

/** Imagen general para compartir (generada por `src/app/opengraph-image.tsx`). */
const generalAlt = (lang: Lang) => `${site.name}, ${lang === "en" ? "an app by BeneficioDiario" : "una app de BeneficioDiario"}: ${siteText(lang).tagline}`;

/**
 * Etiquetas de Open Graph y X de una página. Cuando una página define `openGraph` o `twitter`,
 * Next sustituye el bloque entero del diseño raíz (imagen incluida): por eso se declaran aquí
 * completos, y todas las páginas que se comparten usan esta función. `image`: la de esa página, si tiene una propia.
 */
export function socialMeta(page: {
  title: string;
  description: string;
  path: string;
  type?: "website" | "article";
  lang?: Lang;
  image?: { url: string; alt: string };
}): Pick<Metadata, "openGraph" | "twitter"> {
  const { title, description, path, type = "website", lang = "es", image } = page;
  const images = (generalUrl: string) => [{ url: image?.url ?? generalUrl, alt: image?.alt ?? generalAlt(lang), ...IMAGE_SIZE }];
  return {
    openGraph: {
      title,
      description,
      url: path,
      type,
      siteName: site.name,
      locale: lang === "en" ? "en_GB" : "es_ES",
      images: images("/opengraph-image"),
    },
    twitter: {
      card: "summary_large_image",
      site: social.xHandle,
      creator: social.xHandle,
      title,
      description,
      images: images("/twitter-image"),
    },
  };
}
