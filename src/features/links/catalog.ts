/**
 * Links de interés: productos que recomendamos con enlace de invitación (marketing de afiliación).
 *
 * Para añadir o cambiar uno basta con editar esta lista:
 * - `url`: tu enlace de referido. Mientras no lo pongas, apunta a la web oficial.
 * - `image`: la imagen promocional (en /public/links o una URL https).
 * - `reward`: lo que gana quien se registra con tu enlace. Cambia con cada promoción:
 *   revísalo junto con `reviewedAt` cada vez que lo actualices.
 * Nada de esto es asesoramiento financiero: la página lo dice siempre.
 */

export type LinkCategory = "banco" | "inversion" | "cripto";

export interface InterestLink {
  slug: string;
  name: string;
  category: LinkCategory;
  /** Una línea bajo el nombre. */
  tagline: string;
  image: string;
  /** Color de acento de la tarjeta (hex), solo decorativo. */
  accent: string;
  url: string;
  /** Código de invitación para copiar, si la entidad lo usa. */
  code?: string;
  whatIs: string;
  benefits: string[];
  conditions: string[];
  reward: string;
  watchOut: string[];
  /** Fecha (ISO) de la última revisión de condiciones y premio. */
  reviewedAt: string;
}

export const LINK_CATEGORIES: Record<LinkCategory, string> = {
  banco: "Banco",
  inversion: "Inversión",
  cripto: "Cripto",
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
      "ControlDiario solo lee saldos con direcciones públicas: jamás escribas tu frase en ninguna app.",
    ],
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
    reviewedAt: "2026-12-12",
  },
];

export function findInterestLink(slug: string): InterestLink | undefined {
  return INTEREST_LINKS.find((l) => l.slug === slug);
}
