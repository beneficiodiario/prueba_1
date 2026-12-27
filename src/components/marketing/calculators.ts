import type { Lang } from "@/lib/i18n";
import { routes, site } from "@/lib/site";
import { CONSULTED, sourceUrls } from "./calculator-sources";
import { calculatorsEn } from "./calculators-en";
import type { Guide } from "./guides";

/**
 * Calculadoras públicas, que se usan sin cuenta. De aquí salen las páginas, el índice, el sitemap y los
 * llms.txt. Lo fiscal se contrasta con las fuentes de cada una: si cambia una norma, revisa el cálculo
 * (`src/features/calculators`), el texto en los dos idiomas (`calculators-en.ts`) y `CONSULTED` (`calculator-sources.ts`).
 */

export interface CalculatorSource {
  label: string;
  url: string;
}

export interface CalculatorPage extends Guide {
  /** Qué resuelve, en una frase: para el índice y los enlaces desde las guías. */
  summary: string;
  /** Ruta de la guía con la que tiene que ver. */
  guide: string;
  sources: readonly CalculatorSource[];
}

export const calculators: readonly CalculatorPage[] = [
  {
    path: routes.calculators.mortgage,
    guide: routes.guides.expenses,
    label: "Calculadora de hipoteca",
    title: `Calculadora de hipoteca: cuota, intereses y adelantos · ${site.name}`,
    description:
      "Calcula la cuota de tu hipoteca, los intereses de todo el plazo y cuánto te ahorras si adelantas dinero para bajar la cuota o el plazo.",
    heading: "Calculadora de hipoteca",
    summary: "La cuota, los intereses y qué cambia si adelantas dinero: pagar menos al mes o acabar antes.",
    intro: "Escribe cuánto debes, el interés y los años. Verás la cuota, lo que pagas de intereses y qué cambia si adelantas dinero.",
    updated: CONSULTED,
    sections: [
      {
        title: "Qué pasa cuando adelantas dinero",
        paragraphs: ["Lo que adelantas baja la deuda ese mismo día, y desde entonces pagas intereses sobre menos dinero. A partir de ahí hay dos caminos."],
        list: [
          "Reducir plazo: sigues pagando la misma cuota y acabas antes. Es lo que más intereses ahorra, porque debes dinero durante menos tiempo.",
          "Reducir cuota: acabas cuando ibas a acabar, pero pagas menos cada mes. Ahorras menos intereses y te queda más margen para el resto.",
        ],
      },
      {
        title: "Un ejemplo con números",
        paragraphs: [
          "Debes 150.000 € al 3 % y te quedan 25 años. La cuota es de 711,32 € y en total pagarías 63.394,69 € de intereses.",
          "A los cinco años adelantas 20.000 €. Si reduces plazo, acabas 4 años antes y te ahorras 14.308,90 € de intereses. Si reduces cuota, pasas a pagar 600,40 € al mes y el ahorro es de 6.620,67 €.",
        ],
      },
      {
        title: "Qué te puede cobrar el banco por adelantar",
        paragraphs: [
          "La ley pone un tope a esa comisión en las hipotecas de particulares sobre vivienda firmadas desde el 16 de junio de 2019. Solo se cobra si está en tu contrato, y nunca puede ser mayor que lo que pierde el banco.",
        ],
        list: [
          "Tipo variable: hasta el 0,15 % de lo que adelantas durante los 5 primeros años, o hasta el 0,25 % durante los 3 primeros. El contrato fija una de las dos opciones. Después, nada.",
          "Tipo fijo: hasta el 2 % durante los 10 primeros años y hasta el 1,5 % después.",
        ],
      },
      {
        title: "Qué no tiene en cuenta",
        list: [
          "Los cambios del euríbor. La cuenta usa el mismo tipo hasta el final: si tu hipoteca es variable, repítela en cada revisión.",
          "Seguros, productos vinculados, impuestos y gastos de la compra.",
          "La TAE, que suma gastos y sirve para comparar ofertas. Aquí se usa el tipo nominal (TIN).",
          "Los redondeos y las fechas de cada banco: tu cuota real puede variar en unos céntimos.",
        ],
      },
    ],
    faq: [
      {
        question: "¿Puede negarse el banco a que adelante dinero?",
        answer:
          "En las hipotecas que regula la Ley 5/2019, no: puedes devolver una parte o todo cuando quieras. El contrato puede pedirte que avises, con un mes como máximo, y el banco tiene tres días hábiles para darte las cuentas por escrito.",
      },
      {
        question: "¿Y si firmé antes del 16 de junio de 2019?",
        answer:
          "Los topes son otros. En las firmadas desde el 9 de diciembre de 2007, el Banco de España habla de un máximo del 0,5 % de lo que adelantas durante los 5 primeros años y del 0,25 % después. En algunas puede sumarse una compensación por el tipo de interés. Mira lo que dice tu escritura.",
      },
      {
        question: "¿Por qué al principio pago tantos intereses?",
        answer:
          "Porque se calculan sobre lo que debes, y al principio lo debes casi todo. Con cada cuota baja la deuda: la parte de intereses se encoge y la de capital crece. Se ve muy bien en el cuadro por años.",
      },
    ],
    sources: [
      { label: "Ley 5/2019, de contratos de crédito inmobiliario, artículo 23 (BOE)", url: sourceUrls.mortgageLaw },
      { label: "Comisión máxima por amortización anticipada (Banco de España)", url: sourceUrls.mortgageFees },
      { label: "Cancelación anticipada en hipotecas anteriores (Banco de España)", url: sourceUrls.mortgageFeesBefore },
    ],
  },
  {
    path: routes.calculators.form721,
    guide: routes.guides.investments,
    label: "Calculadora del modelo 721",
    title: `Modelo 721: ¿tienes que declarar tus criptomonedas? · ${site.name}`,
    description:
      "Comprueba si tus criptomonedas en plataformas extranjeras superan el límite del modelo 721, cuáles cuentan, cuándo se repite y en qué plazo.",
    heading: "¿Te toca presentar el modelo 721?",
    summary: "Si tus criptomonedas en plataformas extranjeras pasan del límite, qué cuenta y cuándo se presenta.",
    intro: "Con el modelo 721 informas a Hacienda de las criptomonedas que te guardan plataformas de fuera de España. Es una declaración informativa: con ella no pagas nada.",
    updated: CONSULTED,
    sections: [
      {
        title: "Qué cuenta",
        paragraphs: ["Toca presentarlo cuando todo lo que cuenta vale más de 50.000 € a 31 de diciembre. Si vale justo 50.000 €, todavía no."],
        list: [
          "Las criptomonedas que te guarda una plataforma extranjera, cuando las claves las tiene ella. También las estables, como USDT o USDC.",
          "Todas juntas: se suma lo que valen en euros entre todas las monedas y todas las plataformas.",
          "Las que son tuyas y también aquellas de las que eres beneficiario o autorizado, o de las que puedes disponer.",
        ],
      },
      {
        title: "Qué no cuenta",
        list: [
          "Lo que guardas en tu propia wallet, sea una app o un dispositivo, si las claves las tienes tú.",
          "Lo que guarda una plataforma que ya informa a Hacienda en España.",
          "Los euros, dólares u otro dinero corriente que tengas en la plataforma. Van por otro lado: pueden contar para el modelo 720.",
        ],
      },
      {
        title: "Cuándo hay que volver a presentarlo",
        paragraphs: ["Presentarlo un año no obliga a repetirlo todos. Vuelve a tocar en dos casos."],
        list: [
          "El valor conjunto a 31 de diciembre sube más de 20.000 € respecto a tu última declaración.",
          "Dejas de tener alguna moneda que habías declarado, aunque el total sea bajo. Si con todo lo que sacaste compraste otras criptomonedas que también están fuera y se declaran, no hace falta informar de esa venta.",
        ],
      },
      {
        title: "Plazo y valor en euros",
        paragraphs: [
          "Se presenta del 1 de enero al 31 de marzo del año siguiente. Si pasas del límite, se informa de todas las monedas que cuentan, una por una.",
          "Para pasarlas a euros se usa la cotización a 31 de diciembre de las principales plataformas o webs de precios, y en la declaración se indica cuál has usado.",
        ],
      },
    ],
    faq: [
      {
        question: "¿Cuenta lo que compré y vendí dentro del mismo año?",
        answer: "No, aunque en algún momento valiera más de 50.000 €. Solo se informa de lo que dejas de tener si ya lo habías declarado antes.",
      },
      {
        question: "¿Cómo sé si mi plataforma es extranjera?",
        answer:
          "Mira qué sociedad guarda tus criptomonedas: suele aparecer en las condiciones del servicio, y que la web esté en español no significa nada. La Agencia Tributaria remite al registro de entidades del Banco de España para consultarlo.",
      },
      {
        question: "Vivo en el País Vasco o en Navarra, ¿también me toca?",
        answer: "También hay que informar, pero según la normativa que te corresponda, estatal o foral. Consulta con tu hacienda.",
      },
      {
        question: "¿Con esto ya he declarado mis ganancias?",
        answer: "No. El 721 solo dice lo que tienes. Lo que ganas o pierdes al vender va en la declaración de la renta.",
      },
    ],
    sources: [
      { label: "Real Decreto 1065/2007, artículo 42 quater (BOE)", url: sourceUrls.form721Rules },
      { label: "Orden HFP/886/2023, que aprueba el modelo 721 (BOE)", url: sourceUrls.form721Order },
      { label: "Preguntas frecuentes sobre el modelo 721 (Agencia Tributaria)", url: sourceUrls.form721Faq },
      { label: "Plazo y años sucesivos del modelo 721 (Agencia Tributaria)", url: sourceUrls.form721Deadline },
    ],
  },
  {
    path: routes.calculators.fifo,
    guide: routes.guides.investments,
    label: "Calculadora de ganancias por FIFO",
    title: `Calculadora FIFO: ganancias de acciones y cripto · ${site.name}`,
    description:
      "Pega tus compras y ventas de acciones, ETF o criptomonedas y mira cuánto has ganado en cada venta por FIFO, con comisiones y recompras.",
    heading: "Cuánto has ganado en cada venta, por FIFO",
    summary: "De qué compras sale cada venta y cuánto has ganado o perdido, con las comisiones y la norma de recompra.",
    intro: "Cuando vendes, Hacienda entiende que sale primero lo que compraste antes. Escribe tus operaciones y verás de qué compras sale cada venta y cuánto has ganado o perdido.",
    updated: CONSULTED,
    sections: [
      {
        title: "Cómo se calcula",
        steps: [
          "Las operaciones se ordenan por fecha.",
          "Cada venta va gastando las compras más antiguas hasta completar las unidades.",
          "La comisión de compra se suma al coste. La de venta se resta de lo que cobras.",
          "La diferencia es tu ganancia o tu pérdida, y corresponde al año de la venta.",
        ],
      },
      {
        title: "Un ejemplo con números",
        paragraphs: [
          "Compras 10 acciones por 1.000 €, con 10 € de comisión, y más tarde otras 10 por 1.500 €, con 15 €. Después vendes 15 por 2.400 €, con 12 € de comisión.",
          "Salen las 10 primeras, que costaron 1.010 €, y 5 de las segundas, que costaron 757,50 €. Has cobrado 2.388 €, así que ganas 620,50 €. Con las 5 que te quedan se seguirá contando en la próxima venta.",
        ],
      },
      {
        title: "La norma de recompra",
        paragraphs: [
          "Si vendes con pérdidas y compras lo mismo poco antes o poco después, esa pérdida se declara, pero no se resta todavía: se guarda hasta que vendas lo recomprado sin volver a comprar. El plazo depende de lo que vendas.",
        ],
        list: [
          "Acciones y ETF que cotizan en mercados regulados de la Unión Europea, y fondos que informan a diario de su valor: dos meses antes y dos después.",
          "Otros valores: un año antes y un año después.",
          "Criptomonedas: no hemos encontrado un criterio oficial publicado que lo aclare. La ley tiene una regla de un año para otros bienes que se vuelven a comprar, así que la calculadora te avisa si es tu caso.",
        ],
      },
      {
        title: "Antes de usar el resultado",
        list: [
          "Haz las cuentas de cada valor o moneda por separado, con las compras de todas tus cuentas. La ley mira lo que has comprado tú, no en qué bróker.",
          "Cambiar una criptomoneda por otra también cuenta como venta. Apúntala con su valor en euros de ese día.",
          "Los traspasos entre fondos de inversión, en general, no tributan hasta que vendes: no los pongas como ventas.",
          "Si operaste en otra moneda, pasa cada importe a euros con el cambio de su día.",
          "No tiene en cuenta splits, ampliaciones de capital, herencias, dividendos ni staking.",
        ],
      },
    ],
    faq: [
      {
        question: "¿Puedo elegir qué acciones vendo?",
        answer: "Para Hacienda, no. Si son iguales entre sí, la ley considera que salen las que compraste primero, aunque tu bróker te enseñe otra cuenta.",
      },
      {
        question: "¿El FIFO vale también para las criptomonedas?",
        answer: "Sí. La Agencia Tributaria aplica ese criterio a las monedas de un mismo tipo: los bitcoins con los bitcoins y los ethers con los ethers.",
      },
      {
        question: "¿Y si me falta alguna compra?",
        answer: "Las unidades sin compra se cuentan con coste cero, así que la ganancia sale más alta de lo que es. La calculadora te dice cuántas faltan para que las busques.",
      },
    ],
    sources: [
      { label: "Ley 35/2006 del IRPF, artículos 33.5, 35, 37.2 y 94 (BOE)", url: sourceUrls.incomeTax },
      { label: "Pérdidas que no se computan y recompra, Manual de Renta 2025 (Agencia Tributaria)", url: sourceUrls.lossesManual },
      { label: "Integración diferida de pérdidas por recompra (Agencia Tributaria)", url: sourceUrls.deferredLosses },
      { label: "Compra y venta de monedas virtuales, Manual de Renta 2025 (Agencia Tributaria)", url: sourceUrls.cryptoManual },
    ],
  },
];

