/**
 * Links de interés: productos que recomendamos con enlace de invitación (marketing de afiliación).
 *
 * Para añadir o cambiar uno basta con editar esta lista:
 * - `url`: tu enlace de referido. Mientras no lo pongas, apunta a la web oficial.
 * - `image`: la imagen promocional (en /public/links o una URL https).
 * - `reward`: lo que gana quien se registra con tu enlace. Cambia con cada promoción:
 *   revísalo junto con `reviewedAt` cada vez que lo actualices.
 * - `en`: los mismos textos en inglés; cámbialos a la vez que los españoles.
 * Nada de esto es asesoramiento financiero: la página lo dice siempre.
 */

import { translator, type Lang } from "@/lib/i18n";

export type LinkCategory = "banco" | "inversion" | "cripto";

/** Textos de la ficha que cambian con el idioma. */
export interface LinkTexts {
  /** Una línea bajo el nombre. */
  tagline: string;
  whatIs: string;
  benefits: string[];
  conditions: string[];
  reward: string;
  watchOut: string[];
}

export interface InterestLink extends LinkTexts {
  slug: string;
  name: string;
  category: LinkCategory;
  image: string;
  /** Color de acento de la tarjeta (hex), solo decorativo. */
  accent: string;
  url: string;
  /** Código de invitación para copiar, si la entidad lo usa. */
  code?: string;
  en: LinkTexts;
  /** Fecha (ISO) de la última revisión de condiciones y premio. */
  reviewedAt: string;
}

export const LINK_CATEGORIES: Record<LinkCategory, Record<Lang, string>> = {
  banco: { es: "Banco", en: "Bank" },
  inversion: { es: "Inversión", en: "Investing" },
  cripto: { es: "Cripto", en: "Crypto" },
};

