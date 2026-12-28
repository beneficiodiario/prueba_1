import { retention, walletNetworks } from "@/components/legal/legal-data";
import { legal, site } from "@/lib/site";

/**
 * Textos compartidos por la landing, los datos estructurados (JSON-LD) y /llms.txt.
 * Una sola fuente: lo que ve la persona es exactamente lo que leen buscadores e IA.
 * La versión inglesa y el selector por idioma están en `content-i18n.ts`.
 */

export const sectionIds = {
  features: "funciones",
  allFeatures: "todas-las-funciones",
  how: "como-funciona",
  pricing: "precios",
  privacy: "privacidad",
  faq: "preguntas",
} as const;

export const navLinks = [
  { id: sectionIds.features, label: "Qué hace", labelEn: "What it does" },
  { id: sectionIds.how, label: "Cómo funciona", labelEn: "How it works" },
  { id: sectionIds.pricing, label: "Precios", labelEn: "Pricing" },
  { id: sectionIds.privacy, label: "Privacidad", labelEn: "Privacy" },
  { id: sectionIds.faq, label: "Preguntas", labelEn: "FAQ" },
] as const;

export const heroCopy = {
  title: "Tus gastos e inversiones, en un solo flujo",
  lead: `${site.name} apunta tus gastos escaneando el ticket, te dice cuánto valen hoy tus criptomonedas, acciones y ETF y lee el saldo de tus wallets sin pedirte nunca una clave. Gratis y sin rastreadores.`,
} as const;

export const pillars = [
  {
    title: "Escanea el ticket",
    summary:
      "Haz una foto al ticket y el gasto se rellena solo: comercio, importe, fecha y categoría. La lectura se hace en tu propio móvil.",
  },
  {
    title: "Tus inversiones, a precio de hoy",
    summary:
      `Apunta lo que compraste y cuándo. ${site.name} consulta el precio actual de cada criptomoneda, acción o ETF y te enseña cuánto vale ahora y cuánto has ganado o perdido.`,
  },
  {
    title: "Tus wallets, solo lectura",
    summary:
      `Pega la dirección pública de tu Ledger, Trezor o MetaMask y verás su saldo en euros. ${site.name} no puede mover fondos y nunca te pedirá la frase semilla.`,
  },
] as const;

export const steps = [
  {
    title: "Entra con tu correo",
    body: "Escribe tu correo y te enviamos un código de 6 cifras. Al introducirlo entras y, la primera vez, se crea tu cuenta. Sin contraseña que recordar (puedes crear una si quieres) y sin tarjeta: es gratis.",
  },
  {
    title: "Añade o escanea",
    body: "Apunta gastos e ingresos a mano, con una foto del ticket o con el extracto de tu banco, registra tus compras de criptomonedas, acciones y ETF y añade tus wallets con su dirección pública.",
  },
  {
    title: "Mira cómo evoluciona",
    body: "Ve en qué se va tu dinero cada mes, cómo vas con tus presupuestos y cuánto valen hoy tus inversiones, con precios que se actualizan solos.",
  },
] as const;

export const privacyPoints = [
  {
    title: "El ticket se lee en tu móvil",
    body: "El reconocimiento de texto funciona en tu dispositivo. La foto solo se sube cuando guardas el gasto. La lectura con IA es opcional, viene desactivada y solo se usa si la activas tú: entonces la foto se envía, sin metadatos, al proveedor de IA.",
  },
  {
    title: "Una app sin rastreadores",
    body: "Dentro de la app no hay analítica de terceros ni scripts externos, y los anuncios nunca se eligen con tus datos. Solo usa dos cookies, las dos propias: la que mantiene tu sesión iniciada y la que recuerda tu idioma.",
  },
  {
    title: "Fotos sin ubicación",
    body: "Al subir un ticket eliminamos los metadatos de la imagen (EXIF), incluida la ubicación GPS que guardan muchos móviles.",
  },
  {
    title: "Wallets en solo lectura",
    body: "Solo guardamos direcciones públicas o xpub. No existe ningún campo para claves privadas ni frases semilla: no podemos mover tus fondos.",
  },
  {
    title: "Precios sin datos personales",
    body: `Para consultar cotizaciones nuestro servidor envía solo el símbolo del activo (BTC, AAPL…), y para leer una wallet, solo su dirección pública. Tu nombre y tus importes no salen de ${site.name}.`,
  },
  {
    title: "Tus datos, cuando quieras",
    body: "Desde Ajustes, Tus datos, descargas todo en Excel, CSV o JSON, o borras tu cuenta al momento, con fotos de tickets incluidas.",
  },
] as const;

export interface FaqItem {
  question: string;
  answer: string;
}

