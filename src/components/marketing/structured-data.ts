import { LOCALES, type Lang } from "@/lib/i18n";
import { legal, ownerDescriptionFor, routes, site, siteText, social } from "@/lib/site";
import { articleAuthors } from "./article-authors";
import type { Article } from "./article-types";
import type { CalculatorPage } from "./calculators";
import type { FaqItem } from "./content";
import type { Guide } from "./guides";

/** Datos estructurados schema.org. Sin valoraciones ni reseñas inventadas. */

const publisherId = `${legal.ownerUrl}/#organization`;
const siteId = `${site.url}/#website`;
const appId = `${site.url}/#app`;

export function websiteJsonLd(lang: Lang = "es") {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": siteId,
    name: site.name,
    url: `${site.url}/`,
    description: siteText(lang).description,
    inLanguage: LOCALES[lang],
    publisher: { "@id": publisherId },
  };
}

/** Quién publica la app: BeneficioDiario, con su web y su único canal de contacto (el correo). */
export function organizationJsonLd(lang: Lang = "es") {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": publisherId,
    name: legal.ownerName,
    url: legal.ownerUrl,
    logo: `${site.url}/brand/logo-bd.png`,
    sameAs: [social.telegram, social.instagram, social.youtube],
    description: `${legal.ownerName}, ${ownerDescriptionFor(lang)}.`,
    email: legal.email,
    contactPoint: {
      "@type": "ContactPoint",
      email: legal.email,
      contactType: "customer support",
      availableLanguage: ["es"],
    },
  };
}

const FEATURES_ES = [
  "Acceso con un código enviado por correo, sin contraseña obligatoria",
  "Registro de gastos e ingresos",
  "Importación de movimientos desde un Excel, CSV o PDF del banco",
  "Lectura de tickets por foto en el propio dispositivo",
  "Presupuestos y categorías",
  "Valor actual de criptomonedas, acciones y ETF",
  "Consulta de wallets en modo solo lectura",
  "Reparto de gastos entre varias personas",
  "Exportación de datos en Excel, CSV y JSON",
];

const FEATURES_EN = [
  "Sign in with a code sent by email, no password required",
  "Expense and income tracking",
  "Transaction import from a bank Excel, CSV or PDF file",
  "Receipt reading from a photo, on the device itself",
  "Budgets and categories",
  "Current value of cryptocurrencies, shares and ETFs",
  "Read-only wallet balances",
  "Bill splitting between several people",
  "Data export as Excel, CSV and JSON",
];

export function softwareApplicationJsonLd(lang: Lang = "es") {
  return {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    "@id": appId,
    name: site.name,
    url: `${site.url}/`,
    description: siteText(lang).description,
    image: `${site.url}/icons/icon-512.png`,
    applicationCategory: "FinanceApplication",
    operatingSystem: "iOS, Android, Web",
    inLanguage: LOCALES[lang],
    isAccessibleForFree: true,
    publisher: { "@id": publisherId },
    offers: {
      "@type": "Offer",
      price: "0",
      priceCurrency: "EUR",
    },
    featureList: lang === "en" ? FEATURES_EN : FEATURES_ES,
  };
}

/** Página que explica una función de la app. */
export function guideJsonLd(guide: Guide, lang: Lang = "es") {
  return {
    "@context": "https://schema.org",
    "@type": "WebPage",
    "@id": `${site.url}${guide.path}`,
    url: `${site.url}${guide.path}`,
    name: guide.title,
    description: guide.description,
    inLanguage: LOCALES[lang],
    dateModified: guide.updated,
    isPartOf: { "@id": siteId },
    about: { "@id": appId },
    publisher: { "@id": publisherId },
  };
}

/** Calculadora pública: la página, con sus fuentes, y la herramienta que contiene, que es gratis. */
export function calculatorJsonLd(page: CalculatorPage, lang: Lang = "es") {
  const url = `${site.url}${page.path}`;
  return [
    {
      "@context": "https://schema.org",
      "@type": "WebPage",
      "@id": url,
      url,
      name: page.title,
      description: page.description,
      inLanguage: LOCALES[lang],
      dateModified: page.updated,
      isPartOf: { "@id": siteId },
      mainEntity: { "@id": `${url}#calculator` },
      citation: page.sources.map((source) => ({ "@type": "CreativeWork", name: source.label, url: source.url })),
      publisher: { "@id": publisherId },
    },
    {
      "@context": "https://schema.org",
      "@type": "WebApplication",
      "@id": `${url}#calculator`,
      name: page.label,
      url,
      description: page.summary,
      applicationCategory: "FinanceApplication",
      operatingSystem: "Web",
      browserRequirements: "JavaScript",
      inLanguage: LOCALES[lang],
      isAccessibleForFree: true,
      offers: { "@type": "Offer", price: "0", priceCurrency: "EUR" },
      publisher: { "@id": publisherId },
    },
  ];
}

/** Página informativa firmada, con las fuentes que cita. */
export function articleJsonLd(page: Article, lang: Lang = "es") {
  const url = `${site.url}${page.path}`;
  return {
    "@context": "https://schema.org",
    "@type": "Article",
    "@id": `${url}#article`,
    url,
    mainEntityOfPage: url,
    headline: page.heading,
    description: page.description,
    image: `${site.url}/opengraph-image`,
    inLanguage: LOCALES[lang],
    dateModified: page.updated,
    author: articleAuthors.map((author) => ({ "@type": "Person", name: author.name, jobTitle: author.role[lang] })),
    isPartOf: { "@id": siteId },
    publisher: { "@id": publisherId },
    ...(page.sources.length > 0 && { citation: page.sources.map((source) => ({ "@type": "CreativeWork", name: source.label, url: source.url })) }),
  };
}

/** Índice de calculadoras, con una entrada por página. */
export const calculatorIndexJsonLd = (index: Pick<Guide, "title" | "description">, pages: readonly CalculatorPage[], updated: string, lang: Lang = "es") =>
  collectionJsonLd({ ...index, path: routes.calculators.index, updated }, pages, lang);

/** Índice de páginas públicas, con una entrada por página. */
export function collectionJsonLd(index: Pick<Guide, "title" | "description" | "path" | "updated">, pages: readonly Pick<Guide, "label" | "path">[], lang: Lang = "es") {
  const url = `${site.url}${index.path}`;
  return {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    "@id": url,
    url,
    name: index.title,
    description: index.description,
    inLanguage: LOCALES[lang],
    dateModified: index.updated,
    isPartOf: { "@id": siteId },
    publisher: { "@id": publisherId },
    mainEntity: {
      "@type": "ItemList",
      itemListElement: pages.map((page, i) => ({ "@type": "ListItem", position: i + 1, name: page.label, url: `${site.url}${page.path}` })),
    },
  };
}

export function faqJsonLd(items: readonly FaqItem[]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: { "@type": "Answer", text: item.answer },
    })),
  };
}

export function breadcrumbJsonLd(trail: readonly { name: string; path: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: trail.map((crumb, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: crumb.name,
      item: crumb.path === "/" ? `${site.url}/` : `${site.url}${crumb.path}`,
    })),
  };
}
