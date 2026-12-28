import { INSTALL_DISMISS_DAYS, INSTALL_DISMISS_KEY } from "@/components/pwa/dismissal";
import { RESOLVED_DAYS } from "@/features/captures/limits";
import { PUSH_ANSWER_KEY, PUSH_LATER_DAYS, PUSH_STORAGE_KEY } from "@/features/notifications/catalog";
import { AUTH_COOKIE_PREFIX } from "@/lib/auth-shared";
import { LANG_COOKIE } from "@/lib/i18n";
import { site } from "@/lib/site";
import { CHAINS } from "@/server/chains/catalog";

/**
 * Datos que alimentan los textos legales, la landing y /llms-full.txt. Edita aquí
 * cuando cambie la infraestructura y se actualizan todos a la vez (el inglés, en `legal-data-i18n.ts`).
 *
 * Quién está detrás (nombre, descripción, web y correo) vive en `legal` de
 * `@/lib/site`: es la única fuente y no hay más datos del titular que publicar.
 */

// ── Plazos que aplica el código ──────────────────────────────────────────────

/**
 * Plazos reales (los comprueba legal-data.test.ts contra src/lib/auth.ts).
 * Si cambias uno en la configuración de acceso, cámbialo también aquí.
 */
export const retention = {
  /** Validez del código de acceso de 6 cifras (ACCESS_CODE_MINUTES). */
  accessCodeMinutes: 10,
  /** Caducidad de la sesión sin uso (session.expiresIn). */
  sessionDays: 30,
  /** Validez del enlace para restablecer la contraseña (resetPasswordTokenExpiresIn). */
  resetLinkHours: 1,
  /** Un asistente conectado que no se usa deja de tener acceso (REFRESH_TOKEN_SECONDS, en src/features/assistants). */
  assistantDays: 30,
  /** Pagos con el móvil ya confirmados o descartados (RESOLVED_DAYS). */
  phonePaymentDays: RESOLVED_DAYS,
} as const;

// ── Infraestructura ──────────────────────────────────────────────────────────

export interface ServiceProvider {
  /** Nombre comercial. */
  name: string;
  /** Sociedad y país de establecimiento. */
  entity: string;
  /** Dónde presta el servicio para esta aplicación. */
  location: string;
  /** Qué hace para la aplicación y qué datos recibe. */
  role: string;
  /** Sociedad establecida fuera del Espacio Económico Europeo. */
  outsideEea: boolean;
}

/** Proveedores que tratan datos personales por cuenta del servicio (encargados del tratamiento). */
export const infrastructureProviders: readonly ServiceProvider[] = [
  {
    name: "Vercel",
    entity: "Vercel Inc., Estados Unidos",
    location: "funciones de servidor en la región de Fráncfort (Alemania, Unión Europea)",
    role: "Ejecuta la aplicación y sirve la web: por su red pasan las peticiones que haces al usarla, con tu dirección IP.",
    outsideEea: true,
  },
  {
    name: "Upstash",
    entity: "Upstash, Inc., Estados Unidos",
    location: "base de datos Redis en la región de Fráncfort (Alemania, Unión Europea)",
    role: "Guarda la base de datos: tu cuenta, tus sesiones, todo lo que introduces en la aplicación, las fotos de los tickets y la foto de perfil.",
    outsideEea: true,
  },
  {
    name: "Brevo",
    entity: "Sendinblue SAS, Francia",
    location: "Unión Europea",
    role: "Envía los correos con el código de acceso y los de restablecimiento de contraseña. Recibe tu dirección de correo y el contenido de ese mensaje.",
    outsideEea: false,
  },
];

/** Proveedor de la lectura de tickets con IA: solo si el servicio la habilita y tú la activas. */
export const aiProvider = {
  name: "Anthropic",
  entity: "Anthropic, PBC, Estados Unidos",
} as const;

/**
 * Quién entrega los avisos en el dispositivo. En la web lo decide el navegador de cada persona
 * (direcciones admitidas en src/features/notifications/devices.ts); en la app de Android, Firebase.
 */
export const pushServices = {
  web: "Google (Chrome, Brave, Opera), Mozilla (Firefox), Apple (Safari) o Microsoft (Edge)",
  android: "Firebase Cloud Messaging, de Google",
} as const;

/**
 * Asistentes externos (src/features/assistants): solo reciben datos si la persona los conecta y
 * únicamente de los permisos que marca. Qué se comparte, con quién y cómo se retira.
 */
