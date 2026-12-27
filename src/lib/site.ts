import type { Lang } from "./i18n";

/**
 * Configuración central de la marca, el dominio y los datos del titular.
 * Cambia aquí el nombre de la aplicación y se actualiza en toda la web
 * (cabeceras, footer, textos legales, SEO…).
 */

/** Dominio definitivo de la aplicación. */
export const PRODUCTION_URL = "https://app.beneficiodiario.com";

/**
 * URL pública sin barra final. En producción es siempre el dominio definitivo (salvo que
 * NEXT_PUBLIC_APP_URL diga otra cosa); en desarrollo, localhost.
 */
function resolveSiteUrl(): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim();
  const fallback = process.env.NODE_ENV === "production" ? PRODUCTION_URL : "http://localhost:3000";
  return (configured || fallback).replace(/\/$/, "");
}

export const site = {
  name: "Velora",
  tagline: "Tus gastos e inversiones, en un solo flujo",
  description:
    "Velora es la aplicación de BeneficioDiario para controlar gastos, ingresos e inversiones: escanea tickets con la cámara, consulta cuánto valen tus criptomonedas, acciones y ETF y mira el saldo de tus wallets en modo solo lectura.",
  url: resolveSiteUrl(),
  locale: "es-ES",
  language: "es",
  themeColor: { light: "#ffffff", dark: "#080c18" },
  brandColor: "#00b4d8",
  keywords: [
    "control de gastos",
    "app de gastos",
    "escanear tickets",
    "OCR de tickets",
    "seguimiento de inversiones",
    "cartera de criptomonedas",
    "rendimiento ETF",
    "finanzas personales",
    "Ledger solo lectura",
    "BeneficioDiario",
  ],
} as const;

/**
 * Quién está detrás: BeneficioDiario, un portal online. No es una empresa, entidad ni
 * organización con personalidad jurídica, así que no hay NIF, domicilio social ni datos
 * registrales que publicar. El único canal de contacto es el correo.
 */
export const legal = {
  ownerName: "BeneficioDiario",
  /** Cómo se describe al titular en los textos legales. */
  ownerDescription: "portal online sin personalidad jurídica propia, que no representa a ninguna empresa, entidad ni organización",
  ownerUrl: "https://beneficiodiario.com",
  email: "beneficiodiarioficial@gmail.com",
  /** Fecha de última revisión de los textos legales (ISO). */
  lastUpdated: "2026-12-27",
} as const;

/** Lema y descripción en el idioma pedido (`site` guarda los españoles). */
export function siteText(lang: Lang): { tagline: string; description: string } {
  if (lang === "es") return { tagline: site.tagline, description: site.description };
  return {
    tagline: "Your expenses and investments, in one flow",
    description:
      "Velora is the BeneficioDiario app for keeping track of expenses, income and investments: scan receipts with your camera, see what your crypto, shares and ETFs are worth, and check your wallet balances in read-only mode.",
  };
}

/** Cómo se describe al titular, en el idioma pedido. */
export function ownerDescriptionFor(lang: Lang): string {
  return lang === "es"
    ? legal.ownerDescription
    : "an online portal with no legal personality of its own, which does not represent any company, entity or organisation";
}

/** Canales de BeneficioDiario (los mismos del pie de beneficiodiario.com). */
export const social = {
  telegram: "https://t.me/beneficiodiariocom",
  instagram: "https://www.instagram.com/beneficiodiario_com",
  youtube: "https://www.youtube.com/@beneficiodiario_com",
  youtubeHandle: "@beneficiodiario_com",
  xHandle: "@BeneficioDiario",
} as const;

/**
 * Colección de cartas (Pokémon): oculta. Con `false` no aparece en el menú ni en el inicio y su
 * página y su buscador responden 404; las cartas ya guardadas se conservan y se siguen exportando.
 */
export const COLLECTION_ENABLED: boolean = false;

/**
 * Metas diarias («Tu día», `src/features/daily`): ocultas. Con `false` no salen la tarjeta del inicio,
 * el aviso de la mañana ni los marcos por nivel, y sus acciones responden 404. La experiencia y las
 * metas ya guardadas se conservan y se siguen exportando.
 */
export const DAILY_ENABLED: boolean = false;

