import { walletNetworks } from "@/components/legal/legal-data";
import type { Lang } from "@/lib/i18n";
import { routes, site } from "@/lib/site";
import type { FaqItem } from "./content";
import { guidesEn } from "./guides-en";

/**
 * Páginas públicas que explican cada función. De aquí salen las páginas, el sitemap, el pie y los
 * llms.txt. Solo se afirma lo que la app hace hoy: si cambia una función o un límite, cámbialo aquí
 * también en `guides-en.ts`,
 * y actualiza `updated`.
 */

export interface GuideSection {
  title: string;
  paragraphs?: readonly string[];
  steps?: readonly string[];
  list?: readonly string[];
}

export interface Guide {
  path: string;
  /** Nombre corto para el pie y los enlaces. */
  label: string;
  /** Título del buscador: hasta 65 caracteres. */
  title: string;
  /** Descripción del buscador: entre 110 y 165 caracteres. */
  description: string;
  heading: string;
  intro: string;
  updated: string;
  sections: readonly GuideSection[];
  faq: readonly FaqItem[];
}

const UPDATED = "2026-12-15";

export const guides: readonly Guide[] = [
  {
    path: routes.guides.expenses,
    label: "Control de gastos",
    title: `App gratis de control de gastos, sin conectar tu banco · ${site.name}`,
    description:
      "Apunta gastos e ingresos, ponles categoría y presupuesto y mira en qué se va el dinero cada mes. Gratis y sin dar acceso a tu banco.",
    heading: "Control de gastos sin conectar tu banco",
    intro: `${site.name} es una app gratuita para apuntar gastos e ingresos y ver en qué se va tu dinero cada mes. No se conecta a tu banco: los datos los pones tú, a mano, con una foto del ticket o con el extracto que descargas de tu banco.`,
    updated: "2026-12-27",
    sections: [
      {
        title: "Qué puedes llevar",
        list: [
          "Gastos e ingresos con importe, fecha, categoría, comercio, método de pago y nota.",
          "24 categorías ya preparadas y las que quieras crear, con su icono y su color.",
          "Cuentas de banco, ahorro, efectivo y tarjeta, cada una con su saldo, y los traspasos entre ellas.",
          "Cargos mensuales, como el alquiler, un préstamo o una suscripción, con la fecha del próximo cobro y lo que te queda por pagar.",
          "Importes en 65 divisas, con los totales convertidos a tu moneda.",
        ],
      },
      {
        title: "Cómo importar el extracto de tu banco",
        steps: [
          "Descarga los movimientos desde la web de tu banco en Excel, CSV o PDF. Si puedes elegir, mejor Excel o CSV. Un PDF escaneado no sirve: no tiene texto que leer.",
          "En Movimientos, pulsa Importar movimientos y elige el archivo. Se lee en tu dispositivo: solo se envían los movimientos que confirmes.",
          "Comprueba qué columna es la fecha, el concepto y el importe. La app lo propone y tú puedes cambiarlo.",
          "Revisa la lista. Lo que parece repetido viene desmarcado, y la categoría se sugiere si ya habías apuntado algo de ese comercio.",
          "Elige la cuenta, mira cómo queda su saldo y confirma. Puedes deshacer la última importación entera.",
        ],
      },
      {
        title: "Cómo empezar a controlar tus gastos",
        steps: [
          "Crea tu cuenta con tu correo. Te enviamos un código de 6 cifras, sin contraseña obligatoria.",
          "Apunta lo que gastes durante un mes, aunque sean cantidades pequeñas. Con una foto del ticket tardas menos.",
          "Mira el gráfico por categorías y localiza las dos o tres que más pesan.",
          "Pon un presupuesto mensual a esas categorías. La app te avisa en pantalla cuando llegas al 85 % y cuando te pasas.",
        ],
      },
      {
        title: "Qué no hace",
        paragraphs: [
          `${site.name} no se conecta a tu banco: el extracto lo descargas y lo eliges tú cada vez. No lee Norma 43 ni documentos escaneados. Los cargos fijos los das de alta tú: después te enseña cuáles tocan para que los confirmes, o se apuntan solos si lo eliges. Si buscas una app que lea tu cuenta bancaria sola, esta no es la tuya. A cambio, no tienes que dar acceso a tu banco a nadie.`,
        ],
      },
      {
        title: "Tus datos",
        paragraphs: [
          "Dentro de la app no hay rastreadores de terceros y los anuncios no se eligen con tus datos. Desde Ajustes puedes descargar todo en Excel o en JSON, tus movimientos en CSV, o borrar la cuenta.",
        ],
      },
    ],
    faq: [
      {
        question: "¿La app es gratis de verdad?",
        answer: `Sí. El plan gratis de ${site.name} se mantiene con anuncios y no vende tus datos. Para usarla solo necesitas un correo.`,
      },
      {
        question: "¿Tengo que dar las claves de mi banco?",
        answer: "No. La app no se conecta a ningún banco y nunca te pedirá esas claves.",
      },
      {
        question: "¿Funciona sin conexión?",
        answer: "No. Necesitas internet para consultar y guardar tus movimientos.",
      },
      {
        question: "¿Puedo importar los movimientos de mi banco?",
        answer: "Sí, si tu banco te deja descargarlos en Excel, CSV o PDF. Se importan hasta 2.000 de una vez y los revisas antes de guardarlos.",
      },
      {
        question: "¿Puedo pasar mis datos a Excel?",
        answer: "Sí. Desde Ajustes descargas un Excel con una hoja por tema, de todo o del periodo que elijas. En Movimientos puedes exportar solo lo que estás viendo, con los filtros puestos. También hay CSV.",
      },
    ],
  },
  {
    path: routes.guides.receipts,
    label: "Escáner de tickets",
    title: `Escáner de tickets: de la foto al gasto apuntado · ${site.name}`,
    description:
      "Haz una foto al ticket y la app propone comercio, importe, fecha y categoría. El texto se lee en tu dispositivo y tú lo revisas antes de guardar.",
    heading: "Escanea el ticket y el gasto se rellena solo",
    intro: `Con ${site.name} haces una foto al ticket y la app propone el comercio, el importe, la fecha y la categoría. La lectura se hace en tu propio dispositivo y siempre revisas los datos antes de guardar.`,
    updated: UPDATED,
    sections: [
      {
        title: "Cómo se escanea un ticket",
        steps: [
          "Haz una foto desde la app o elige una de la galería. En el ordenador también puedes arrastrarla o pegarla.",
          "La app lee el texto y rellena los campos. La primera vez descarga unos 9 MB para poder leer en tu dispositivo.",
          "Revisa los datos. Los dudosos llevan el aviso «Revisa este dato».",
          "Guarda. La foto queda unida al gasto y puedes borrarla después sin perder el apunte.",
        ],
      },
      {
        title: "Consejos para que lo lea bien",
        list: [
          "Pon el ticket sobre un fondo oscuro y liso, bien estirado.",
          "Haz la foto desde arriba, con luz y sin sombras.",
          "Que se vean enteros el nombre del comercio, la fecha y el total.",
          "Hazla pronto: el papel térmico se borra con el calor y el tiempo.",
        ],
      },
      {
        title: "Qué pasa con la foto",
        paragraphs: [
          "Mientras lees el ticket, la foto no sale de tu dispositivo. Se sube cuando guardas el gasto, comprimida y sin los metadatos que incluyen la ubicación. Se guarda también el texto leído.",
          "Si el servicio ofrece la lectura con IA, viene desactivada. Solo si la activas tú, los tickets difíciles se envían sin metadatos al proveedor de IA para leerlos mejor.",
        ],
      },
      {
        title: "Qué no lee",
        paragraphs: [
          "No admite archivos PDF ni facturas electrónicas, ni lee códigos QR. Cada foto es un ticket y siempre crea un gasto, no un ingreso. Los artículos del ticket se muestran para que los consultes, pero se guarda un solo gasto con el total.",
        ],
      },
    ],
    faq: [
      {
        question: "¿Qué formatos de foto admite?",
        answer: "JPG, PNG y WebP. Las fotos HEIC del iPhone funcionan si tu navegador sabe abrirlas.",
      },
      {
        question: "¿Y si lee mal el importe?",
        answer: "Lo corriges antes de guardar. La app nunca guarda un gasto sin que lo confirmes.",
      },
      {
        question: "¿La foto sirve como justificante?",
        answer:
          "Guárdala como copia personal. Para una garantía, una devolución o un asunto fiscal, conserva el original o la factura: la app no certifica la digitalización.",
      },
      {
        question: "¿Cuántas fotos puedo guardar?",
        answer: "Hasta 120 fotos por persona, o 20 MB en total. Los gastos se conservan aunque borres sus fotos.",
      },
    ],
  },
  {
    path: routes.guides.investments,
    label: "Seguimiento de inversiones",
    title: `Seguimiento de inversiones: acciones, ETF y cripto · ${site.name}`,
    description:
      "Junta tus acciones, ETF, fondos y criptomonedas y mira cuánto valen y cuánto ganas o pierdes. Con wallets en solo lectura y sin dar claves.",
    heading: "Todas tus inversiones, en una sola cartera",
    intro: `${site.name} reúne tus acciones, ETF, fondos y criptomonedas y te dice cuánto valen y cuánto has ganado o perdido. Apuntas tus compras, o importas el archivo de tu bróker, y la app busca los precios. No puede mover tu dinero.`,
    updated: "2026-12-28",
    sections: [
      {
        title: "Cómo se usa",
        steps: [
          "Busca el activo por nombre o símbolo. Un depósito, una letra, un plan de pensiones o un metal se añaden a mano. Los pisos van en Inmuebles, con su hipoteca y su alquiler.",
          "Apunta la compra: fecha, importe y comisión. La app calcula las unidades con el precio de ese día, o pones tú las que tienes.",
          "Mira el valor de la cartera, el reparto por tipo de activo y la evolución desde un mes hasta todo el periodo.",
          "Cuando vendas, registra la venta para ver por separado lo ganado ya cobrado y lo que sigue invertido.",
          "Apunta los dividendos e intereses que cobres. Van aparte, con sus totales por año, y la ganancia no los incluye.",
        ],
      },
      {
        title: "Cómo se calcula la ganancia",
        paragraphs: [
          "La app usa el coste medio de tus compras. Por ejemplo: compras 10 participaciones a 50 € y otras 10 a 70 €. Has pagado 1.200 € por 20, así que tu coste medio es de 60 €. Si ahora cotizan a 66 €, valen 1.320 € y ganas 120 €, un 10 %.",
          "En España, Hacienda aplica otro criterio para acciones y criptomonedas: considera que vendes primero las más antiguas (FIFO). Por eso la cifra de la app no sirve para la declaración de la renta.",
        ],
      },
      {
        title: "Wallets en solo lectura",
        paragraphs: [
          `Pega la dirección pública de tu Ledger, Trezor o MetaMask y verás su saldo. Funciona con ${walletNetworks.length} redes: ${walletNetworks.join(", ")}. Con una dirección pública solo se puede mirar: la app no puede mover fondos y nunca te pedirá la frase semilla.`,
        ],
      },
      {
        title: "De dónde salen los precios",
        paragraphs: [
          "De CoinGecko para criptomonedas y de Yahoo Finance para acciones, ETF y fondos, con los tipos de cambio del Banco Central Europeo. Pueden llegar con retraso: úsalos como referencia, no para decidir una operación al momento.",
        ],
      },
      {
        title: "Qué no hace",
        list: [
          "No compra ni vende por ti.",
          "No prepara informes fiscales.",
          "No recomienda inversiones. Toda inversión puede perder valor.",
        ],
      },
    ],
    faq: [
      {
        question: "¿Puede la app mover mis criptomonedas?",
        answer: "No. Solo usa tu dirección pública, que permite ver el saldo. Para mover fondos hace falta una clave privada, y la app no tiene ningún campo para ella.",
      },
      {
        question: "¿Cada cuánto se actualizan los precios?",
        answer: "Con la pantalla abierta se vuelven a pedir cada dos minutos. El dato de origen puede llevar retraso, sobre todo en bolsa y fondos.",
      },
      {
        question: "¿Puedo importar las operaciones de mi bróker?",
        answer: "Sí, de dos formas. Con el archivo que descargas de Interactive Brokers, Trading 212, DEGIRO, Trade Republic o Bitvavo: antes de guardar nada ves qué se va a apuntar, y puedes deshacerlo. O conectando Interactive Brokers, Trading 212, Indexa Capital, Bitvavo o Bit2Me con una clave de solo lectura que creas tú: las operaciones llegan una vez al día.",
      },
    ],
  },
  {
    path: routes.guides.splits,
    label: "Dividir gastos",
    title: `Dividir gastos entre amigos y saber quién te debe · ${site.name}`,
    description:
      "Reparte una cena, un regalo o un viaje que has pagado tú, a partes iguales o con importes distintos, y apunta quién te ha pagado. Gratis.",
    heading: "Divide un gasto y apunta quién te ha pagado",
    intro: `Has pagado la cena y toca repartir. En ${site.name} escribes el total y los nombres, la app calcula cuánto debe cada uno y tú marcas quién te ha pagado. Los demás no necesitan cuenta ni instalar nada.`,
    updated: "2026-12-27",
    sections: [
      {
        title: "Cómo se divide un gasto",
        steps: [
          "Escribe el concepto, el total y la fecha.",
          "Añade los nombres, hasta 30 personas. Puedes incluirte o dejarte fuera.",
          "Reparte a partes iguales o pon a mano lo que toca a cada uno.",
          "Guarda: el total se apunta como gasto en tus movimientos.",
          "Marca quién te va pagando. Cada pago se apunta como ingreso y ves lo cobrado, lo que falta por cobrar y el total que te deben.",
        ],
      },
      {
        title: "Envía a cada uno su parte con un enlace",
        paragraphs: [
          "Si quieres, crea un enlace y mándalo al grupo. Cada persona lo abre sin registrarse, elige su nombre y ve cuánto le toca. No ve el total ni si los demás han pagado.",
          "Cuando alguien pulsa «Ya he pagado», te avisamos para que lo confirmes. Hasta entonces no se apunta nada. El enlace caduca a los 30 días y puedes anularlo antes.",
        ],
      },
      {
        title: "Ejemplo: una cena de 100 € entre tres",
        paragraphs: [
          "100 entre 3 no da un número exacto: 33,33 € por persona suman 99,99 €. La app reparte el céntimo que falta, así que una persona paga 33,34 € y las otras dos 33,33 €. La suma siempre coincide con el total.",
        ],
      },
      {
        title: "A partes iguales o por consumo",
        paragraphs: [
          "Repartir a partes iguales es lo más rápido cuando todos han tomado algo parecido. Si alguien no bebió o pidió mucho menos, pon los importes a mano: la app comprueba que sumen el total.",
        ],
      },
      {
        title: "Qué no hace",
        list: [
          "Está pensada para gastos que has pagado tú. Si pagáis varios de una misma cuenta, usa una cuenta compartida: se reparte por porcentajes y dice quién debe a quién.",
          "No hay grupos: en un viaje, cada gasto se reparte por separado.",
          "No envía recordatorios ni cobra por ti. El pago lo hacéis por Bizum, transferencia o en efectivo.",
        ],
      },
    ],
    faq: [
      {
        question: "¿Mis amigos tienen que crear una cuenta?",
        answer: "No. Solo escribes su nombre. Si les envías el enlace, ven su parte y pueden avisarte de que ya han pagado, sin registrarse.",
      },
      {
        question: "¿Puedo dividir por porcentajes?",
        answer: "Un gasto suelto, no: hay dos opciones, partes iguales o importes escritos a mano. Los porcentajes están en las cuentas compartidas, y valen para todo lo que se apunta en ellas.",
      },
      {
        question: "¿Se puede pagar desde la app?",
        answer: "No. La app solo lleva la cuenta: marcas tú quién te ha pagado o lo confirmas cuando te avisa.",
      },
    ],
  },
];

export const guidesFor = (lang: Lang): readonly Guide[] => (lang === "en" ? guidesEn : guides);

export const findGuide = (slug: string, lang: Lang = "es"): Guide | undefined => guidesFor(lang).find((guide) => guide.path === `/${slug}`);