export const assistantAccess = [
  "Qué se comparte: lo que consulte de los permisos que marques, uno a uno (patrimonio y saldos, movimientos, recurrentes, objetivos e inversiones). Con el permiso de apuntar, que va aparte, también puede añadir gastos e ingresos. Nunca recibe tu contraseña, tu correo, los nombres de las personas con las que compartes cuentas o gastos (salvo que los escribas tú en un concepto o una nota), tus fotos ni las direcciones de tus wallets.",
  "Con quién: con la empresa del asistente que tú conectas, por ejemplo Anthropic (Claude) u OpenAI (ChatGPT). No trabaja por nuestra cuenta: trata lo que recibe como responsable independiente, según las condiciones que tengas con ella, y puede hacerlo fuera del Espacio Económico Europeo.",
  "Cómo se retira: en Ajustes → Asistentes, en cualquier momento y con efecto inmediato. Lo que ya haya leído queda en el asistente y tienes que borrarlo allí.",
] as const;

/** Qué guarda la base de datos (Upstash Redis). No hay otro almacenamiento de ficheros. */
export const storedData = [
  "tu cuenta: nombre, correo electrónico y, solo si decides crear una, la contraseña transformada en un hash",
  "los códigos de acceso de un solo uso, también como hash, hasta que caducan",
  "tus sesiones iniciadas",
  "gastos e ingresos, categorías, presupuestos, etiquetas y las reglas que crees para ordenarlos",
  "las cuentas de dinero que crees (nombre, tipo, moneda y saldo) y los traspasos entre ellas",
  `si conectas un móvil para apuntar pagos: su nombre, su zona horaria, cuándo se usó por última vez y su código, como hash; y de cada pago que llega, el importe con su moneda, el comercio (o lo que dictes) y la fecha, hasta que lo confirmas o descartas y ${retention.phonePaymentDays} días más, para no repetirlo`,
  "los gastos e ingresos que se repiten y, en hipotecas y préstamos, lo que queda por pagar",
  "tus objetivos de ahorro: nombre, cantidad, fecha y lo que apartas para cada uno",
  "los inmuebles que añadas: nombre, tipo, comunidad autónoma (no pedimos la dirección), precio y fecha de compra, qué parte es tuya, sus valoraciones, la hipoteca y el alquiler",
  "las cuentas que compartes: con quién (el nombre que eligió al unirse), su permiso y su porcentaje, quién apuntó cada movimiento, los pagos entre vosotros que marquéis, a qué cuentas de otras personas te has unido y los enlaces de invitación sin usar, como hash, hasta que se usan o caducan",
  "los gastos que divides: los nombres que escribes, la parte de cada persona, quién ha pagado o dice que ya ha pagado y, si creas un enlace, el nombre y la nota que pones en él, su caducidad y su código, como hash",
  "operaciones de inversión, y los dividendos e intereses que apuntes",
  "si conectas un bróker o un exchange: cuál es, tu clave de solo lectura cifrada, cuándo se leyó, lo que dice que tienes y lo que queda por decidir; y qué operaciones trajo la última importación de un archivo, para poder deshacerla",
  "las direcciones públicas o xpub de tus wallets, con los últimos saldos leídos",
  "tus preferencias",
  "si usas las herramientas de Investor, los ajustes y las alertas que configures en ellas; y, si compras un plan, qué compraste, cuándo, el importe y el identificador del cobro, sin los datos de tu tarjeta",
  "si activas los avisos, de cada dispositivo: la dirección a la que se envían, que le da su navegador o Android, el navegador y el sistema operativo, el idioma y la fecha; y qué avisos se te han enviado ya, para no repetirlos",
  "si conectas un asistente externo: el nombre que da, la dirección a la que vuelve, los permisos que le diste, cuándo lo conectaste y cuándo se usó por última vez, y sus códigos de acceso, como hash, hasta que caducan o se lo retiras",
  "el link que pongas en la vista previa de «Comparte tus links»: solo lo ves tú y se borra a los 30 días de tu último cambio",
  "las fotos de los tickets, recomprimidas y sin metadatos EXIF ni ubicación GPS",
  "tu perfil: nombre público, dirección pública, marco elegido y marcos conseguidos, si es público o privado, qué datos eliges enseñar en él y tu código de invitación",
  "la foto de perfil, si subes una, recortada a 256 × 256 píxeles, recomprimida y sin metadatos EXIF ni ubicación GPS",
  "las invitaciones: quién te invitó, si entraste con un código, y a qué cuentas invitaste tú, solo para contarlas y para borrar ese vínculo cuando se elimina cualquiera de las dos cuentas",
  "las personas a las que bloqueas y desde cuándo, hasta que las desbloquees o se elimine cualquiera de las dos cuentas",
] as const;

