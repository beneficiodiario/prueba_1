import { MAX_FILE_BYTES, MAX_IMPORT_ROWS, MAX_PDF_BYTES, MAX_PDF_PAGES } from "@/features/transactions/import/limits";
import { RECOGNISED_BANKS, type RecognisedBank } from "@/features/transactions/import/banks";
import type { Lang } from "@/lib/i18n";
import { legal, routes, site } from "@/lib/site";
import { articleUrls, ARTICLES_CONSULTED } from "./article-sources";
import type { Article, ArticleIndexText } from "./article-types";
import { bankArticlesEn, bankIndexEn, bankNotesEn } from "./banks-en";

/**
 * Páginas de bancos compatibles. Qué entidades salen lo decide el importador (`RECOGNISED_BANKS`): aquí
 * solo está lo que hay que contar de cada una. Tienen página las que dan para explicar algo propio; el
 * resto va en el índice, con su nota si la hay. Los pasos de descarga son los que publica cada banco: si
 * no los publica, se dice.
 */

export interface BankArticle extends Article {
  /** Nombre con el que la reconoce el importador. */
  bank: string;
}

const path = (slug: string) => `${routes.banks}/${slug}`;
const mb = (bytes: number) => bytes / (1024 * 1024);
const maxRows = MAX_IMPORT_ROWS.toLocaleString("de");

export const bankIndexEs: ArticleIndexText = {
  label: "Bancos compatibles",
  title: `Bancos compatibles: importa tu extracto sin claves · ${site.name}`,
  description:
    "Qué bancos reconoce Velora al importar movimientos en Excel, CSV o PDF, cómo descargarlos en cada uno y qué hacer si tu archivo no se lee bien.",
  heading: "Bancos cuyos movimientos reconoce Velora",
  intro: `Descargas los movimientos desde la web o la app de tu banco, eliges el archivo en ${site.name} y los revisas antes de guardarlos. No nos conectamos a tu banco ni te pedimos sus claves.`,
  updated: ARTICLES_CONSULTED,
  sections: [
    {
      title: "Cómo está hecho, y qué no hemos probado",
      paragraphs: [
        "Reconocemos cada archivo por los títulos de sus columnas, que hemos sacado de descargas documentadas por otras personas. No lo hemos probado con un extracto real de cada banco, y los bancos cambian sus archivos sin avisar.",
        "Por eso siempre ves los movimientos antes de guardar nada, puedes corregir qué columna es cada cosa y puedes deshacer la última importación entera.",
      ],
    },
    {
      title: "Si tu banco no está en la lista",
      paragraphs: [
        `Prueba igualmente. ${site.name} busca en el archivo la fecha, el concepto y el importe aunque no sepa de qué banco es. Lo único que cambia es que no verás su nombre y que conviene repasar las columnas con más calma.`,
      ],
    },
    {
      title: "Qué archivos puedes elegir",
      list: [
        "Excel (.xlsx y .xls), hojas de cálculo .ods, CSV y otros archivos de texto con columnas.",
        "PDF, si se puede seleccionar su texto. Un PDF no guarda filas ni columnas: las deducimos, así que compara los importes con el documento.",
        `Hasta ${mb(MAX_FILE_BYTES)} MB por archivo, o ${mb(MAX_PDF_BYTES)} MB y ${MAX_PDF_PAGES} páginas si es un PDF. Se importan hasta ${maxRows} movimientos de una vez.`,
        "No leemos Norma 43, documentos escaneados ni archivos con contraseña.",
      ],
    },
    {
      id: "si-no-se-lee",
      title: "Qué hacer si el archivo no se lee bien",
      list: [
        "No encuentra movimientos: comprueba que has descargado la lista de movimientos de la cuenta, con fechas e importes, y no un recibo o un certificado.",
        "Las columnas están cambiadas: en «Columnas del archivo», pulsa «Corregir» y elige cuál es la fecha, cuál el concepto y cuál el importe.",
        "Los gastos salen como ingresos: ahí mismo, activa «Los importes positivos son gastos». Pasa en algunos extractos de tarjeta.",
        "Tiene contraseña: ábrelo, guarda una copia sin ella y elige esa copia.",
        "Pesa demasiado o tarda mucho: descarga un periodo más corto.",
        "Es un PDF y falla: descarga lo mismo en Excel o CSV, si tu banco te deja.",
      ],
      after: [
        `Si nada de esto funciona, escríbenos a ${legal.email} y dinos qué banco es y qué títulos llevan las columnas. No nos envíes el extracto: ahí van tus datos.`,
      ],
    },
  ],
  faq: [
    {
      question: `¿${site.name} tiene un acuerdo con estos bancos?`,
      answer: "No. No tenemos relación con ninguno. Sus nombres salen aquí solo para que encuentres tu archivo.",
    },
    {
      question: "¿Se sube mi extracto a internet?",
      answer: `No. El archivo se lee en tu dispositivo. A ${site.name} solo llegan los movimientos que marcas y confirmas.`,
    },
    {
      question: "¿Y si importo dos veces el mismo mes?",
      answer: "Lo que coincide con algo que ya tenías sale desmarcado y con un aviso. Revísalo antes de confirmar: dos compras iguales el mismo día también pueden parecer una repetición.",
    },
  ],
};

