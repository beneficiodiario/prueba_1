/**
 * Links de interés: productos de otras empresas, casi todos con enlace de invitación (marketing de
 * afiliación). Se explican, no se recomiendan: la portada y los textos legales dicen lo mismo.
 *
 * Para añadir o cambiar uno basta con editar esta lista:
 * - `url` y `referral`: tu enlace de invitación y `true`. Si aún no lo tienes, la web oficial y `false`:
 *   la ficha dirá que no ganamos nada y no puede llevar premio ni código.
 * - `image`: el logo oficial centrado sobre su color de marca, 1200 × 630 (en /public/links).
 * - `reward`: lo que gana quien se registra con tu enlace, con los avisos de esa promoción. Cambia con
 *   cada una: revísalo junto con `reviewedAt` cada vez que lo actualices.
 * - `rewardEndsOn`: si la promoción tiene fecha de fin, ponla y el premio dejará de mostrarse solo.
 * - `en`: los mismos textos en inglés; cámbialos a la vez que los españoles.
 * Nada de esto es asesoramiento financiero: la página lo dice siempre.
 */

import { todayISO, type ISODate } from "@/lib/dates";
import { translator, type Lang } from "@/lib/i18n";

export type LinkCategory = "banco" | "inversion" | "transferencias" | "cripto";

/** El premio y los avisos que solo tienen sentido con él: se muestran y caducan juntos. */
export interface LinkReward {
  text: string;
  watchOut: string[];
}

/** Textos de la ficha que cambian con el idioma. */
export interface LinkTexts {
  /** Para qué sirve, dicho como primer paso ("Compra tus primeras criptos"). Es la llamada de la tarjeta. */
  hook: string;
  /** Una línea bajo el nombre. */
  tagline: string;
  whatIs: string;
  benefits: string[];
  conditions: string[];
  reward?: LinkReward;
  watchOut: string[];
}