export const routes = {
  home: "/",
  login: "/login",
  register: "/registro",
  forgot: "/recuperar",
  reset: "/restablecer",
  app: "/app",
  /** La aplicación con datos inventados, para enseñarla a quien acaba de llegar. */
  sample: "/app/ejemplo",
  /** Lo mismo sin registrarse. */
  demo: "/demo",
  transactions: "/app/movimientos",
  scan: "/app/escanear",
  investments: "/app/inversiones",
  wallets: "/app/carteras",
  accounts: "/app/cuentas",
  /** Cuentas de otra persona a las que se ha unido (`/app/cuentas/compartida/<id>`). */
  sharedAccounts: "/app/cuentas/compartida",
  /** Invitación a una cuenta: la página pública del enlace y la de aceptar, ya con sesión. */
  accountInvite: "/unirse",
  acceptAccountInvite: "/app/unirse",
  recurring: "/app/recurrentes",
  splits: "/app/dividir",
  /** Página pública de un gasto dividido, para quien recibe el enlace (`/reparto/<código>`). */
  sharedSplit: "/reparto",
  /** Calendario de cobros y pagos. */
  agenda: "/app/agenda",
  goals: "/app/objetivos",
  properties: "/app/inmuebles",
  /** Reglas y etiquetas de los movimientos. */
  rules: "/app/reglas",
  /** Brókers y exchanges conectados en solo lectura. */
  connections: "/app/conexiones",
  /** Conectar ChatGPT, Claude y otros asistentes. */
  assistants: "/app/asistentes",
  /** Pantalla en la que se decide qué permisos se dan a un asistente. */
  assistantsAuthorize: "/app/asistentes/autorizar",
  /** Apuntar lo que se paga con el móvil (Google Wallet, Apple Pay). */
  phonePayments: "/app/pagos-movil",
  /** Resumen de un mes ya cerrado. */
  monthReview: "/app/cierre",
  collection: "/app/coleccion",
  links: "/app/links",
  settings: "/app/ajustes",
  /** Tu plan y los que habrá. */
  plan: "/app/plan",
  /** Herramientas de Investor. */
  investor: "/app/inversor",
  profile: "/app/perfil",
  /** Páginas públicas que explican cada función (contenido en `marketing/guides.ts`). */
  guides: {
    expenses: "/control-de-gastos",
    receipts: "/escanear-tickets",
    investments: "/seguimiento-de-inversiones",
    splits: "/dividir-gastos",
  },
  /** Calculadoras públicas, sin cuenta (contenido en `marketing/calculators.ts`). */
  calculators: {
    index: "/calculadoras",
    mortgage: "/calculadoras/hipoteca",
    form721: "/calculadoras/modelo-721",
    fifo: "/calculadoras/ganancias-fifo",
  },
  /** Entidades cuyo extracto reconoce el importador (contenido en `marketing/banks.ts`). Cada una cuelga del índice. */
  banks: "/bancos",
  /** Formas de llevar las cuentas, comparadas (contenido en `marketing/comparisons.ts`). */
  comparisons: {
    index: "/comparativas",
    spreadsheet: "/comparativas/hoja-de-calculo-o-aplicacion",
    connection: "/comparativas/conectar-el-banco-o-importar-el-extracto",
    manual: "/comparativas/apuntar-a-mano-o-importar",
  },
  /** Guías de los modelos informativos (contenido en `marketing/tax-guides.ts`). */
  taxGuides: {
    form720: "/modelo-720",
    form721: "/modelo-721",
  },
  legal: {
    privacy: "/legal/privacidad",
    terms: "/legal/terminos",
    cookies: "/legal/cookies",
    notice: "/legal/aviso-legal",
    /** La exige Google Play: pedir la baja sin tener la app instalada. */
    deleteAccount: "/legal/eliminar-cuenta",
  },
} as const;

/** Enlace que se envía para compartir una cuenta. */
export const accountInviteUrl = (origin: string, token: string) => `${origin}${routes.accountInvite}/${encodeURIComponent(token)}`;

/** Enlace que se envía para que cada cual vea su parte de un gasto dividido. */
export const splitShareUrl = (origin: string, token: string) => `${origin}${routes.sharedSplit}/${encodeURIComponent(token)}`;
