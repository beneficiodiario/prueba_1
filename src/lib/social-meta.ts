import type { Metadata } from "next";
import type { Lang } from "@/lib/i18n";
import { site, siteText, social } from "@/lib/site";

/** Imagen para compartir (generada por `src/app/opengraph-image.tsx`). */
const image = (lang: Lang) => ({
  width: 1200,
  height: 630,
  alt: `${site.name}, ${lang === "en" ? "an app by BeneficioDiario" : "una app de BeneficioDiario"}: ${siteText(lang).tagline}`,
});

/**
 * Etiquetas de Open Graph y X de una página. Cuando una página define `openGraph` o `twitter`,
 * Next sustituye el bloque entero del diseño raíz (imagen incluida): por eso se declaran aquí
 * completos, y todas las páginas que se comparten usan esta función.
 */
export function socialMeta(page: {
  title: string;
  description: string;
  path: string;
  type?: "website" | "article";
  lang?: Lang;
}): Pick<Metadata, "openGraph" | "twitter"> {
  const { title, description, path, type = "website", lang = "es" } = page;
  return {
    openGraph: {
      title,
      description,
      url: path,
      type,
      siteName: site.name,
      locale: lang === "en" ? "en_GB" : "es_ES",
      images: [{ url: "/opengraph-image", ...image(lang) }],
    },
    twitter: {
      card: "summary_large_image",
      site: social.xHandle,
      creator: social.xHandle,
      title,
      description,
      images: [{ url: "/twitter-image", ...image(lang) }],
    },
  };
}