/** Lo que hay que saber de las entidades sin página propia. */
export const bankNotesEs: Readonly<Record<string, string>> = {
  Sabadell:
    "Reconocemos la descarga que lleva «F. Operativa» y dos columnas de referencia. En su web pública no hemos encontrado los pasos actuales para descargarla.",
  Bankinter:
    "Si el archivo empieza con una tabla de movimientos sin contabilizar, la saltamos y leemos la siguiente. Su ayuda pública para particulares no explica cómo descargarlos en Excel.",
};

export const bankArticlesEs: readonly BankArticle[] = [
  {
    path: path("bbva"),
    bank: "BBVA",
    label: "BBVA",
    title: `Importar los movimientos de BBVA desde Excel · ${site.name}`,
    description:
      "Cómo llevar los movimientos de tu cuenta de BBVA a Velora: qué fecha se usa, qué columnas se leen y por qué las observaciones no se guardan.",
    heading: "Importa tus movimientos de BBVA",
    summary: "Excel con dos fechas. Usamos la de la operación y no guardamos las observaciones.",
    intro: `Con el Excel de movimientos de tu cuenta de BBVA, ${site.name} sabe qué columna es cada cosa. Te contamos qué se guarda y, sobre todo, qué se queda fuera.`,
    updated: ARTICLES_CONSULTED,
    sections: [
      {
        title: "Cómo descargarlos de BBVA",
        paragraphs: [
          "BBVA explica en su web el camino general para sacar un extracto, y avisa de que los nombres y el formato pueden variar. No detalla qué botones hay que pulsar para sacar un Excel de una cuenta personal, así que nos quedamos en lo que sí dice:",
        ],
        steps: ["Entra en la web o en la app y elige la cuenta.", "Abre los movimientos y marca el periodo que quieres.", "Usa la opción de descarga. Si te deja elegir, mejor Excel que PDF."],
      },
      {
        title: `Cómo los importas en ${site.name}`,
        steps: [
          "En Movimientos, pulsa «Importar movimientos» y elige el Excel tal como lo has descargado. No hace falta borrar las filas de arriba ni la primera columna vacía.",
          "Si lo reconoce, verás «BBVA» junto al nombre del archivo.",
          "Repasa las categorías, elige la cuenta y confirma.",
        ],
      },
      {
        title: "Qué hacemos con cada columna",
        list: [
          "«Fecha» es el día del movimiento. «F.Valor», que puede ser otro día, no se usa.",
          "«Concepto» queda como nombre y «Movimiento», como nota.",
          "«Disponible» se lee como el saldo que quedó. Nos ayuda a ver si una fila está repetida dentro del archivo.",
          "«Observaciones» no se guarda: a veces lleva el número de la tarjeta.",
        ],
      },
    ],
    faq: [
      {
        question: "¿Puedo importar el PDF de BBVA?",
        answer: "Puedes probar si el texto se puede seleccionar. En un PDF hay que deducir las filas y las columnas, así que compara los importes antes de confirmar.",
      },
      {
        question: "He perdido las observaciones, ¿puedo recuperarlas?",
        answer: "No desde la importación. Si alguna te hace falta, cópiala a mano en la nota de ese movimiento, sin el número de la tarjeta.",
      },
    ],
    sources: [{ label: "Extracto bancario: cómo solicitarlo o descargarlo (BBVA)", url: articleUrls.bbva }],
    related: [path("santander"), routes.comparisons.connection],
  },
  {
    path: path("santander"),
    bank: "Santander",
    label: "Santander",
    title: `Importar movimientos del Santander a una app · ${site.name}`,
    description:
      "Descarga los movimientos de tu cuenta del Santander en Excel desde la web o la app e impórtalos en Velora. Qué archivos reconoce y hasta cuándo puedes ir atrás.",
    heading: "Importa tus movimientos del Santander",
    summary: "Dos archivos distintos con los mismos datos. El banco deja ir dos años atrás.",
    intro: `El Santander te deja descargar los movimientos en Excel o PDF. ${site.name} reconoce dos versiones de ese Excel, que llevan los mismos datos con títulos distintos.`,
    updated: ARTICLES_CONSULTED,
    sections: [
      {
        title: "Cómo descargarlos desde la web",
        steps: [
          "Entra en «Acceso clientes» con tu documento y tu clave.",
          "Elige la cuenta. Con la lupa puedes filtrar las fechas.",
          "Pulsa la flecha vertical y elige Excel o PDF. Para importarlos, mejor Excel.",
        ],
      },
      {
        title: "Cómo descargarlos desde la app",
        steps: ["En la posición global, elige la cuenta.", "Pulsa «Filtros».", "Pulsa «Descargar» y guarda el archivo donde luego lo encuentres."],
        after: ["El banco solo enseña los movimientos de los dos últimos años. Para los anteriores te envía a tu oficina."],
      },
      {
        title: `Qué hace ${site.name} con el archivo`,
        list: [
          "Usa la fecha de operación como día del movimiento, no la fecha valor.",
          "El comercio puede venir mezclado con otras palabras en el concepto. Al buscar la categoría no tenemos en cuenta los números ni palabras como «compra» o «tarjeta».",
          "Una de las dos versiones se distingue por el nombre de la hoja, «Movimientos de tu cuenta». Si la abres y le cambias el nombre, se leerá igual, pero no verás «Santander» en la pantalla.",
        ],
      },
      {
        title: "Los pasos en la app",
        steps: [
          "Ve a Movimientos, pulsa «Importar movimientos» y elige el Excel.",
          "Mira que el primer movimiento y el último coincidan con los del banco.",
          "Elige la cuenta donde se guardan. Verás su saldo antes y después de importar.",
        ],
      },
    ],
    faq: [
      {
        question: "Tengo una cuenta de empresa, ¿es igual?",
        answer: "La descarga está en otro sitio: en la banca online de empresas, dentro de Tesorería. No sabemos si el archivo es el mismo, así que comprueba las columnas al importarlo.",
      },
      {
        question: "¿Cómo guardo un historial de más de dos años?",
        answer: `Importa ahora los dos que te deja descargar y ve añadiendo los siguientes. Lo que ya está en ${site.name} no depende de lo que enseñe el banco.`,
      },
    ],
    sources: [{ label: "Cómo consultar y descargar los movimientos de una cuenta (Banco Santander)", url: articleUrls.santander }],
    related: [path("bbva"), path("caixabank"), routes.comparisons.manual],
  },
  {
    path: path("caixabank"),
    bank: "CaixaBank",
    label: "CaixaBank",
    title: `Importar movimientos de CaixaBank: qué archivo usar · ${site.name}`,
    description:
      "CaixaBank ofrece varios archivos de movimientos. Cuáles reconoce Velora, dónde está tu cuenta en CaixaBankNow y por qué no sirve el Cuaderno 43.",
    heading: "Importa tus movimientos de CaixaBank",
    summary: "Reconocemos el archivo corto y el detallado. El Cuaderno 43 no se lee.",
    intro: `De una cuenta de CaixaBank pueden salir archivos muy distintos. ${site.name} reconoce dos: uno corto, de seis columnas, y otro detallado, con más de veinte.`,
    updated: ARTICLES_CONSULTED,
    sections: [
      {
        title: "Dónde están en CaixaBankNow",
        steps: [
          "Entra en CaixaBankNow, ve a «Cuentas» y luego a «Mis cuentas».",
          "Elige la cuenta. Verás los últimos 20 movimientos.",
          "Con «Buscar movimientos» marcas las fechas que quieres.",
        ],
        after: [
          "CaixaBank dice que el extracto se puede descargar en varios formatos, pero su ayuda pública no indica qué botón hay que pulsar. Si te da a elegir, busca Excel o CSV.",
        ],
      },
      {
        title: "Los dos archivos que reconocemos",
        list: [
          "El corto trae un solo importe con signo. «Movimiento» queda como nombre y «Más datos», como nota.",
          "El detallado separa los ingresos y los gastos en dos columnas, y nosotros los juntamos. Sus conceptos «común» y «propio» son códigos, así que el nombre sale del primer concepto complementario y la nota, del segundo.",
        ],
      },
      {
        title: "El Cuaderno 43 es otra cosa",
        paragraphs: [
          `La banca de empresas tiene un apartado, «Descargar ficheros», con archivos pensados para programas de contabilidad. Entre ellos está el Cuaderno 43, que también se llama Norma 43. ${site.name} no los lee. Si tu archivo no tiene títulos y son líneas largas de números, es uno de esos.`,
        ],
      },
      {
        title: `Cómo los traes a ${site.name}`,
        steps: [
          "Abre Movimientos y pulsa «Importar movimientos».",
          "Elige el archivo y comprueba que los gastos salen como gastos, sobre todo si es el detallado.",
          "Elige la cuenta, mira cómo queda el saldo y confirma.",
        ],
      },
    ],
    faq: [
      {
        question: "¿Cuál de los dos archivos es mejor?",
        answer: "El corto, si puedes elegir: el texto de cada movimiento se entiende mejor. El detallado merece la pena si necesitas el número de cuenta y las referencias en tu ordenador.",
      },
      {
        question: "También tengo imagin, ¿uso esta página?",
        answer: "No. Los movimientos de imagin se sacan desde su app y su archivo es distinto. Tiene su propia página.",
      },
    ],
    sources: [
      { label: "Dónde consultar el saldo y los movimientos de mis cuentas (CaixaBank)", url: articleUrls.caixabankAccounts },
      { label: "Qué es un extracto bancario y cómo descargarlo (CaixaBank)", url: articleUrls.caixabankStatement },
      { label: "Recepción de ficheros en la banca de empresas (CaixaBank)", url: articleUrls.caixabankFiles },
    ],
    related: [path("imagin"), path("santander"), routes.comparisons.spreadsheet],
  },
  {
    path: path("imagin"),
    bank: "imagin",
    label: "imagin",
    title: `Extraer los movimientos de imagin e importarlos · ${site.name}`,
    description:
      "Dónde está «extraer movimientos» en la app de imagin, qué formato elegir y cómo quedan en Velora los cuatro datos que trae el archivo.",
    heading: "Importa tus movimientos de imagin",
    summary: "Se extraen desde la app. El archivo es corto: concepto, fecha, importe y saldo.",
    intro: `Los movimientos de imagin se sacan desde el móvil. El archivo solo lleva cuatro columnas, así que se importa rápido, pero trae menos pistas sobre cada gasto.`,
    updated: ARTICLES_CONSULTED,
    sections: [
      {
        title: "Cómo sacarlos de la app de imagin",
        steps: [
          "En la pantalla de inicio, abre el menú contextual.",
          "Elige la opción de extraer movimientos.",
          "Marca las fechas y el formato. Su ayuda no dice qué formatos hay: si ves CSV o Excel, elige uno de esos.",
        ],
      },
      {
        title: "Del móvil a la app",
        steps: [
          "Guarda el archivo en tu móvil. No hace falta pasarlo al ordenador.",
          `Abre ${site.name}, ve a Movimientos y pulsa «Importar movimientos».`,
          "Búscalo entre tus archivos y elígelo.",
          "Repasa las categorías antes de confirmar.",
        ],
      },
      {
        title: "Lo que trae y lo que no",
        list: [
          "Trae el concepto, la fecha, el importe y el saldo.",
          "No trae fecha valor, notas ni categorías. La primera vez tendrás que elegir la categoría de cada comercio. Después, la app propone la que ya usaste.",
          "Como lleva el saldo, dos cafés iguales el mismo día no se confunden: el saldo de cada fila es distinto.",
        ],
      },
    ],
    faq: [
      {
        question: "¿imagin y CaixaBank usan el mismo archivo?",
        answer: "No. El de imagin tiene cuatro columnas y los de CaixaBank, seis o más de veinte. Los distinguimos por los títulos y no tienes que indicar nada.",
      },
      {
        question: "El archivo no me sale con el nombre de imagin, ¿pasa algo?",
        answer: "No. Significa que los títulos no son los que conocemos. Mira que la fecha, el concepto y el importe estén en su sitio y sigue adelante.",
      },
    ],
    sources: [{ label: "Preguntas frecuentes: cómo consultar mi extracto de movimientos (imagin)", url: articleUrls.imagin }],
    related: [path("caixabank"), path("revolut"), routes.guides.receipts],
  },
  {
    path: path("ing"),
    bank: "ING",
    label: "ING",
    title: `Exportar los movimientos de ING a Excel e importarlos · ${site.name}`,
    description:
      "Dónde está el botón de Excel de ING, qué hacer con el tope de 250 movimientos por descarga y cómo quedan sus categorías y comentarios en Velora.",
    heading: "Importa tus movimientos de ING",
    summary: "Se exportan desde el ordenador, de 250 en 250. Trae categorías y comentarios.",
    intro: `ING deja exportar los movimientos a Excel desde el ordenador, con un tope de 250 por descarga. ${site.name} aprovecha los comentarios que hayas escrito y, cuando puede, las categorías.`,
    updated: ARTICLES_CONSULTED,
    sections: [
      {
        title: "Cómo exportarlos desde ING",
        steps: [
          "Entra en tu Área Clientes desde un ordenador y abre la página de la cuenta.",
          "Pulsa el icono de Excel, justo encima de la lista de movimientos.",
          "Si da error, elige menos días: solo se descargan 250 movimientos de una vez.",
        ],
      },
      {
        title: "Si tienes más de 250 movimientos",
        paragraphs: [
          "Descarga varios archivos, por ejemplo uno por trimestre, e impórtalos de uno en uno. Si dos archivos comparten algún día, lo repetido sale desmarcado en el segundo.",
          "Repasa cada archivo antes de pasar al siguiente. Solo se puede deshacer la última importación.",
        ],
      },
      {
        title: "Qué pasa con las categorías de ING",
        list: [
          `Si una categoría de ING se llama igual que una tuya de ${site.name}, se pone sola. Si no, la eliges tú y la app la recuerda para ese comercio.`,
          "La subcategoría no se guarda.",
          "El comentario que escribiste en ING pasa a ser la nota del movimiento.",
          "El archivo solo trae la fecha valor. En algún movimiento puede no ser el día en que pagaste.",
        ],
      },
      {
        title: `Los pasos en ${site.name}`,
        steps: ["En Movimientos, pulsa «Importar movimientos» y elige el Excel.", "Comprueba las categorías que han venido de ING.", "Elige la cuenta y confirma. Luego, el siguiente archivo."],
      },
    ],
    faq: [
      {
        question: "¿Puedo hacerlo desde el móvil?",
        answer: "ING explica la exportación a Excel solo desde el ordenador. El archivo, una vez descargado, sí puedes importarlo desde el móvil.",
      },
      {
        question: "Mi Excel no trae el saldo, ¿sirve?",
        answer: "Sí. Algunas descargas de ING no lo llevan y también las reconocemos. Eso sí, sin el saldo no podemos saber si dos filas iguales son una repetición, así que échales un vistazo.",
      },
    ],
    sources: [{ label: "Preguntas frecuentes sobre movimientos (ING)", url: articleUrls.ing }],
    related: [path("n26"), path("unicaja"), routes.comparisons.manual],
  },
  {
    path: path("unicaja"),
    bank: "Unicaja",
    label: "Unicaja",
    title: `Descargar movimientos de Unicaja e importarlos · ${site.name}`,
    description:
      "En Unicaja puedes descargar los movimientos o imprimirlos en PDF, y no es lo mismo. Qué opción elegir y qué columnas lee Velora de tu cuenta.",
    heading: "Importa tus movimientos de Unicaja",
    summary: "Mejor «descargar» que «imprimir»: lo segundo da un PDF.",
    intro: `El menú de movimientos de Unicaja tiene dos opciones que se parecen: una los descarga y otra los imprime. Para llevarlos a ${site.name} te interesa la primera.`,
    updated: ARTICLES_CONSULTED,
    sections: [
      {
        title: "Cómo descargarlos de Unicaja",
        steps: [
          "En la banca digital, abre «Movimientos» desde el menú principal.",
          "Elige la cuenta.",
          "Pulsa «Más», el icono de los tres puntos, y elige la opción de descargar los movimientos.",
        ],
        after: ["Su guía no dice en qué formato se descargan. Nosotros reconocemos los títulos de su Excel y su CSV."],
      },
      {
        title: "Por qué no conviene «Imprimir»",
        paragraphs: [
          "La opción «Imprimir» genera un informe en PDF. Se puede intentar leer, pero un PDF no guarda filas ni columnas y hay que deducirlas. Con el otro archivo no hay nada que adivinar.",
        ],
      },
      {
        title: `Qué lee ${site.name}`,
        list: [
          "La fecha de operación, el concepto, el importe con su divisa y el saldo.",
          "La categoría, en las descargas que la traen y solo si se llama igual que una de las tuyas.",
          "La oficina, el número de movimiento y los códigos de devolución no se guardan. Si un recibo devuelto te importa, escribe el motivo en la nota.",
        ],
      },
      {
        title: "Cómo importarlos",
        steps: [
          "Pulsa «Importar movimientos» en la pantalla de Movimientos.",
          "Elige el archivo. La divisa aparece dos veces, junto al importe y junto al saldo, y no hay que quitar ninguna.",
          "Revisa la lista, elige la cuenta y confirma.",
        ],
      },
    ],
    faq: [
      {
        question: "¿Las cuentas que venían de otra entidad también sirven?",
        answer: "Si las ves en la banca digital de Unicaja y el archivo lleva los mismos títulos, sí. Los tienes en esta página para compararlos.",
      },
      {
        question: "¿Un recibo devuelto sale dos veces?",
        answer: "Lo normal es que salgan dos movimientos, el cargo y su devolución, uno en negativo y otro en positivo. Los dos se importan y se compensan en el saldo.",
      },
    ],
    sources: [
      { label: "Guía de la banca digital: movimientos (Unicaja)", url: articleUrls.unicajaMovements },
      { label: "Guía de la banca digital: imprimir el listado de movimientos (Unicaja)", url: articleUrls.unicajaPrint },
    ],
    related: [path("ibercaja"), path("abanca"), routes.guides.expenses],
  },
  {
    path: path("abanca"),
    bank: "Abanca",
    label: "Abanca",
    title: `Importar movimientos de Abanca: qué formato elegir · ${site.name}`,
    description:
      "Abanca ofrece Excel, CSV, Money, Norma 43 y PDF. Cuál te sirve para Velora, cómo exportar desde el móvil y qué pasa con la tarjeta de crédito.",
    heading: "Importa tus movimientos de Abanca",
    summary: "De sus cinco formatos, elige Excel. También se exporta desde el móvil.",
    intro: `Abanca es de las que más formatos ofrece, y eso puede liar. Para ${site.name}, elige Excel o CSV y olvídate del resto.`,
    updated: ARTICLES_CONSULTED,
    sections: [
      {
        title: "Desde el ordenador",
        steps: [
          "En la banca electrónica, entra en «Cuentas» y marca las fechas.",
          "Elige el formato del resultado: Excel.",
          "También puedes seleccionar movimientos en la lista y pulsar «descargar», que da Excel CSV o PDF.",
        ],
      },
      {
        title: "Desde el móvil",
        steps: ["Marca las fechas que quieres ver.", "Pulsa «Compartir» y después «Exportar movimientos». Se descarga en Excel."],
      },
      {
        title: "Qué formatos no sirven",
        list: [
          "Microsoft Money, en sus dos versiones (OFC y OFX): no las leemos.",
          "Norma 43: tampoco.",
          "PDF: se puede intentar, pero teniendo el Excel no compensa.",
        ],
      },
      {
        title: `Qué hace ${site.name} con tres fechas`,
        paragraphs: [
          "El archivo de Abanca trae fecha valor, fecha contable y fecha de operación. Usamos la de operación, que es la más cercana al día en que pagaste. La descripción queda como nombre y el tipo de operación, como nota.",
        ],
      },
      {
        title: "Cómo importarlos",
        steps: ["Ve a Movimientos y pulsa «Importar movimientos».", "Elige el archivo y mira que las fechas sean las que esperas.", "Elige la cuenta y confirma."],
      },
    ],
    faq: [
      {
        question: "¿Dónde están mis compras con la tarjeta de crédito?",
        answer: "No salen en los movimientos de la cuenta. Abanca las pone en el extracto de la tarjeta, que está en el buzón. En la cuenta solo verás el cargo del total.",
      },
      {
        question: "¿Importo la tarjeta y también el cargo del total?",
        answer: "Las dos cosas a la vez no, porque contarías el mismo gasto dos veces. Si importas las compras de la tarjeta, desmarca el cargo del total.",
      },
    ],
    sources: [
      { label: "Cómo solicitar el extracto de movimientos de mi cuenta (Abanca)", url: articleUrls.abancaStatement },
      { label: "Centro de ayuda: cuentas (Abanca)", url: articleUrls.abancaAccounts },
    ],
    related: [path("unicaja"), path("ibercaja"), routes.comparisons.connection],
  },
  {
    path: path("ibercaja"),
    bank: "Ibercaja",
    label: "Ibercaja",
    title: `Importar los movimientos de Ibercaja en Excel · ${site.name}`,
    description:
      "Ibercaja deja descargar hasta diez años de movimientos en Excel. Dónde están y por qué en Velora el comercio sale de la descripción y no del concepto.",
    heading: "Importa tus movimientos de Ibercaja",
    summary: "Hasta diez años en Excel. El comercio está en la descripción, no en el concepto.",
    intro: `En los archivos de Ibercaja, la columna «Concepto» no dice dónde has comprado, sino cómo has pagado. ${site.name} lo tiene en cuenta para que cada gasto salga con el nombre del comercio.`,
    updated: ARTICLES_CONSULTED,
    sections: [
      {
        title: "Cómo descargarlos de Ibercaja",
        steps: ["Entra en tu banca digital y ve a «Cuentas» y a «Mis cuentas».", "Abre «Movimientos».", "Descárgalos en Excel. El banco dice que puedes pedir los de los últimos diez años."],
        after: ["Ibercaja lo explica en la ayuda de su banca digital para empresas. No hemos encontrado una página igual para particulares, así que algún menú puede llamarse de otra forma."],
      },
      {
        title: "El concepto y la descripción, del revés",
        paragraphs: [
          "Una compra puede venir con «TARJETA VISA» en el concepto y el nombre de la tienda en la descripción. Si usáramos el concepto, todas tus compras se llamarían igual y no podríamos proponerte una categoría.",
          "Por eso el nombre del movimiento es la descripción, y el concepto queda como nota.",
        ],
      },
      {
        title: "Si te traes varios años",
        list: [
          `Se importan hasta ${maxRows} movimientos de una vez. Si hay más, vuelve a abrir el mismo archivo al terminar: los que ya están salen como repetidos.`,
          "Empieza por el año en curso. Con sus comercios ya clasificados, los años anteriores salen casi hechos.",
          "Al importar te preguntamos si los movimientos ya están en el saldo de la cuenta. Con los antiguos, responde «Todos» y el saldo de hoy no cambiará.",
        ],
      },
      {
        title: "Cómo importarlos",
        steps: ["En Movimientos, pulsa «Importar movimientos».", "Elige el Excel y comprueba que los nombres son de comercios.", "Elige la cuenta, responde si ya estaban en el saldo y confirma."],
      },
    ],
    faq: [
      {
        question: "Me salen todos los gastos con el mismo nombre, ¿qué hago?",
        answer: "El archivo tendrá otros títulos y no lo hemos reconocido. En «Columnas del archivo», pulsa «Corregir» y elige «Descripción» como concepto.",
      },
      {
        question: "¿Se guarda la referencia de cada movimiento?",
        answer: "No. Ni la referencia ni el número de orden. Si los necesitas, conserva el Excel.",
      },
    ],
    sources: [{ label: "Gestión de correspondencia en la banca digital de empresas (Ibercaja)", url: articleUrls.ibercaja }],
    related: [path("unicaja"), path("santander"), routes.comparisons.spreadsheet],
  },
  {
    path: path("n26"),
    bank: "N26",
    label: "N26",
    title: `Descargar el CSV de N26 e importarlo en una app · ${site.name}`,
    description:
      "El CSV de N26 se descarga desde la web, no desde la app. Pasos, diferencias con el extracto mensual en PDF y qué hacer con los Espacios en Velora.",
    heading: "Importa tus movimientos de N26",
    summary: "CSV desde la web. No lleva saldo, así que hay que mirar más los repetidos.",
    intro: `N26 da dos documentos: el extracto mensual, solo en PDF, y el informe de actividad, que también sale en CSV. Para ${site.name} te interesa el segundo.`,
    updated: ARTICLES_CONSULTED,
    sections: [
      {
        title: "Cómo descargar el CSV",
        steps: [
          "Entra en N26 desde la web y, en «Inicio», elige la cuenta o el Espacio.",
          "Pulsa «Descargas».",
          "En «Actividad de la cuenta», pon la fecha de inicio y la de fin.",
          "Elige CSV y pulsa «Descargar».",
        ],
      },
      {
        title: "Cuidado con los repetidos",
        paragraphs: [
          "El CSV de N26 no lleva el saldo que queda después de cada movimiento. Sin ese dato, dos filas iguales pueden ser dos compras de verdad, así que no damos ninguna por repetida dentro del archivo.",
          `Lo que sí comparamos es el archivo con lo que ya tenías en ${site.name}: si algo coincide, sale desmarcado.`,
        ],
      },
      {
        title: "Qué se guarda",
        list: [
          "El nombre de la otra parte (Partner Name) como comercio y la referencia del pago como nota. El archivo viene en inglés, pero no tienes que traducir nada.",
          "El importe en euros. Si pagaste en otra moneda, el importe original y el cambio no se guardan.",
          "El IBAN de la otra persona tampoco se guarda.",
        ],
      },
      {
        title: "Cómo importarlo",
        steps: ["Abre Movimientos y pulsa «Importar movimientos».", "Elige el CSV. No lo abras antes con Excel: al guardarlo puede cambiar las fechas y los decimales.", "Revisa, elige la cuenta y confirma."],
      },
    ],
    faq: [
      {
        question: "¿Qué hago con los Espacios?",
        answer: `N26 los descarga por separado. Lo más claro es crear una cuenta en ${site.name} para cada Espacio y apuntar como traspasos el dinero que mueves entre ellos, para que no cuente como gasto.`,
      },
      {
        question: "Solo tengo los extractos en PDF, ¿sirven?",
        answer: "Puedes probar, porque llevan texto. Pero si todavía tienes la cuenta, el CSV te ahorra repasar cada importe.",
      },
    ],
    sources: [{ label: "Cómo descargar el extracto bancario (N26)", url: articleUrls.n26 }],
    related: [path("revolut"), path("wise"), routes.comparisons.connection],
  },
  {
    path: path("revolut"),
    bank: "Revolut",
    label: "Revolut",
    title: `Extracto de Revolut en Excel: cómo importarlo · ${site.name}`,
    description:
      "Saca el extracto de Revolut en Excel desde la app e impórtalo en Velora. Qué pasa con las comisiones, las divisas y los pagos que no se completaron.",
    heading: "Importa tus movimientos de Revolut",
    summary: "Un extracto por moneda. Ojo con las comisiones, que van en otra columna.",
    intro: `El extracto de Revolut mezcla pagos completados con otros que no llegaron a salir, y puede traer varios productos. ${site.name} separa lo que cuenta de lo que no.`,
    updated: ARTICLES_CONSULTED,
    sections: [
      {
        title: "Cómo sacar el extracto de la app",
        steps: [
          "En «Inicio», pulsa «Cuentas», debajo de tu saldo, y elige la moneda.",
          "Pulsa «Más» (los tres puntos) y después «Extracto».",
          "Elige las fechas y el tipo de documento: Excel.",
          "Pulsa «Generar» y guarda el archivo.",
        ],
      },
      {
        title: "Lo que dejamos fuera",
        list: [
          "Los pagos en curso, cancelados, rechazados o devueltos antes de completarse. Están en «Con error», con el motivo.",
          "Las comisiones. Revolut las pone en su propia columna y no las sumamos al gasto. Si has pagado alguna, apúntala a mano o el saldo no cuadrará.",
        ],
      },
      {
        title: "Una moneda y un producto cada vez",
        paragraphs: [
          `Cada cuenta de ${site.name} tiene una sola moneda. Si el archivo trae otra, esos movimientos se quedan fuera y te avisamos de cuántos son.`,
          "La columna «Producto» separa tu cuenta de otros saldos, como los de ahorro. Cada uno lleva su propio saldo, así que la app te pide que importes uno cada vez.",
        ],
      },
      {
        title: "Cómo importarlo",
        steps: [
          "Crea antes una cuenta con la misma moneda que el extracto, si no la tienes.",
          "En Movimientos, pulsa «Importar movimientos» y elige el archivo. Reconocemos la versión en español y la que viene en inglés.",
          "Elige el producto en «Cuenta del archivo», revisa la lista y confirma.",
        ],
      },
    ],
    faq: [
      {
        question: "Hay letras raras en lugar de tildes, ¿se arreglan?",
        answer: "Sí, en los títulos y en los textos. Es un fallo conocido de algunos archivos y lo corregimos al leerlos.",
      },
      {
        question: "¿Los cambios de divisa cuentan como gasto?",
        answer: "Al importarlos salen como un gasto en una moneda y un ingreso en la otra. Si tienes las dos cuentas en la app, desmárcalos y apunta un traspaso.",
      },
    ],
    sources: [{ label: "Descarga un extracto de cuenta en una divisa específica (Revolut)", url: articleUrls.revolut }],
    related: [path("wise"), path("n26"), routes.guides.investments],
  },
  {
    path: path("wise"),
    bank: "Wise",
    label: "Wise",
    title: `Descargar el extracto de Wise en CSV e importarlo · ${site.name}`,
    description:
      "Wise ofrece hasta seis formatos de extracto. Cuál elegir para Velora, cómo bajar más de un año y qué hacer si tienes dinero en varias divisas.",
    heading: "Importa tus movimientos de Wise",
    summary: "Elige CSV. Cada extracto cubre 365 días como mucho y una divisa.",
    intro: `En Wise eliges la divisa, el periodo y el formato. Para ${site.name} pide el CSV de cada divisa: es el archivo que conocemos.`,
    updated: ARTICLES_CONSULTED,
    sections: [
      {
        title: "Cómo descargar el extracto",
        steps: [
          "Pulsa la divisa o el bote que quieres.",
          "Abre los tres puntos de arriba a la derecha y elige «Informes y extractos».",
          "Elige el extracto, las fechas y el formato CSV. Si te deja elegir idioma, prueba primero con inglés: los títulos que conocemos están en ese idioma.",
          "Puede que Wise te pida tu contraseña para confirmar. Escríbela solo en su web o en su app.",
        ],
      },
      {
        title: "Qué formato elegir",
        list: [
          "CSV: el que reconocemos. Está en la web y en la app.",
          "Excel (XLSX): también se lee. Comprueba las columnas si no ves «Wise» en la pantalla.",
          "MT940, QIF y CAMT.053: son para programas de contabilidad y no los leemos.",
        ],
      },
      {
        title: "Más de un año, o más de una divisa",
        paragraphs: [
          "Cada extracto cubre 365 días como mucho. Para ir más atrás, descarga varios e impórtalos por orden.",
          `Crea en ${site.name} una cuenta por divisa. Así cada saldo está en su moneda, y el total se convierte a la tuya.`,
        ],
      },
      {
        title: "Qué se queda fuera",
        paragraphs: ["El CSV de Wise lleva muchos datos personales. No guardamos el número de cuenta de quien recibe el dinero, las últimas cifras de tu tarjeta ni el nombre de su titular. Sí la descripción, la referencia del pago, el importe y el saldo."],
      },
      {
        title: "Cómo importarlo",
        steps: ["En Movimientos, pulsa «Importar movimientos» y elige el CSV.", "Elige la cuenta que tenga esa misma divisa.", "Revisa la lista y confirma."],
      },
    ],
    faq: [
      {
        question: "Falta una transferencia que hice con Wise, ¿por qué?",
        answer: "El extracto solo lleva lo que pasa por tus cuentas de divisa. Si la pagaste con otro medio, Wise la enseña en la página de transacciones.",
      },
      {
        question: "¿Sirve también el extracto de comisiones?",
        answer: "No es lo mismo. Es un documento aparte que resume lo que has pagado, no una lista de movimientos.",
      },
    ],
    sources: [{ label: "Cómo descargo un extracto (Wise)", url: articleUrls.wise }],
    related: [path("revolut"), path("n26"), routes.guides.investments],
  },
];

export const bankIndex: Record<Lang, ArticleIndexText> = { es: bankIndexEs, en: bankIndexEn };

export const bankArticlesFor = (lang: Lang): readonly BankArticle[] => (lang === "en" ? bankArticlesEn : bankArticlesEs);

export const findBankArticle = (slug: string, lang: Lang): BankArticle | undefined => bankArticlesFor(lang).find((page) => page.path === path(slug));

export interface BankEntry {
  name: string;
  /** Página propia, si la tiene. */
  page: BankArticle | null;
  /** Lo que hay que saber de ella, si no la tiene. */
  note: string | null;
  /** Títulos de cada archivo que se reconoce. */
  headers: RecognisedBank["headers"];
}

/** Todas las entidades que reconoce el importador, por orden alfabético. */
export function bankEntries(lang: Lang): BankEntry[] {
  const notes = lang === "en" ? bankNotesEn : bankNotesEs;
  const pages = bankArticlesFor(lang);
  return RECOGNISED_BANKS.map(({ name, headers }) => ({ name, headers, page: pages.find((page) => page.bank === name) ?? null, note: notes[name] ?? null })).sort((a, b) =>
    a.name.localeCompare(b.name, "es", { sensitivity: "base" }),
  );
}