// ── Fuentes externas ─────────────────────────────────────────────────────────

/** Fuentes de precios que consulta el servidor (src/server/market y src/features/property). Solo reciben símbolos y códigos de serie. */
export const marketDataSources = [
  "CoinGecko (criptomonedas)",
  "Yahoo Finance (acciones, ETF y fondos)",
  "Frankfurter, con los tipos de referencia del Banco Central Europeo (divisas)",
  "las API públicas de Coinbase y Binance (precios de criptomonedas cuando CoinGecko no responde)",
  "el Instituto Nacional de Estadística, www.ine.es (Índice de Precios de Vivienda, para estimar el valor de un inmueble)",
] as const;

/** Redes de wallets admitidas (src/server/chains/catalog.ts). */
export const walletNetworks: readonly string[] = CHAINS.map((c) => (c.supportsXpub ? `${c.name} (dirección o xpub)` : c.name));

/** Servicios públicos de cadenas de bloques que consulta el servidor (src/server/chains). */
export const chainDataSources = [
  "mempool.space y blockstream.info (Bitcoin)",
  "litecoinspace.org, BlockCypher y Blockchair (Litecoin y Dogecoin)",
  "instancias de Blockscout y nodos RPC públicos de cada red (Ethereum y las demás redes EVM admitidas)",
  "la API pública de Hyperliquid, api.hyperliquid.xyz (saldos del exchange de Hyperliquid)",
  "Hedera Mirror Node (Hedera)",
  "nodos RPC públicos de Solana",
  "servidores públicos del XRP Ledger",
  "TronGrid (Tron)",
] as const;

/** Brókers y exchanges que se pueden conectar, con el servidor al que se pregunta (src/features/connections/server/adapters). */
export const brokerServices = [
  "Interactive Brokers (ndcdyn.interactivebrokers.com)",
  "Trading 212 (live.trading212.com)",
  "Indexa Capital (api.indexacapital.com)",
  "Bitvavo (api.bitvavo.com)",
  "Bit2Me (gateway.bit2me.com)",
] as const;

// ── Cookies y almacenamiento ─────────────────────────────────────────────────

export interface CookieEntry {
  name: string;
  purpose: string;
  type: string;
  duration: string;
  owner: string;
}

const own = `${site.name} (propia)`;

/**
 * Inventario real de cookies y almacenamiento local.
 * Nombre de better-auth 1.7 con `cookiePrefix: "${AUTH_COOKIE_PREFIX}"`; en HTTPS el
 * navegador la recibe con el prefijo de seguridad `__Secure-`. La caché de sesión en
 * cookie (`session_data`) está desactivada en src/lib/auth.ts.
 *
 * No figura la cookie `${AUTH_COOKIE_PREFIX}.state` porque solo existe con un inicio de
 * sesión de terceros (Google o X), que el servicio no ofrece. Si algún día se activa uno,
 * añádela aquí antes de publicarlo.
 */