export const INTEREST_LINKS: InterestLink[] = [
  {
    slug: "myinvestor",
    name: "MyInvestor",
    category: "inversion",
    tagline: "Fondos indexados y cuenta remunerada desde una app española",
    image: "/links/myinvestor.svg",
    accent: "#1e3a8a",
    url: "https://myinvestor.es/",
    whatIs:
      "MyInvestor es un neobanco español que combina cuenta bancaria con inversión de bajo coste: fondos indexados, planes de pensiones indexados, carteras automatizadas (roboadvisor) y bróker de acciones y ETF.",
    benefits: [
      "Acceso a fondos indexados con comisiones bajas y sin mínimos altos.",
      "Cuenta y tarjeta sin comisiones de mantenimiento.",
      "Traspasos entre fondos sin tributar (fiscalidad española de los fondos).",
    ],
    conditions: [
      "Mayor de edad y residente fiscal en España.",
      "Alta 100 % online con DNI o NIE.",
      "Los depósitos están cubiertos por el Fondo de Garantía de Depósitos español hasta 100.000 € por titular.",
    ],
    reward: "Bonificación por invitación según la promoción vigente. Consulta las condiciones exactas al registrarte con el enlace.",
    watchOut: ["Invertir en fondos conlleva riesgo de pérdida.", "La remuneración de la cuenta puede cambiar o tener requisitos."],
    en: {
      tagline: "Index funds and an interest-bearing account in one Spanish app",
      whatIs:
        "MyInvestor is a Spanish neobank that combines a bank account with low-cost investing: index funds, indexed pension plans, automated portfolios (robo-advisor) and a broker for stocks and ETFs.",
      benefits: [
        "Access to index funds with low fees and no high minimums.",
        "Account and card with no maintenance fees.",
        "Switch between funds without paying tax (under Spanish fund taxation).",
      ],
      conditions: [
        "You must be an adult and a tax resident in Spain.",
        "100% online sign-up with a Spanish DNI or NIE.",
        "Deposits are covered by the Spanish Deposit Guarantee Fund up to €100,000 per account holder.",
      ],
      reward: "A referral bonus depending on the current promotion. Check the exact terms when you sign up with the link.",
      watchOut: [
        "Investing in funds carries a risk of loss.",
        "The interest paid on the account may change or have requirements.",
      ],
    },
    reviewedAt: "2026-12-12",
  },
  {
    slug: "openbank",
    name: "Openbank",
    category: "banco",
    tagline: "El banco 100 % digital del Grupo Santander",
    image: "/links/openbank.svg",
    accent: "#e11d48",
    url: "https://www.openbank.es/",
    whatIs:
      "Openbank es el banco digital del Grupo Santander. Ofrece cuenta corriente, tarjetas, préstamos, hipotecas e inversión (bróker y roboadvisor) desde la app, sin oficinas.",
    benefits: [
      "Cuenta y tarjeta de débito sin comisiones de mantenimiento.",
      "Respaldo de un gran grupo bancario.",
      "Todo desde el móvil: transferencias inmediatas, Bizum y tarjetas virtuales.",
    ],
    conditions: [
      "Mayor de edad con DNI o NIE.",
      "Alta online con verificación de identidad.",
      "Fondo de Garantía de Depósitos español hasta 100.000 € por titular.",
    ],
    reward: "Premio por invitación según la campaña vigente. Revisa los requisitos (nómina, recibos, permanencia) antes de registrarte.",
    watchOut: ["Algunas promociones exigen domiciliar nómina o mantener saldo durante un tiempo."],
    en: {
      tagline: "Santander Group’s 100% digital bank",
      whatIs:
        "Openbank is Santander Group’s digital bank. It offers a current account, cards, loans, mortgages and investing (broker and robo-advisor) from the app, with no branches.",
      benefits: [
        "Account and debit card with no maintenance fees.",
        "Backed by a major banking group.",
        "Everything from your phone: instant transfers, Bizum and virtual cards.",
      ],
      conditions: [
        "You must be an adult with a Spanish DNI or NIE.",
        "Online sign-up with identity verification.",
        "Spanish Deposit Guarantee Fund cover up to €100,000 per account holder.",
      ],
      reward: "A referral reward depending on the current campaign. Check the requirements (salary, direct debits, minimum stay) before signing up.",
      watchOut: ["Some promotions require you to have your salary paid in or keep a balance for a certain time."],
    },
    reviewedAt: "2026-12-12",
  },
  {
    slug: "ledger",
    name: "Ledger",
    category: "cripto",
    tagline: "Hardware wallet para guardar tus criptomonedas fuera de internet",
    image: "/links/ledger.svg",
    accent: "#111827",
    url: "https://shop.ledger.com/",
    whatIs:
      "Ledger fabrica carteras físicas (hardware wallets) que guardan las claves privadas de tus criptomonedas dentro de un chip seguro, sin conexión a internet. Firmas cada operación en el propio dispositivo.",
    benefits: [
      "Tus claves no salen nunca del dispositivo: un virus en el ordenador no puede robarlas.",
      "Compatible con Bitcoin, Ethereum, Solana y miles de tokens.",
      "Es lo que recomendamos si guardas en exchanges más de lo que estarías dispuesto a perder.",
    ],
    conditions: [
      "Es una compra: el dispositivo tiene un precio según el modelo.",
      "Compra SOLO en la tienda oficial o en distribuidores autorizados.",
      "Necesitas apuntar tu frase de recuperación en papel y guardarla a salvo.",
    ],
    reward: "Descuento o regalo con el enlace según la promoción vigente de Ledger.",
    watchOut: [
      "Nadie de Ledger te pedirá nunca tu frase de recuperación. Si alguien lo hace, es una estafa.",
      "Velora solo lee saldos con direcciones públicas: jamás escribas tu frase en ninguna app.",
    ],
    en: {
      tagline: "A hardware wallet to keep your crypto offline",
      whatIs:
        "Ledger makes physical wallets (hardware wallets) that keep your crypto private keys inside a secure chip, with no internet connection. You sign every transaction on the device itself.",
      benefits: [
        "Your keys never leave the device: a virus on your computer can’t steal them.",
        "Works with Bitcoin, Ethereum, Solana and thousands of tokens.",
        "It’s what we recommend if you keep more on exchanges than you’d be willing to lose.",
      ],
      conditions: [
        "It’s a purchase: the price of the device depends on the model.",
        "Buy ONLY from the official shop or authorised resellers.",
        "You need to write your recovery phrase down on paper and keep it safe.",
      ],
      reward: "A discount or gift with the link, depending on Ledger’s current promotion.",
      watchOut: [
        "No one from Ledger will ever ask for your recovery phrase. If someone does, it’s a scam.",
        "Velora only reads balances using public addresses: never type your phrase into any app.",
      ],
    },
    reviewedAt: "2026-12-12",
  },
  {
    slug: "trade-republic",
    name: "Trade Republic",
    category: "inversion",
    tagline: "Bróker y banco europeo con planes de inversión automáticos",
    image: "/links/trade-republic.svg",
    accent: "#0f172a",
    url: "https://traderepublic.com/",
    whatIs:
      "Trade Republic es un bróker y banco alemán con licencia bancaria. Permite comprar acciones, ETF, bonos y criptomonedas, crear planes de inversión periódicos y tener una cuenta remunerada con tarjeta.",
    benefits: [
      "Planes de inversión en ETF y acciones desde 1 € y sin comisión de compra en los planes.",
      "Interés en el efectivo no invertido según el tipo vigente.",
      "Tarjeta con redondeo y devolución en forma de inversión (según condiciones).",
    ],
    conditions: [
      "Mayor de edad, residente en un país donde opere (España incluida).",
      "Alta online con verificación de identidad.",
      "Efectivo protegido por el Fondo de Garantía de Depósitos alemán hasta 100.000 €.",
    ],
    reward: "Recompensa por invitación según la campaña vigente (suele ser una acción o un importe tras la primera operación).",
    watchOut: ["La declaración de la renta en España la haces tú: guarda los informes fiscales anuales."],
    en: {
      tagline: "European broker and bank with automatic investment plans",
      whatIs:
        "Trade Republic is a German broker and bank with a banking licence. You can buy stocks, ETFs, bonds and crypto, set up regular investment plans and have an interest-bearing account with a card.",
      benefits: [
        "ETF and stock investment plans from €1, with no purchase fee on the plans.",
        "Interest on uninvested cash at the current rate.",
        "A card with round-ups and cashback paid as an investment (terms apply).",
      ],
      conditions: [
        "You must be an adult living in a country where it operates (Spain included).",
        "Online sign-up with identity verification.",
        "Cash protected by the German Deposit Guarantee Scheme up to €100,000.",
      ],
      reward: "A referral reward depending on the current campaign (usually a share or a cash amount after your first trade).",
      watchOut: ["In Spain you file your own tax return: keep the annual tax reports."],
    },
    reviewedAt: "2026-12-12",
  },
];

/** Textos de la ficha en el idioma pedido. */
export function linkTexts(link: InterestLink, lang: Lang = "es"): LinkTexts {
  return translator(lang)<LinkTexts>(link, link.en);
}

export function findInterestLink(slug: string): InterestLink | undefined {
  return INTEREST_LINKS.find((l) => l.slug === slug);
}