export interface InterestLink extends LinkTexts {
  slug: string;
  name: string;
  category: LinkCategory;
  image: string;
  /** Color de fondo del logo (hex): se ve mientras carga la imagen. */
  accent: string;
  url: string;
  /** El enlace lleva nuestra invitación: BeneficioDiario puede recibir una comisión. */
  referral: boolean;
  /** Último día de la promoción, incluido (hora de Madrid). Sin fecha, el premio no caduca solo. */
  rewardEndsOn?: ISODate;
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
    hook: "Empieza una inversión global",
    tagline: "Fondos indexados y cuenta remunerada desde una app española",
    image: "/links/myinvestor.svg",
    accent: "#ffffff",
    url: "https://newapp.myinvestor.es/do/SIGNUP?promotionalCode=8KE8N",
    referral: true,
    rewardEndsOn: "2026-12-31",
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
    reward: {
      text: "25 € brutos si abres la cuenta con el enlace y, en los 3 meses siguientes, cumples una de estas condiciones: tener 1.000 € en la cuenta, contratar un depósito o invertir 100 € en fondos, carteras, planes o acciones y ETF.",
      watchOut: [
        "La promoción vale para cuentas abiertas hasta el 31 de diciembre de 2026.",
        "Mantén el dinero o la inversión hasta que te abonen el premio, el mes siguiente a cumplir las condiciones. Quien te invita también tiene que cumplir una de ellas.",
        "El premio lleva retención fiscal, así que recibirás algo menos de 25 €.",
      ],
    },
    watchOut: [
      "Invertir en fondos conlleva riesgo de pérdida.",
      "La remuneración de la cuenta puede cambiar o tener requisitos.",
    ],
    en: {
      hook: "Start investing globally",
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
      reward: {
        text: "€25 before tax if you open the account with the link and, within 3 months, meet one of these conditions: hold €1,000 in the account, open a fixed-term deposit, or invest €100 in funds, portfolios, pension plans, or stocks and ETFs.",
        watchOut: [
          "The promotion applies to accounts opened by 31 December 2026.",
          "Keep the money or investment in place until the reward is paid, the month after the conditions are met. The person inviting you must also meet one of them.",
          "Tax is withheld from the reward, so you’ll receive a little less than €25.",
        ],
      },
      watchOut: [
        "Investing in funds carries a risk of loss.",
        "The interest paid on the account may change or have requirements.",
      ],
    },
    reviewedAt: "2026-12-19",
  },
  {
    slug: "ledger",
    name: "Ledger",
    category: "cripto",
    hook: "Guarda tus criptos fuera de internet",
    tagline: "Hardware wallet para guardar tus criptomonedas fuera de internet",
    image: "/links/ledger.svg",
    accent: "#000000",
    url: "https://shop.ledger.com/",
    referral: false,
    whatIs:
      "Ledger fabrica carteras físicas (hardware wallets) que guardan las claves privadas de tus criptomonedas dentro de un chip seguro, sin conexión a internet. Firmas cada operación en el propio dispositivo.",
    benefits: [
      "Tus claves no salen nunca del dispositivo: un virus en el ordenador no puede robarlas.",
      "Compatible con Bitcoin, Ethereum, Solana y miles de tokens.",
      "Tus criptomonedas dejan de depender de un exchange: si cierra o lo atacan, las tuyas no están ahí.",
    ],
    conditions: [
      "Es una compra: el dispositivo tiene un precio según el modelo.",
      "Compra SOLO en la tienda oficial o en distribuidores autorizados.",
      "Necesitas apuntar tu frase de recuperación en papel y guardarla a salvo.",
    ],
    watchOut: [
      "Nadie de Ledger te pedirá nunca tu frase de recuperación. Si alguien lo hace, es una estafa.",
      "Velora solo lee saldos con direcciones públicas: jamás escribas tu frase en ninguna app.",
    ],
    en: {
      hook: "Keep your crypto offline",
      tagline: "A hardware wallet to keep your crypto offline",
      whatIs:
        "Ledger makes physical wallets (hardware wallets) that keep your crypto private keys inside a secure chip, with no internet connection. You sign every transaction on the device itself.",
      benefits: [
        "Your keys never leave the device: a virus on your computer can’t steal them.",
        "Works with Bitcoin, Ethereum, Solana and thousands of tokens.",
        "Your crypto no longer depends on an exchange: if it closes or is attacked, yours isn’t there.",
      ],
      conditions: [
        "It’s a purchase: the price of the device depends on the model.",
        "Buy ONLY from the official shop or authorised resellers.",
        "You need to write your recovery phrase down on paper and keep it safe.",
      ],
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
    hook: "Compra tus primeras acciones y ETF",
    tagline: "Bróker y banco europeo con planes de inversión automáticos",
    image: "/links/trade-republic.svg",
    accent: "#ffffff",
    url: "https://refnocode.trade.re/kcfdmckr",
    referral: true,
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
    reward: {
      text: "Una fracción de acción o ETF elegida al azar, de entre 5 € y 200 €, si abres la cuenta con el enlace y en los primeros 21 días ingresas 100 € y haces 3 inversiones.",
      watchOut: [
        "Los planes de inversión no cuentan para las 3 inversiones de la promoción.",
        "La acción o el ETF de regalo queda bloqueado 90 días y su valor puede bajar.",
      ],
    },
    watchOut: [
      "Invertir conlleva riesgo de pérdida.",
      "La declaración de la renta en España la haces tú: guarda los informes fiscales anuales.",
    ],
    en: {
      hook: "Buy your first stocks and ETFs",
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
      reward: {
        text: "A randomly chosen fraction of a share or ETF worth between €5 and €200, if you open the account with the link and, within the first 21 days, deposit €100 and make 3 investments.",
        watchOut: [
          "Investment plans don’t count towards the 3 investments the promotion requires.",
          "The free share or ETF is locked for 90 days and its value may fall.",
        ],
      },
      watchOut: [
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
    hook: "Envía y gasta en otras divisas",
    tagline: "Cuenta y tarjeta para enviar y gastar en otras divisas",
    image: "/links/wise.svg",
    accent: "#9fe870",
    url: "https://wise.com/invite/ahpc/javierr1802",
    referral: true,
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
    reward: { text: "A elegir: la tarjeta gratis o una transferencia de hasta 500 € sin comisiones de Wise.", watchOut: [] },
    watchOut: [
      "Wise no es un banco: tu saldo no está cubierto por un fondo de garantía de depósitos. Lo protege manteniéndolo separado de su propio dinero.",
      "Retirar más de 250 € al mes en cajeros tiene una comisión del 2,69 % sobre el exceso.",
    ],
    en: {
      hook: "Send and spend in other currencies",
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
      reward: { text: "Your choice: a free card or one transfer of up to €500 with no Wise fees.", watchOut: [] },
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
    hook: "Compra tus primeras criptos",
    tagline: "Exchange europeo para comprar y vender criptomonedas en euros",
    image: "/links/bitvavo.svg",
    accent: "#0051ff",
    url: "https://bitvavo.com/invite?a=A97B96CDE7",
    referral: true,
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
    reward: {
      text: "20 € en bitcoin si te registras con el enlace y operas 500 € en un plazo de 7 días. Además, los primeros 10.000 € que operes no tienen comisiones.",
      watchOut: [
        "La campaña admite un máximo de 5 invitados por enlace: antes de operar, confirma en tu cuenta de Bitvavo que el premio sigue disponible.",
        "Los 20 € no se pueden retirar durante 180 días, y su valor puede bajar en ese tiempo.",
        "No operes 500 € solo por conseguir el premio.",
      ],
    },
    watchOut: [
      "Las criptomonedas son muy volátiles: puedes perder todo lo que inviertas.",
    ],
    en: {
      hook: "Buy your first crypto",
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
      reward: {
        text: "€20 in bitcoin if you sign up with the link and trade €500 within 7 days. There are also no fees on the first €10,000 you trade.",
        watchOut: [
          "The campaign is limited to 5 invited people per link: before trading, check in your Bitvavo account that the reward is still available.",
          "The €20 can’t be withdrawn for 180 days, and its value may fall during that time.",
          "Don’t trade €500 just to get the reward.",
        ],
      },
      watchOut: [
        "Crypto is highly volatile: you can lose everything you invest.",
      ],
    },
    reviewedAt: "2026-12-19",
  },
];

/** Textos de la ficha en el idioma pedido, sin el premio si su promoción ya ha terminado. */
export function linkTexts(link: InterestLink, lang: Lang = "es", today: ISODate = todayISO()): LinkTexts {
  const texts = translator(lang)<LinkTexts>(link, link.en);
  const expired = link.rewardEndsOn !== undefined && today > link.rewardEndsOn;
  return expired ? { ...texts, reward: undefined } : texts;
}

export function findInterestLink(slug: string): InterestLink | undefined {
  return INTEREST_LINKS.find((l) => l.slug === slug);
}
