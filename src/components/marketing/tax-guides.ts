import type { Lang } from "@/lib/i18n";
import { routes, site } from "@/lib/site";
import { articleUrls, ARTICLES_CONSULTED } from "./article-sources";
import type { Article } from "./article-types";
import { taxGuidesEn } from "./tax-guides-en";

/**
 * Guías de los modelos 720 y 721. Cada dato está en la Agencia Tributaria, el BOE o el Tribunal de Justicia
 * de la UE, el día de `ARTICLES_CONSULTED`. Antes de cada campaña (enero) hay que volver a comprobarlo: en
 * 2026 se estaba preparando un cambio del 721.
 */

const taxGuidesEs: readonly Article[] = [
  {
    path: routes.taxGuides.form720,
    label: "Guía del modelo 720",
    title: `Modelo 720: quién lo presenta, límites y plazos · ${site.name}`,
    description:
      "Qué bienes en el extranjero se declaran en el modelo 720, el límite de 50.000 € por bloque, el plazo, cuándo repetirlo y qué multas hay si llegas tarde.",
    heading: "Modelo 720: bienes y derechos en el extranjero",
    summary: "Cuentas, inversiones e inmuebles fuera de España: quién informa, desde qué importe y cuándo.",
    intro: "Con el modelo 720 informas a Hacienda de lo que tienes fuera de España: cuentas, inversiones e inmuebles. No se paga nada al presentarlo. Las multas cambiaron en 2022, así que cuidado con lo que leas por ahí.",
    updated: ARTICLES_CONSULTED,
    sections: [
      {
        title: "Quién tiene que presentarlo",
        paragraphs: [
          "Las personas que eran residentes en España el año que se declara, y también las empresas y otras entidades. Da igual tu nacionalidad.",
          "No hace falta ser el dueño. En las cuentas informan también los autorizados, los representantes y los beneficiarios. Y en los tres bloques, los titulares reales: quien está detrás de una sociedad o de otra figura extranjera, aunque su nombre no aparezca.",
        ],
      },
      {
        title: "Tres bloques, cada uno con su límite",
        paragraphs: ["Cada bloque se mira por separado. Si uno pasa de 50.000 €, informas de todo lo que hay en él. Los otros no se suman."],
        list: [
          "Cuentas: la suma de todas pasa de 50.000 € a 31 de diciembre, o pasa la suma de los saldos medios del último trimestre. Basta con una de las dos.",
          "Inversiones y seguros: acciones, ETF, fondos, seguros de vida y rentas, sumados a 31 de diciembre.",
          "Inmuebles: lo que costaron, con los impuestos y los gastos de la compra. No cuenta lo que valgan hoy.",
        ],
      },
      {
        title: "Un ejemplo",
        paragraphs: [
          "El 31 de diciembre tienes 42.000 € en un banco alemán. De octubre a diciembre, tu saldo medio fue de 51.000 €. Además, tienes 30.000 € en ETF en un bróker de fuera.",
          "Informas de la cuenta, porque el saldo medio pasa del límite. De los ETF no: en su bloque hay menos de 50.000 €. Y no importa que entre los dos sumes 72.000 €.",
        ],
      },
      {
        title: "Lo que suele dar problemas",
        list: [
          "Una cuenta a medias cuenta entera. Si tienes el 30 % de una cuenta con 150.000 €, informas de los 150.000 € y pones que tu parte es el 30 %.",
          "Con bienes gananciales informan los dos cónyuges, aunque solo figure uno.",
          "Un pico durante el año no obliga. Cuentan el 31 de diciembre y la media del último trimestre.",
          "Si tu banco extranjero pasó tu cuenta a su sucursal en España, esa cuenta deja de ser del 720. Si para hacerlo cerraron la antigua y ya la habías declarado, informas del cierre.",
          "Los saldos en otra moneda se pasan a euros con el cambio del 31 de diciembre.",
        ],
      },
      {
        title: "Lo que no va en el 720",
        list: [
          "Criptomonedas: tienen su propio modelo, el 721. Los euros o dólares que tengas en una plataforma extranjera sí pueden contar aquí, como una cuenta.",
          "Oro, joyas, obras de arte y dinero en efectivo.",
          "Acciones extranjeras depositadas en una entidad española que ya informa a Hacienda.",
          "Planes de pensiones, por lo general, mientras no los cobres.",
        ],
      },
      {
        title: "Qué datos te van a pedir",
        list: [
          "De cada cuenta: banco y dirección, número, fecha de apertura o de cierre, saldo a 31 de diciembre y saldo medio del último trimestre.",
          "De cada inversión: qué es, quién la emite, cuántas tienes y cuánto valen a 31 de diciembre.",
          "De cada inmueble: tipo, dirección, fecha de compra y lo que costó.",
        ],
        paragraphs: ["Pide los certificados a tu banco y a tu bróker en enero. El saldo medio del último trimestre no suele venir en el extracto normal."],
      },
      {
        title: "Cuándo y cómo se presenta",
        paragraphs: [
          "Del 1 de enero al 31 de marzo del año siguiente. Para lo que tenías en 2026, hasta el 31 de marzo de 2027. Se presenta por internet, en la sede de la Agencia Tributaria.",
          "Si un problema técnico te impide enviarlo en plazo, tienes los cuatro días naturales siguientes.",
        ],
      },
      {
        title: "Cuándo hay que repetirlo",
        paragraphs: ["No se presenta todos los años. Vuelve a tocar, solo para el bloque afectado, si pasa una de estas cosas:"],
        list: [
          "El valor del bloque sube más de 20.000 € respecto a la última vez que lo declaraste.",
          "Dejas de tener algo que habías declarado: cierras la cuenta, vendes o te quitan la autorización. En las inversiones, si con todo lo que cobras compras otras que también se declaran, no hace falta informar de la venta.",
        ],
      },
      {
        title: "Qué pasa si lo presentas tarde o con errores",
        paragraphs: ["Desde marzo de 2022 se aplican las multas generales de las declaraciones informativas, y se cuentan por separado en cada bloque."],
        list: [
          "Tarde, pero antes de que te lo pidan: 10 € por dato o conjunto de datos, con un mínimo de 150 € y un máximo de 10.000 €.",
          "Si Hacienda te lo reclama antes: 20 € por dato o conjunto de datos, con un mínimo de 300 € y un máximo de 20.000 €.",
          "Con datos incompletos o falsos: 200 € por cada dato que no sea un importe. En los importes, hasta el 2 % de lo que falte, con un mínimo de 500 €.",
          "La multa baja un 40 % si la pagas en plazo y no recurres.",
        ],
      },
      {
        title: "Lo que cambió con la sentencia europea",
        paragraphs: [
          "Antes, este modelo tenía multas propias mucho más altas, entre ellas una del 150 %, y Hacienda podía reclamar sin límite de tiempo. En enero de 2022, el Tribunal de Justicia de la Unión Europea dijo que era desproporcionado. En marzo, una ley quitó esas multas y devolvió el límite.",
          "Lo que no ha cambiado es que tienes que poder explicar de dónde salió el dinero. Si Hacienda encuentra bienes que no encajan con lo que declaraste, puede tratarlos como una ganancia no justificada en la renta, salvo que demuestres que ya eran tuyos antes del periodo que todavía puede revisar.",
        ],
      },
      {
        title: `Qué datos de ${site.name} te ayudan`,
        paragraphs: [`${site.name} no presenta el modelo ni te dice si te toca. No calcula el saldo medio del último trimestre y no sabe en qué país está cada cuenta. Lo que sí puedes sacar de la app es esto:`],
        list: [
          "El saldo de cada cuenta después de cada movimiento. Si la tienes al día, ahí está el del 31 de diciembre.",
          "Tus inversiones y la evolución de tu patrimonio, para saber si te acercas al límite antes de enero.",
          "Todos los movimientos en Excel o CSV, para calcular el saldo medio o dárselo a tu asesor.",
        ],
      },
    ],
    faq: [
      {
        question: "Tengo una cuenta en un banco que solo funciona por internet, ¿es extranjera?",
        answer: "Mira tu IBAN. Si empieza por ES, la cuenta está en una entidad o sucursal en España. Si empieza por DE, LT u otro país, está fuera y puede contar para el 720. Si tienes dudas, pregunta al banco qué entidad la lleva.",
      },
      {
        question: "Nunca he pasado de 50.000 €, ¿informo al cerrar la cuenta?",
        answer: "No. Solo se informa del cierre si antes tuviste que declararla.",
      },
      {
        question: "Vivo en el País Vasco o en Navarra, ¿me afecta?",
        answer: "También hay que informar, pero con las normas y ante la hacienda que te corresponda. Los límites, los plazos y las multas de esta página son los del Estado.",
      },
      {
        question: "Me he dado cuenta de que debí presentarlo otro año, ¿qué hago?",
        answer: "Habla con un asesor antes de presentarlo. Presentarlo antes de que te lo pidan sale más barato, pero conviene revisar también si aquello afecta a tu declaración de la renta.",
      },
    ],
    sources: [
      { label: "Modelo 720 (Agencia Tributaria)", url: articleUrls.form720 },
      { label: "Plazo de presentación del modelo 720 (Agencia Tributaria)", url: articleUrls.form720Deadline },
      { label: "Preguntas frecuentes sobre el modelo 720 (Agencia Tributaria)", url: articleUrls.form720Faq },
      { label: "Sanciones y efectos del modelo 720 (Agencia Tributaria)", url: articleUrls.form720Penalties },
      { label: "Real Decreto 1065/2007, artículos 42 bis, 42 ter y 54 bis (BOE)", url: articleUrls.taxRules },
      { label: "Ley General Tributaria, artículos 188, 198 y 199 y disposición adicional 18.ª (BOE)", url: articleUrls.taxLaw },
      { label: "Ley 5/2022, que quita las multas propias del 720 (BOE)", url: articleUrls.law5of2022 },
      { label: "Ley del IRPF, artículo 39 (BOE)", url: articleUrls.incomeTax },
      { label: "Orden HAP/72/2013, que aprueba el modelo 720 (BOE)", url: articleUrls.form720Order },
      { label: "Nota de prensa de la sentencia C-788/19 (Tribunal de Justicia de la UE)", url: articleUrls.courtRuling },
    ],
    related: [routes.taxGuides.form721, routes.guides.investments, routes.banks],
  },
  {
    path: routes.taxGuides.form721,
    label: "Guía del modelo 721",
    title: `Guía del modelo 721: qué datos dar y qué multas hay · ${site.name}`,
    description:
      "Cómo se presenta el modelo 721 de criptomonedas en el extranjero: datos de cada moneda, valor en euros, plazo, cuándo repetirlo y multas por llegar tarde.",
    heading: "Guía del modelo 721, paso a paso",
    summary: "Qué datos pide, cómo se valora cada moneda, cómo se presenta y qué pasa si llegas tarde.",
    intro: "El modelo 721 es la declaración informativa de las criptomonedas que te guarda una plataforma extranjera. Aquí tienes qué hay que reunir y cómo presentarlo. Si solo quieres saber si te toca, usa la calculadora.",
    updated: ARTICLES_CONSULTED,
    sections: [
      {
        title: "A quién le toca",
        paragraphs: [
          "A quien reside en España y, a 31 de diciembre, tiene más de 50.000 € en criptomonedas guardadas por plataformas extranjeras. Se suman todas las monedas y todas las plataformas.",
          "También informan los autorizados, los beneficiarios y los titulares reales. Lo que guardas en tu propia wallet, con tus claves, no cuenta.",
        ],
      },
      {
        title: "Cómo saber si tu plataforma es extranjera",
        paragraphs: [
          "Lo que importa es qué empresa guarda tus monedas y si esa empresa informa a Hacienda en España. Que la web esté en español no dice nada.",
          "Busca el nombre de la sociedad en las condiciones del servicio. La Agencia Tributaria remite al registro de entidades del Banco de España para comprobar dónde están los proveedores inscritos.",
        ],
      },
      {
        title: "Qué datos hay que reunir",
        list: [
          "De cada plataforma: el nombre de la empresa, su número de identificación fiscal en su país, si lo tiene, y su dirección o su página web.",
          "De cada moneda: el nombre y las siglas, por ejemplo Bitcoin y BTC.",
          "Cuántas unidades tenías el 31 de diciembre y cuánto valían en euros.",
          "De dónde has sacado esa cotización.",
        ],
        paragraphs: ["Se informa moneda a moneda. No vale poner un total."],
      },
      {
        title: "Cómo se valora cada moneda",
        paragraphs: [
          "Con la cotización del 31 de diciembre que den las principales plataformas o webs de seguimiento de precios. Si una moneda no la tiene, se hace una estimación razonable de su valor de mercado.",
          "Usa la misma fuente para todas y guarda una captura o una descarga de ese día. Es más fácil hacerlo en enero que buscarlo en marzo.",
        ],
      },
      {
        title: "Cómo se presenta",
        steps: [
          "Descarga de cada plataforma el saldo a 31 de diciembre.",
          "Pasa cada saldo a euros y suma. Si no llega a pasar de 50.000 €, no hay que presentar nada, salvo que hayas dejado de tener algo que declaraste.",
          "Entra en el modelo 721 en la sede de la Agencia Tributaria. Hay un formulario web, y los programas de terceros lo envían en formato XML.",
          "Añade cada moneda por separado, revisa y guarda el justificante.",
        ],
        paragraphs: ["El plazo va del 1 de enero al 31 de marzo del año siguiente. Lo que tenías en 2026 se presenta hasta el 31 de marzo de 2027."],
      },
      {
        title: "Cuándo hay que repetirlo",
        paragraphs: ["No se presenta todos los años. Si ya lo hiciste, vuelve a tocar en estos casos:"],
        list: [
          "El valor conjunto sube más de 20.000 € respecto a la última declaración.",
          "Dejas de tener una moneda que habías declarado. Se informa de ella con los datos del día en que dejó de ser tuya, aunque el total ya no pase de 50.000 €.",
        ],
        after: ["Si con todo lo de la venta compraste otras criptomonedas que también están fuera y se declaran, basta con los saldos a 31 de diciembre."],
      },
      {
        title: "Qué pasa si llegas tarde",
        paragraphs: ["La ley no pone multas propias para este modelo desde 2022. Se aplican las de cualquier declaración informativa:"],
        list: [
          "Si lo presentas tarde sin que te lo hayan pedido: 10 € por dato o conjunto de datos, entre 150 € y 10.000 €.",
          "Si te lo piden antes: el doble, entre 300 € y 20.000 €.",
          "Si faltan datos o están mal: 200 € por dato que no sea un importe y, en los importes, hasta el 2 % de lo que falte, con un mínimo de 500 €.",
        ],
      },
      {
        title: "El modelo puede cambiar",
        paragraphs: [
          "La Agencia Tributaria ha anunciado que prepara una nueva versión del 721 para adaptarla a una directiva europea. La idea es hablar de criptoactivos en lugar de monedas virtuales, que es un concepto más amplio.",
          "Cuando consultamos estas fuentes no la habíamos encontrado publicada en el BOE. Antes de presentar el tuyo, mira la página oficial del modelo.",
        ],
      },
      {
        title: `Qué datos de ${site.name} te ayudan`,
        paragraphs: [`${site.name} no presenta el modelo por ti. Estos datos te sirven para prepararlo, pero compáralos con los de cada plataforma:`],
        list: [
          "Cuántas unidades tienes de cada moneda y cuánto valen ahora en euros.",
          "La evolución de tus inversiones, para ver con tiempo si te acercas a 50.000 €.",
          "Los saldos de tus wallets, que sirven para separar lo que guardas tú de lo que guarda una plataforma.",
        ],
      },
    ],
    faq: [
      {
        question: "¿Las stablecoins como USDT también cuentan?",
        answer: "Sí. La Agencia Tributaria las pone entre los ejemplos de monedas que se declaran. Los euros o dólares que tengas en la plataforma, no: esos pueden ir en el 720.",
      },
      {
        question: "¿Se suma con el modelo 720?",
        answer: "No. Cada uno tiene su propio límite de 50.000 €. Puedes tener que presentar los dos, uno o ninguno.",
      },
      {
        question: "Mi plataforma ha cerrado y no me da los datos, ¿qué hago?",
        answer: "Reúne lo que tengas: correos, extractos y transferencias de entrada y salida. Con eso, habla con un asesor antes de que acabe el plazo.",
      },
      {
        question: "¿Hay que presentarlo si solo he perdido dinero?",
        answer: "Lo que cuenta es cuánto valen el 31 de diciembre, no si ganas o pierdes. Las ganancias y las pérdidas de lo que vendes van en la declaración de la renta.",
      },
    ],
    sources: [
      { label: "Modelo 721 (Agencia Tributaria)", url: articleUrls.form721 },
      { label: "Plazo de presentación del modelo 721 (Agencia Tributaria)", url: articleUrls.form721Deadline },
      { label: "Preguntas frecuentes sobre el modelo 721 (Agencia Tributaria)", url: articleUrls.form721Faq },
      { label: "Novedades de las declaraciones informativas de 2026 (Agencia Tributaria)", url: articleUrls.informativeNews },
      { label: "Real Decreto 1065/2007, artículo 42 quater (BOE)", url: articleUrls.taxRules },
      { label: "Ley General Tributaria, artículos 198 y 199 y disposición adicional 18.ª (BOE)", url: articleUrls.taxLaw },
      { label: "Orden HFP/886/2023, que aprueba el modelo 721 (BOE)", url: articleUrls.form721Order },
    ],
    related: [routes.calculators.form721, routes.taxGuides.form720, routes.calculators.fifo],
  },
];

export const taxGuidesFor = (lang: Lang): readonly Article[] => (lang === "en" ? taxGuidesEn : taxGuidesEs);

/** La guía de una ruta. Falla si no existe: cada página pide la suya. */
export function taxGuideAt(path: string, lang: Lang): Article {
  const page = taxGuidesFor(lang).find((guide) => guide.path === path);
  if (!page) throw new Error(`No hay guía en ${path}`);
  return page;
}