export const faq: readonly FaqItem[] = [
  {
    question: "¿Es gratis?",
    answer: `Sí. El plan gratis de ${site.name} es ilimitado mientras seguimos construyéndola y se mantiene con anuncios. No vende ni comparte tus datos con anunciantes, y para usarla solo necesitas una dirección de correo. Más adelante habrá dos planes de pago sin anuncios, Investor y Autónomo, siempre opcionales.`,
  },
  {
    question: "¿Necesito contraseña?",
    answer: `No. Escribes tu correo, te enviamos un código de 6 cifras que caduca a los ${retention.accessCodeMinutes} minutos y con él entras; la primera vez se crea tu cuenta. Si lo prefieres, después puedes crear una contraseña en Ajustes, pero es opcional.`,
  },
  {
    question: "¿Dónde se guardan mis datos?",
    answer: `En una base de datos Upstash Redis en la región de Fráncfort (Alemania, Unión Europea), y la aplicación funciona en servidores de Vercel en esa misma región. Ahí se guardan tu cuenta, tus movimientos, inversiones, wallets y preferencias y las fotos de los tickets, recomprimidas y sin ubicación. Los correos con el código de acceso los envía Brevo. Upstash y Vercel son empresas de Estados Unidos; los detalles y las garantías están en la política de privacidad.`,
  },
  {
    question: `¿Quién está detrás de ${site.name}?`,
    answer: `${site.name} es la app de ${legal.ownerName} (${legal.ownerUrl.replace(/^https?:\/\//, "")}), un ${legal.ownerDescription}. Puedes escribirnos a ${legal.email}.`,
  },
  {
    question: "¿Cómo lee los tickets?",
    answer:
      "Haces una foto al ticket y el texto se reconoce en tu propio dispositivo. Con ese texto se proponen el comercio, el importe, la fecha y la categoría, y tú lo revisas antes de guardar; la foto solo se sube a tu cuenta cuando guardas el gasto. Cuando el servicio tiene habilitada la lectura con IA, puedes activarla en Ajustes para una lectura más precisa: viene desactivada y, solo si la activas, la foto se envía sin metadatos a Anthropic para leerla.",
  },
  {
    question: "¿De dónde salen los precios?",
    answer:
      "De fuentes públicas de datos de mercado: CoinGecko para criptomonedas (con Coinbase y Binance como respaldo), Yahoo Finance para acciones, ETF y fondos y los tipos de cambio del Banco Central Europeo (a través de Frankfurter) para convertir divisas. Nuestro servidor solo envía el símbolo del activo. Los precios pueden llegar con retraso o contener errores, así que úsalos como referencia.",
  },
  {
    question: `¿Puede ${site.name} mover mis criptomonedas?`,
    answer:
      `No. Las wallets se añaden en modo solo lectura con su dirección pública (o la xpub de una cuenta). Con esa información solo se puede consultar el saldo; mover fondos exige una clave privada que ${site.name} nunca tiene ni puede pedirte.`,
  },
  {
    question: "¿Qué redes de wallets puedo añadir?",
    answer: `${walletNetworks.length} redes: ${walletNetworks.join(", ")}. Para leer el saldo, nuestro servidor consulta la dirección pública en exploradores y nodos públicos de cada red, sin enviarles tu nombre ni tu correo.`,
  },
  {
    question: "¿Necesito dar mis claves?",
    answer:
      `No. La frase semilla, las claves privadas y las contraseñas de tu banco o de tu exchange no se piden nunca: si alguien te las pide en nombre de ${site.name}, es un intento de fraude. Lo único que puedes añadir, si quieres que tus operaciones lleguen solas, es una clave de solo lectura que creas tú en tu bróker o exchange. Se guarda cifrada y la borras cuando quieras.`,
  },
  {
    question: "¿Puedo usarlo en iPhone y Android?",
    answer:
      `Sí. ${site.name} funciona en el navegador de cualquier móvil, tablet u ordenador y se adapta a la pantalla. En iPhone y Android puedes instalarlo como una app más en la pantalla de inicio.`,
  },
  {
    question: "¿Cómo instalo la app?",
    answer:
      `En iPhone, abre ${site.name} en Safari, toca el botón Compartir y elige Añadir a pantalla de inicio. En Android, ábrelo en Chrome y pulsa Instalar cuando ${site.name} te lo proponga, o abre el menú de los tres puntos y elige Instalar aplicación. También puedes hacerlo desde Ajustes, dentro de la app. Se abrirá a pantalla completa, como cualquier otra app.`,
  },
  {
    question: "¿Puedo exportar o borrar mis datos?",
    answer:
      "Sí, cuando quieras y sin pedir permiso a nadie. En Ajustes, Tus datos, puedes descargar toda tu información en Excel, CSV o JSON y borrar tu cuenta. El borrado es inmediato y definitivo e incluye las fotos de los tickets.",
  },
  {
    question: "¿Es asesoramiento financiero?",
    answer:
      `No. ${site.name} es una herramienta para registrar y consultar tu información. No recomienda inversiones ni da consejos financieros, fiscales o de inversión. En «Links de interés» explica productos de otras empresas, algunos con un enlace de invitación por el que ${legal.ownerName} puede recibir una comisión: que estén ahí no significa que sean adecuados para ti. Las decisiones con tu dinero son tuyas; si necesitas consejo, acude a un profesional autorizado.`,
  },
  {
    question: "¿Quién puede ver mis datos?",
    answer:
      "Solo tú, con tu sesión iniciada, y las personas a las que invites a una cuenta compartida, que ven esa cuenta y nada más. Si conectas un asistente como ChatGPT o Claude, recibe lo que consultes con los permisos que marques, hasta que lo quites. Los códigos de acceso y las contraseñas (si creas una) se guardan protegidos con un hash, nunca en texto legible. Nosotros no compartimos tus movimientos con nadie más.",
  },
] as const;
