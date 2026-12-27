import { routes } from "@/lib/site";

/**
 * Enlaces a los bancos compatibles, las comparativas y las guías de los modelos, para el pie. Igual que
 * `guide-links.ts`: sin arrastrar los textos al navegador. Un test comprueba que las etiquetas coinciden.
 */
export const articleLinks = [
  { href: routes.banks, label: { es: "Bancos compatibles", en: "Supported banks" } },
  { href: routes.comparisons.index, label: { es: "Comparativas", en: "Comparisons" } },
  { href: routes.taxGuides.form720, label: { es: "Guía del modelo 720", en: "Guide to form 720" } },
  { href: routes.taxGuides.form721, label: { es: "Guía del modelo 721", en: "Guide to form 721" } },
] as const;