export const calculatorsFor = (lang: Lang): readonly CalculatorPage[] => (lang === "en" ? calculatorsEn : calculators);

/** La página de una calculadora. Las rutas son fijas: si falta, es un error de programación. */
export function calculatorAt(path: string, lang: Lang): CalculatorPage {
  const found = calculatorsFor(lang).find((page) => page.path === path);
  if (!found) throw new Error(`Sin contenido para ${path}`);
  return found;
}

/** Página índice. */
export const calculatorIndex: Record<Lang, Pick<Guide, "label" | "title" | "description" | "heading" | "intro">> = {
  es: {
    label: "Calculadoras",
    title: `Calculadoras de hipoteca, modelo 721 y FIFO · ${site.name}`,
    description:
      "Calcula la cuota de tu hipoteca, si te toca el modelo 721 o cuánto has ganado al vender. Sin registrarte y sin enviar lo que escribes.",
    heading: "Calculadoras para cuentas que dan pereza",
    intro: "Se usan sin registrarte. Todo se calcula en tu navegador: lo que escribes no se envía ni se guarda.",
  },
  en: {
    label: "Calculators",
    title: `Mortgage, Spanish form 721 and FIFO calculators · ${site.name}`,
    description:
      "Work out your mortgage payment, whether you need to file Spain's form 721 or what you made on a sale. No sign-up, and what you type isn't sent.",
    heading: "Calculators for the sums nobody wants to do",
    intro: "No sign-up needed. Everything is worked out in your browser: what you type isn't sent or saved.",
  },
};
