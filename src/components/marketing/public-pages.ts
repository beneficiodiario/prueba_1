import type { Lang } from "@/lib/i18n";
import { routes } from "@/lib/site";
import type { Article } from "./article-types";
import { bankArticlesFor, bankIndex } from "./banks";
import { calculatorIndex, calculatorsFor } from "./calculators";
import { comparisonIndex, comparisonsFor } from "./comparisons";
import { guidesFor } from "./guides";
import { taxGuidesFor } from "./tax-guides";

/** Páginas informativas con plantilla propia: bancos, comparativas y guías de los modelos. */
export const articlesFor = (lang: Lang): readonly Article[] => [...bankArticlesFor(lang), ...comparisonsFor(lang), ...taxGuidesFor(lang)];

export interface PublicPage {
  path: string;
  label: string;
}

/** Todas las páginas públicas con contenido que se pueden enlazar entre sí, con su nombre corto. */
const publicPages = (lang: Lang): PublicPage[] => [
  ...guidesFor(lang),
  { path: routes.calculators.index, label: calculatorIndex[lang].label },
  ...calculatorsFor(lang),
  { path: routes.banks, label: bankIndex[lang].label },
  { path: routes.comparisons.index, label: comparisonIndex[lang].label },
  ...articlesFor(lang),
];

/** Las páginas de esas rutas, en su orden. Falla si alguna no existe: así no hay enlaces rotos. */
export function relatedPages(paths: readonly string[], lang: Lang): PublicPage[] {
  const all = publicPages(lang);
  return paths.map((path) => {
    const page = all.find((candidate) => candidate.path === path);
    if (!page) throw new Error(`No hay página pública en ${path}`);
    return { path, label: page.label };
  });
}

/** Páginas informativas que vienen a cuento en las que explican una función y en las calculadoras. */
const READ_MORE: Readonly<Record<string, readonly string[]>> = {
  [routes.guides.expenses]: [routes.banks, routes.comparisons.index],
  [routes.guides.receipts]: [routes.comparisons.manual],
  [routes.guides.investments]: [routes.taxGuides.form720, routes.taxGuides.form721],
  [routes.calculators.form721]: [routes.taxGuides.form721, routes.taxGuides.form720],
  [routes.calculators.fifo]: [routes.taxGuides.form721],
};

export const readMore = (path: string, lang: Lang): PublicPage[] => relatedPages(READ_MORE[path] ?? [], lang);