export const cookieInventory: readonly CookieEntry[] = [
  {
    name: `${AUTH_COOKIE_PREFIX}.session_token`,
    purpose: "Identifica tu sesión iniciada de forma segura (firmada, HttpOnly, SameSite=Lax).",
    type: "Cookie técnica necesaria",
    duration: `${retention.sessionDays} días desde el último uso (se renueva como máximo una vez al día) o hasta que cierres sesión`,
    owner: own,
  },
  {
    name: LANG_COOKIE,
    purpose:
      "Recuerda en qué idioma ves la aplicación en este dispositivo. Solo guarda «es» o «en». Se crea al elegir el idioma, al llegar por un enlace que ya lo indica (/es o /en) o al iniciar sesión.",
    type: "Cookie de personalización (idioma), solicitada por ti",
    duration: "1 año, o hasta que la borres desde el navegador",
    owner: own,
  },
  {
    name: "theme",
    purpose: "Recuerda si prefieres el tema claro u oscuro. Solo existe si lo cambias a mano.",
    type: "Almacenamiento local (localStorage), preferencia solicitada por ti",
    duration: "Hasta que lo borres desde el navegador",
    owner: own,
  },
  {
    name: "contrast",
    purpose: "Recuerda que quieres ver la app en alto contraste. Solo existe mientras lo tienes activado y no se guarda en tu cuenta.",
    type: "Almacenamiento local (localStorage), preferencia solicitada por ti",
    duration: "Hasta que lo desactives o lo borres desde el navegador",
    owner: own,
  },
  {
    name: "cookie-consent",
    purpose: "Guarda tu elección en el aviso de cookies y la fecha en que la tomaste, para no volver a preguntarte.",
    type: "Almacenamiento local (localStorage), técnico necesario",
    duration: "Hasta que lo borres desde el navegador",
    owner: own,
  },
  {
    name: INSTALL_DISMISS_KEY,
    purpose:
      `Recuerda que pulsaste «Ahora no» en la invitación a instalar la app, para no volver a mostrarla durante ${INSTALL_DISMISS_DAYS} días.`,
    type: "Almacenamiento local (localStorage), preferencia solicitada por ti",
    duration: `${INSTALL_DISMISS_DAYS} días; se ignora pasado ese plazo`,
    owner: own,
  },
  {
    name: PUSH_STORAGE_KEY,
    purpose:
      "Recuerda que activaste los avisos en este dispositivo, para renovar su dirección de envío o darla de baja si cierras sesión. No contiene ningún aviso ni tu correo.",
    type: "Almacenamiento local (localStorage), preferencia solicitada por ti",
    duration: "Hasta que apagues los avisos, cierres sesión o lo borres desde el navegador",
    owner: own,
  },
  {
    name: PUSH_ANSWER_KEY,
    purpose:
      `Recuerda si activaste los avisos, los apagaste o pulsaste «Ahora no», para respetarlo cuando vuelvas a entrar. Tras un «Ahora no» se te proponen de nuevo a los ${PUSH_LATER_DAYS} días. Identifica tu cuenta con una huella, sin tu correo ni tu nombre.`,
    type: "Almacenamiento local (localStorage), preferencia solicitada por ti",
    duration: "Hasta que lo borres desde el navegador",
    owner: own,
  },
  {
    name: "controldiario-static-*, controldiario-ocr-*, controldiario-shell-*",
    purpose:
      "Caché del service worker con el código de la app, los iconos, el motor de lectura de tickets y la página sin conexión, para que cargue más rápido. No contiene datos personales ni financieros.",
    type: "Almacenamiento de caché del navegador (Cache Storage), técnico necesario",
    duration: "Hasta que se publique una versión nueva de la app o la borres desde el navegador",
    owner: own,
  },
  {
    // DeviceStore.java
    name: "velora_device",
    purpose:
      "Solo en la app de Android: si pides la huella o la cara al abrirla y cada cuánto, y el idioma de los widgets. Si pones el widget de resumen, también un código que identifica tu cuenta, sin tu correo ni tu nombre, y, solo si eliges verlos, el gasto del mes, tu dinero y su fecha. Se queda en el móvil y no contiene tu sesión.",
    type: "Almacenamiento de la app en tu móvil, preferencia solicitada por ti",
    duration:
      "Lo del widget de resumen, hasta que cierres sesión, elimines la cuenta o quites el widget (los importes, también al ocultarlos). El resto, hasta que borres los datos de la app o la desinstales",
    owner: own,
  },
];

/**
 * Cookies que puede crear la red de anuncios en las guías, si se acepta su mensaje. Nombres y plazos
 * publicados por Google: https://business.safety.google/adscookies/ (revisado el 22-12-2026).
 */
export const adCookies: readonly CookieEntry[] = [
  {
    name: "__gads, __gpi",
    purpose: "Muestran anuncios, miden su resultado y limitan las veces que ves el mismo.",
    type: "Cookie de publicidad",
    duration: "13 meses",
    owner: "Google (AdSense), en el dominio beneficiodiario.com",
  },
  {
    name: "__eoi",
    purpose: "Seguridad: detecta clics y visitas fraudulentos en los anuncios.",
    type: "Cookie de publicidad (seguridad)",
    duration: "6 meses",
    owner: "Google (AdSense), en el dominio beneficiodiario.com",
  },
  {
    name: "IDE, id, DSID",
    purpose: "Eligen y miden los anuncios que ves en distintas webs. Permiten personalizarlos si lo aceptas.",
    type: "Cookie de publicidad de terceros",
    duration: "13 meses (DSID, 2 semanas)",
    owner: "Google, en el dominio doubleclick.net",
  },
  {
    name: "FCCDCF, FCNEC",
    purpose: "Recuerdan lo que elegiste en el mensaje de consentimiento de los anuncios.",
    type: "Cookie técnica del mensaje de consentimiento",
    duration: "13 meses y 1 año",
    owner: "Google, en el dominio beneficiodiario.com",
  },
];
