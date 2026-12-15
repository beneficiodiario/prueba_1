import { legal, site, social } from "@/lib/site";
import type { FaqItem } from "./content";
import type { Guide } from "./guides";

/** Datos estructurados schema.org. Sin valoraciones ni reseñas inventadas. */

const publisherId = `${legal.ownerUrl}/#organization`;
const siteId = `${site.url}/#website`;
const appId = `${site.url}/#app`;

export function websiteJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": siteId,
    name: site.name,
    url: `${site.url}/`,
    description: site.description,
    inLanguage: site.locale,
    publisher: { "@id": publisherId },
  };
}

/** Quién publica la app: BeneficioDiario, con su web y su único canal de contacto (el correo). */
export function organizationJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": publisherId,
    name: legal.ownerName,
    url: legal.ownerUrl,
    logo: `${site.url}/brand/logo-bd.png`,
    sameAs: [social.telegram, social.instagram, social.youtube],
    description: `${legal.ownerName}, ${legal.ownerDescription}.`,
    email: legal.email,
    contactPoint: {
      "@type": "ContactPoint",
      email: legal.email,
      contactType: "customer support",
      availableLanguage: ["es"],
    },
  };
}

export function softwareApplicationJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    "@id": appId,
    name: site.name,
    url: `${site.url}/`,
    description: site.description,
    image: `${site.url}/icons/icon-512.png`,
    applicationCategory: "FinanceApplication",
    operatingSystem: "iOS, Android, Web",
    inLanguage: site.locale,
    isAccessibleForFree: true,
    publisher: { "@id": publisherId },
    offers: {
      "@type": "Offer",
      price: "0",
      priceCurrency: "EUR",
    },
    featureList: [
      "Acceso con un código enviado por correo, sin contraseña obligatoria",
      "Registro de gastos e ingresos",
      "Lectura de tickets por foto en el propio dispositivo",
      "Presupuestos y categorías",
      "Valor actual de criptomonedas, acciones y ETF",
      "Consulta de wallets en modo solo lectura",
      "Reparto de gastos entre varias personas",
      "Exportación de datos en JSON y CSV",
    ],
  };
}

/** Página que explica una función de la app. */
export function guideJsonLd(guide: Guide) {
  return {
    "@context": "https://schema.org",
    "@type": "WebPage",
    "@id": `${site.url}${guide.path}`,
    url: `${site.url}${guide.path}`,
    name: guide.title,
    description: guide.description,
    inLanguage: site.locale,
    dateModified: guide.updated,
    isPartOf: { "@id": siteId },
    about: { "@id": appId },
    publisher: { "@id": publisherId },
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
