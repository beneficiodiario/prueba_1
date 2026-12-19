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

export type LinkCategory = "banco" | "inversion" | "transferencias" | "cripto";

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
  transferencias: { es: "Transferencias", en: "Transfers" },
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
    url: "https://newapp.myinvestor.es/do/SIGNUP?promotionalCode=8KE8N",
    code: "8KE8N",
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
    reward: 
      "25 € brutos si abres la cuenta con el enlace y, en los 3 meses siguientes, cumples una de estas condiciones: tener 1.000 € en la cuenta, contratar un depósito o invertir 100 € en fondos, carteras, planes o acciones y ETF.",
    watchOut: [
      "La promoción vale para cuentas abiertas hasta el 31 de diciembre de 2026.",
      "Mantén el dinero o la inversión hasta que te abonen el premio, el mes siguiente a cumplir las condiciones. Quien te invita también tiene que cumplir una de ellas.",
      "El premio lleva retención fiscal, así que recibirás algo menos de 25 €.",
      "Invertir en fondos conlleva riesgo de pérdida.",
      "La remuneración de la cuenta puede cambiar o tener requisitos.",
    ],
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
      reward: 
        "€25 before tax if you open the account with the link and, within 3 months, meet one of these conditions: hold €1,000 in the account, open a fixed-term deposit, or invest €100 in funds, portfolios, pension plans, or stocks and ETFs.",
      watchOut: [
        "The promotion applies to accounts opened by 31 December 2026.",
        "Keep the money or investment in place until the reward is paid, the month after the conditions are met. The person inviting you must also meet one of them.",
        "Tax is withheld from the reward, so you’ll receive a little less than €25.",
        "Investing in funds carries a risk of loss.",
        "The interest paid on the account may change or have requirements.",
      ],
    },
    reviewedAt: "2026-12-19",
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
    url: "https://refnocode.trade.re/kcfdmckr",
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
    reward: 
      "Una fracción de acción o ETF elegida al azar, de entre 5 € y 200 €, si abres la cuenta con el enlace y en los primeros 21 días ingresas 100 € y haces 3 inversiones.",
    watchOut: [
      "Los planes de inversión no cuentan para las 3 inversiones de la promoción.",
      "La acción o el ETF de regalo queda bloqueado 90 días y su valor puede bajar.",
      "Invertir conlleva riesgo de pérdida.",
      "La declaración de la renta en España la haces tú: guarda los informes fiscales anuales.",
    ],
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
      reward: 
        "A randomly chosen fraction of a share or ETF worth between €5 and €200, if you open the account with the link and, within the first 21 days, deposit €100 and make 3 investments.",
      watchOut: [
        "Investment plans don’t count towards the 3 investments the promotion requires.",
        "The free share or ETF is locked for 90 days and its value may fall.",
        "Investing carries a risk of loss.",
        "In Spain you file your own tax return: keep the annual tax reports.",
      ],
    },
    reviewedAt: "2026-12-19",
  },
  {
    slug: "wise",
    name: "Wise",
    category: "transferencias",
    tagline: "Cuenta y tarjeta para enviar y gastar en otras divisas",
    image: "/links/wise.svg",
    accent: "#163300",
    url: "https://wise.com/invite/ahpc/javierr1802",
    whatIs:
      "Wise es una cuenta internacional para enviar, recibir, guardar y gastar dinero en varias divisas. Convierte al tipo de cambio medio del mercado y te enseña la comisión antes de confirmar.",
    benefits: [
      "Envíos a más de 40 divisas, con comisiones desde el 0,2 % según la divisa.",
      "Sin cuota mensual: pagas solo por lo que usas.",
      "Tarjeta de débito para pagar en el extranjero y retirar hasta 250 € al mes en cajeros sin comisión de Wise.",
    ],
    conditions: [
      "Ser cliente nuevo y registrarte con el enlace.",
      "Alta online con verificación de identidad.",
      "Abrir la cuenta es gratis. Sin la invitación, la tarjeta cuesta 7 € una sola vez.",
    ],
    reward: "A elegir: la tarjeta gratis o una transferencia de hasta 500 € sin comisiones de Wise.",
    watchOut: [
      "Wise no es un banco: tu saldo no está cubierto por un fondo de garantía de depósitos. Lo protege manteniéndolo separado de su propio dinero.",
      "Retirar más de 250 € al mes en cajeros tiene una comisión del 2,69 % sobre el exceso.",
    ],
    en: {
      tagline: "An account and card for sending and spending in other currencies",
      whatIs:
        "Wise is an international account for sending, receiving, holding and spending money in several currencies. It converts at the mid-market exchange rate and shows you the fee before you confirm.",
      benefits: [
        "Send money in more than 40 currencies, with fees from 0.2% depending on the currency.",
        "No monthly fee: you only pay for what you use.",
        "A debit card for paying abroad and withdrawing up to €250 a month from ATMs with no Wise fee.",
      ],
      conditions: [
        "You must be a new customer and sign up with the link.",
        "Online sign-up with identity verification.",
        "Opening the account is free. Without the invite, the card has a one-off cost of €7.",
      ],
      reward: "Your choice: a free card or one transfer of up to €500 with no Wise fees.",
      watchOut: [
        "Wise isn’t a bank: your balance isn’t covered by a deposit guarantee scheme. Wise protects it by keeping it separate from its own money.",
        "Withdrawing more than €250 a month from ATMs costs 2.69% of the amount above that.",
      ],
    },
    reviewedAt: "2026-12-19",
  },
  {
    slug: "bitvavo",
    name: "Bitvavo",
    category: "cripto",
    tagline: "Exchange europeo para comprar y vender criptomonedas en euros",
    image: "/links/bitvavo.svg",
    accent: "#0b1f4d",
    url: "https://bitvavo.com/invite?a=A97B96CDE7",
    code: "A97B96CDE7",
    whatIs:
      "Bitvavo es una plataforma neerlandesa para comprar, vender y guardar criptomonedas con euros. Tiene licencia europea MiCA, concedida por el supervisor de los Países Bajos (AFM).",
    benefits: [
      "Compras y vendes criptomonedas directamente en euros.",
      "Empresa autorizada y supervisada en la Unión Europea.",
      "Los primeros 10.000 € que operes con la invitación no tienen comisiones.",
    ],
    conditions: [
      "Ser cliente nuevo, mayor de edad y residente en un país donde esté la campaña.",
      "Registrarte con el enlace o el código: después ya no se puede añadir.",
      "Verificar tu identidad y tu cuenta bancaria.",
    ],
    reward: "20 € en bitcoin si te registras con el enlace y operas 500 € en un plazo de 7 días. Además, los primeros 10.000 € que operes no tienen comisiones.",
    watchOut: [
      "La campaña admite un máximo de 5 invitados por enlace: antes de operar, confirma en tu cuenta de Bitvavo que el premio sigue disponible.",
      "Los 20 € no se pueden retirar durante 180 días, y su valor puede bajar en ese tiempo.",
      "Las criptomonedas son muy volátiles: puedes perder todo lo que inviertas. No operes 500 € solo por conseguir el premio.",
    ],
    en: {
      tagline: "A European exchange for buying and selling crypto in euros",
      whatIs:
        "Bitvavo is a Dutch platform for buying, selling and storing crypto with euros. It holds a European MiCA licence granted by the Dutch regulator (AFM).",
      benefits: [
        "Buy and sell crypto directly in euros.",
        "A company authorised and supervised in the European Union.",
        "No fees on the first €10,000 you trade with the invite.",
      ],
      conditions: [
        "You must be a new customer, an adult and living in a country where the campaign is available.",
        "Sign up with the link or code: it can’t be added later.",
        "Verify your identity and your bank account.",
      ],
      reward: "€20 in bitcoin if you sign up with the link and trade €500 within 7 days. There are also no fees on the first €10,000 you trade.",
      watchOut: [
        "The campaign is limited to 5 invited people per link: before trading, check in your Bitvavo account that the reward is still available.",
        "The €20 can’t be withdrawn for 180 days, and its value may fall during that time.",
        "Crypto is highly volatile: you can lose everything you invest. Don’t trade €500 just to get the reward.",
      ],
    },
    reviewedAt: "2026-12-19",
  },
];

/** Textos de la ficha en el idioma pedido. */
export function linkTexts(link: InterestLink, lang: Lang = "es"): LinkTexts {
  return translator(lang)<LinkTexts>(link, link.en);
}

export function findInterestLink(slug: string): InterestLink | undefined {
  return INTEREST_LINKS.find((l) => l.slug === slug);
}
