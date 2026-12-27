import type { FaqItem } from "./content";
import type { GuideSection } from "./guides";

/** Dos opciones comparadas, criterio a criterio. */
export interface ComparisonTable {
  /** Las dos opciones. */
  options: readonly [string, string];
  /** Criterio y qué pasa con cada opción. */
  rows: readonly (readonly [string, string, string])[];
}

export interface ArticleSection extends GuideSection {
  /** Ancla, si se enlaza desde otra página. */
  id?: string;
  table?: ComparisonTable;
  /** Párrafos que van detrás de los pasos, la lista o la tabla. */
  after?: readonly string[];
}

export interface ArticleSource {
  label: string;
  url: string;
}

/** Texto de un índice público. */
export interface ArticleIndexText {
  /** Nombre corto para el pie y los enlaces. */
  label: string;
  /** Título del buscador: hasta 65 caracteres. */
  title: string;
  /** Descripción del buscador: entre 110 y 165 caracteres. */
  description: string;
  heading: string;
  intro: string;
  updated: string;
  sections: readonly ArticleSection[];
  faq: readonly FaqItem[];
}

/** Página informativa: bancos compatibles, comparativas y guías de los modelos. */
export interface Article extends ArticleIndexText {
  path: string;
  /** Qué cuenta, en una frase, para los índices. */
  summary: string;
  sources: readonly ArticleSource[];
  /** Rutas de otras páginas públicas que vienen a cuento. */
  related: readonly string[];
}
