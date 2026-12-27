import type { Lang } from "@/lib/i18n";
import { routes, site } from "@/lib/site";
import { articleUrls, ARTICLES_CONSULTED } from "./article-sources";
import type { Article, ArticleIndexText } from "./article-types";
import { comparisonIndexEn, comparisonsEn } from "./comparisons-en";

/**
 * Comparativas por método, sin nombrar otras aplicaciones y con lo bueno y lo malo de cada opción, también
 * cuando la app no es la que conviene. Lo que se dice de la app tiene que ser lo que hace hoy.
 */

const comparisonIndexEs: ArticleIndexText = {
  label: "Comparativas",
  title: `Hoja de cálculo, app o banco: cómo llevar tus cuentas · ${site.name}`,
  description:
    "Tres dudas al empezar a llevar tus cuentas: hoja de cálculo o aplicación, conectar el banco o importar el extracto, y apuntar a mano o importar.",
  heading: "Formas de llevar tus cuentas, comparadas",
  intro: "No hay un método bueno para todo el mundo. Aquí tienes lo que ganas y lo que pierdes con cada uno, también cuando lo que te conviene no es nuestra app.",
  updated: ARTICLES_CONSULTED,
  sections: [],
  faq: [],
};

const comparisonsEs: readonly Article[] = [
  {
    path: routes.comparisons.spreadsheet,
    label: "Hoja de cálculo o aplicación",
    title: `¿Hoja de cálculo o app para llevar tus gastos? · ${site.name}`,
    description:
      "Qué ganas y qué pierdes al llevar tus gastos en una hoja de cálculo o en una aplicación, cuándo te conviene cada una y cómo usar las dos a la vez.",
    heading: "¿Hoja de cálculo o aplicación para tus gastos?",
    summary: "Una se adapta a todo si le dedicas tiempo. La otra trae hecho lo habitual.",
    intro: "Las dos sirven. La hoja de cálculo hace lo que tú le montes; la aplicación trae hecho lo habitual y deja menos margen. Lo que decide suele ser cuánto tiempo quieres dedicarle.",
    updated: ARTICLES_CONSULTED,
    sections: [
      {
        title: "Las diferencias, una a una",
        table: {
          options: ["Hoja de cálculo", "Aplicación"],
          rows: [
            ["Empezar", "Montas las columnas, las fórmulas y los gráficos, o adaptas una plantilla.", "Creas la cuenta y apuntas el primer gasto."],
            ["Apuntar fuera de casa", "Se puede desde el móvil, con celdas pequeñas.", `Está pensada para el móvil. En ${site.name} también vale una foto del ticket.`],
            ["Cálculos a tu medida", "Los que quieras.", "Los que traiga la aplicación."],
            ["Errores", "Una fórmula rota puede pasar meses sin que la veas.", "Las sumas vienen hechas. Un gasto mal apuntado sigue estando mal."],
            ["Dónde están tus datos", "En tu ordenador, o en la nube donde guardes el archivo.", `En los servidores de la aplicación. Los de ${site.name} están en la Unión Europea.`],
            ["Sin conexión", "Funciona si el archivo está en tu equipo.", `Depende de cada una. ${site.name} necesita internet.`],
            ["Si lo dejas", "El archivo sigue siendo tuyo.", `Mira antes si puedes sacar tus datos. ${site.name} los exporta en Excel, CSV y JSON.`],
          ],
        },
      },
      {
        title: "Quédate con la hoja de cálculo si…",
        list: [
          "Ya tienes una que te funciona y la llevas al día. Cambiar por cambiar solo da trabajo.",
          "Necesitas cálculos propios: previsiones, varios escenarios o las cuentas de un negocio.",
          "No quieres que tus gastos estén en el servidor de nadie.",
          `Quieres guardar muchos años de detalle. ${site.name} admite 5.000 movimientos por persona.`,
        ],
      },
      {
        title: "Te irá mejor una aplicación si…",
        list: [
          "Has empezado varias hojas y las has dejado a las pocas semanas.",
          "Quieres apuntar el gasto en el momento, con el móvil en la mano.",
          "Buscas categorías, presupuestos y gráficos sin tener que montarlos.",
        ],
      },
      {
        title: "También puedes usar las dos",
        paragraphs: [
          `Una opción es apuntar en la aplicación y analizar en la hoja. Desde Ajustes, ${site.name} descarga tus datos en un Excel con una hoja por tema, o tus movimientos en CSV.`,
          "Al revés también funciona. Si tu hoja tiene una fila por movimiento, con su fecha, su concepto y su importe, puedes importarla como si fuera el extracto de un banco.",
        ],
      },
    ],
    faq: [
      {
        question: `¿Cómo paso mi hoja de cálculo a ${site.name}?`,
        answer: "Guárdala en Excel, ODS o CSV y elígela en «Importar movimientos». Se importan hasta 2.000 filas de una vez. Las fórmulas y los gráficos no se traen, solo los movimientos.",
      },
      {
        question: `¿Cuánto cuesta ${site.name}?`,
        answer: "Hoy es gratis. Se mantiene con anuncios, que no se eligen con tus datos.",
      },
      {
        question: "¿Qué es más seguro?",
        answer: "Depende de cómo lo cuides. Una hoja en un ordenador sin copia de seguridad se pierde con el ordenador. En una aplicación confías en quien la lleva: lee qué guarda y comprueba que puedes borrar tu cuenta.",
      },
    ],
    sources: [],
    related: [routes.comparisons.manual, routes.guides.expenses, routes.banks],
  },
  {
    path: routes.comparisons.connection,
    label: "Conectar el banco o importar",
    title: `¿Conectar el banco o importar el extracto? · ${site.name}`,
    description:
      "Conectar tu banco a una app es cómodo, pero das acceso a tus cuentas y hay que renovarlo. Importar el extracto lleva más trabajo y no da acceso a nadie.",
    heading: "¿Conectar el banco o importar el extracto?",
    summary: "Comodidad a cambio de dar acceso, o un archivo al mes a cambio de no darlo.",
    intro: `Hay aplicaciones que leen tu banco solas y otras en las que eliges tú un archivo. ${site.name} es de las segundas: no se conecta a bancos. Eso no la hace mejor para todo el mundo.`,
    updated: ARTICLES_CONSULTED,
    sections: [
      {
        title: "Las diferencias, una a una",
        table: {
          options: ["Conectar el banco", "Importar el extracto"],
          rows: [
            ["Lo que haces tú", "Autorizas cada banco y lo renuevas de vez en cuando.", "Descargas un archivo y lo eliges, cada vez."],
            ["Cuándo llegan los movimientos", "Solos, mientras la autorización siga activa.", "Cuando importas. Entre medias, la app no sabe nada."],
            ["Quién ve tu cuenta", "Un proveedor lee los saldos y los movimientos de las cuentas que añadas.", "Nadie entra en tu banco. La app solo recibe lo que confirmas."],
            ["Si algo falla", "Hay que volver a autorizar, o esperar a que lo arregle el proveedor.", "Descargas el archivo otra vez, o corriges las columnas."],
            ["Con qué bancos", "Con los que admita el proveedor.", "Con los que dejen descargar los movimientos en un archivo que la app sepa leer."],
          ],
        },
      },
      {
        title: "Qué hay detrás de una conexión",
        paragraphs: [
          "En España se llama servicio de información sobre cuentas y está regulado. Lo puede dar un banco, una entidad de pago o de dinero electrónico autorizada para ello, o una entidad inscrita solo para eso en el Banco de España. Sirve para consultar: ordenar pagos es otro servicio.",
          "La normativa europea pide que vuelvas a identificarte cuando han pasado más de 180 días desde la última vez. Por eso las conexiones caducan, aunque no hayas cambiado nada.",
        ],
      },
      {
        title: "Antes de conectar tu banco",
        list: [
          "Busca al proveedor en el registro del Banco de España. Puede tener un nombre distinto al de la aplicación.",
          "Lee qué datos cedes y para qué. El Banco de España avisa de que, si lo aceptas, pueden usarlos para ofrecerte otros productos.",
          "Ten en cuenta que reúnes en un solo sitio la información de todas tus cuentas.",
        ],
      },
      {
        title: "Cuál te conviene",
        list: [
          `Conecta el banco si tienes muchas cuentas, quieres verlo todo al día y te parece bien dar ese acceso. ${site.name} no lo ofrece, así que no es tu app para eso.`,
          "Importa el extracto si prefieres no dar acceso a nadie y te basta con ponerte al día una vez por semana o una vez al mes.",
          "Si solo haces unos pocos pagos al mes, quizá ni siquiera necesites importar: apuntarlos a mano es más rápido.",
        ],
      },
    ],
    faq: [
      {
        question: `¿${site.name} me pide las claves del banco?`,
        answer: "No, nunca. Si alguien te las pide en nuestro nombre, no se las des.",
      },
      {
        question: "Al importar, ¿puedo duplicar movimientos?",
        answer: `Puede pasar si dos archivos comparten fechas. ${site.name} los compara con lo que ya tienes y desmarca lo que parece repetido, pero conviene echar un vistazo.`,
      },
      {
        question: "¿Cada cuánto conviene importar?",
        answer: "Una vez al mes es suficiente para cuadrar cuentas. Si miras el presupuesto durante el mes, mejor cada semana: con pocos movimientos los reconoces enseguida.",
      },
    ],
    sources: [
      { label: "Servicio de información sobre cuentas y de iniciación de pagos (Banco de España)", url: articleUrls.accountInformation },
      { label: "Real Decreto-ley 19/2018, de servicios de pago (BOE)", url: articleUrls.paymentServices },
      { label: "Reglamento Delegado (UE) 2022/2360, sobre el plazo de 180 días (BOE)", url: articleUrls.accessRenewal },
    ],
    related: [routes.banks, routes.comparisons.manual, routes.guides.expenses],
  },
  {
    path: routes.comparisons.manual,
    label: "Apuntar a mano o importar",
    title: `Apuntar los gastos a mano o importarlos del banco · ${site.name}`,
    description:
      "Apuntar cada gasto te hace mirarlo; importar el extracto te ahorra tiempo. Qué se pierde con cada método y cómo combinarlos sin contar nada dos veces.",
    heading: "¿Apuntar los gastos a mano o importarlos?",
    summary: "A mano ves cada gasto. Importando tardas menos. Se pueden combinar.",
    intro: "Apuntar a mano y traer el extracto no son enemigos. Cada método ve cosas que el otro no ve, y mucha gente acaba usando los dos.",
    updated: ARTICLES_CONSULTED,
    sections: [
      {
        title: "Las diferencias, una a una",
        table: {
          options: ["A mano", "Importando"],
          rows: [
            ["Tiempo", "Unos segundos por gasto, todos los días.", "Unos minutos cada vez, según cuántos movimientos haya."],
            ["Lo que se olvida", "Lo que no apuntas en el momento.", "Nada de lo que pasa por el banco."],
            ["El efectivo", "Se apunta como cualquier otro gasto.", "Solo ves la retirada del cajero, no en qué se fue."],
            ["El detalle", "Pones el comercio, la nota y la categoría que quieras.", "Viene el texto del banco, que a veces no se entiende."],
            ["Cuándo te enteras", "Al pagar. Puedes frenar a tiempo.", "Al importar, con el gasto ya hecho."],
            ["El saldo", "Se descuadra si te dejas algo.", "Cuadra con el del banco si importas todo."],
          ],
        },
      },
      {
        title: "Cómo combinarlos",
        steps: [
          "Apunta en el momento lo que pagas en efectivo y lo que quieras vigilar, como los restaurantes.",
          "Una vez al mes, importa el extracto para completar el resto.",
          `Mira lo que sale desmarcado. ${site.name} lo compara con lo que apuntaste a mano y propone no repetirlo.`,
          "Apunta la retirada del cajero como un traspaso a tu cuenta de efectivo, no como un gasto. Si no, contarías ese dinero dos veces.",
        ],
      },
      {
        title: "Cuándo te basta con uno",
        list: [
          "Solo a mano: si haces pocos pagos, usas bastante efectivo o quieres gastar menos y te ayuda ver cada compra.",
          "Solo importando: si pagas casi todo con tarjeta y lo que quieres es saber en qué se fue el mes.",
        ],
      },
      {
        title: "Lo que menos gusta de importar",
        paragraphs: [
          "La primera vez es la más lenta. La app sugiere la categoría de un comercio cuando ya lo has clasificado antes, así que al principio las eliges tú. Con el segundo o el tercer mes la mayoría vienen puestas.",
          "Tampoco hace magia con los nombres: si el banco escribe un código en lugar de la tienda, tendrás que acordarte tú de qué era.",
        ],
      },
    ],
    faq: [
      {
        question: "¿Y si escaneo los tickets?",
        answer: "Está a medio camino: haces una foto y la app rellena el comercio, el importe y la fecha. Sirve para el efectivo y para guardar el justificante. Después, al importar, ese gasto sale como repetido.",
      },
      {
        question: "¿Puedo empezar importando los meses anteriores?",
        answer: "Sí, y ayuda a ver de dónde partes. Al importarlos, indica que esos movimientos ya estaban en el saldo de la cuenta para que no cambie.",
      },
      {
        question: "Me equivoqué de archivo, ¿lo borro todo a mano?",
        answer: "No. Puedes deshacer la última importación entera desde la misma pantalla.",
      },
    ],
    sources: [],
    related: [routes.guides.receipts, routes.banks, routes.comparisons.spreadsheet],
  },
];

export const comparisonIndex: Record<Lang, ArticleIndexText> = { es: comparisonIndexEs, en: comparisonIndexEn };

export const comparisonsFor = (lang: Lang): readonly Article[] => (lang === "en" ? comparisonsEn : comparisonsEs);

export const findComparison = (slug: string, lang: Lang): Article | undefined =>
  comparisonsFor(lang).find((page) => page.path === `${routes.comparisons.index}/${slug}`);
