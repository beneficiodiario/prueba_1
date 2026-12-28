import { walletNetworks } from "@/components/legal/legal-data";
import { MAX_IMPORT_ROWS } from "@/features/transactions/import/limits";
import type { Lang } from "@/lib/i18n";
import { BUDGETS_PATH, DIVIDENDS_PATH, FEATURE_PATHS, IMPORT_PATH, type FeaturePath } from "@/lib/public-features";
import { routes, site } from "@/lib/site";
import { featuresEn } from "./features-en";

/**
 * Resumen público de cada pantalla de la aplicación: lo que ve quien abre `/app/…` sin sesión. De aquí salen la
 * página, sus metadatos, la imagen para compartir, la lista de la portada y los llms.txt. Solo se afirma lo que la
 * app hace hoy: si cambia una función, cámbialo aquí y en `features-en.ts`, y actualiza `FEATURES_UPDATED`.
 */

/** Última vez que cambiaron estos textos. */
export const FEATURES_UPDATED = "2026-12-28";

export interface ExampleRow {
  name: string;
  detail: string;
  value: string;
}

export interface FeatureText {
  /** Nombre corto, como en el menú de la aplicación. */
  label: string;
  /** Título del buscador: hasta 65 caracteres. */
  title: string;
  /** Descripción del buscador: entre 110 y 165 caracteres. */
  description: string;
  heading: string;
  /** Una línea para la portada y la imagen de compartir. */
  summary: string;
  intro: string;
  can: readonly string[];
  /** Lo que no hace o conviene saber antes de crear la cuenta. */
  limit: string;
  /** Pantalla de muestra, con datos inventados. */
  example: { title: string; rows: readonly ExampleRow[]; total?: { name: string; value: string } };
}

export interface Feature extends FeatureText {
  path: FeaturePath;
  /** Otras funciones que se usan con esta. */
  related: readonly FeaturePath[];
  /** Guía pública que la explica con detalle. */
  guide?: string;
  /** La demo sin registro tiene esta pantalla. */
  inDemo: boolean;
}

/** Por temas, en el orden en que se enseñan. Entre todos están todas. */
export const featureGroups: readonly { id: string; title: Record<Lang, string>; paths: readonly FeaturePath[] }[] = [
  {
    id: "dia-a-dia",
    title: { es: "El día a día", en: "Day to day" },
    paths: [routes.transactions, routes.scan, IMPORT_PATH, routes.phonePayments, routes.rules, BUDGETS_PATH],
  },
  {
    id: "planificar",
    title: { es: "Cuentas y planes", en: "Accounts and plans" },
    paths: [routes.accounts, routes.splits, routes.recurring, routes.agenda, routes.goals, routes.monthReview],
  },
  {
    id: "patrimonio",
    title: { es: "Inversiones y patrimonio", en: "Investments and net worth" },
    paths: [routes.investments, routes.connections, DIVIDENDS_PATH, routes.wallets, routes.properties],
  },
  {
    id: "y-ademas",
    title: { es: "Y además", en: "And also" },
    paths: [routes.assistants, routes.profile, routes.links],
  },
];

/** Lo que no depende del idioma. */
const LINKS: Record<FeaturePath, Pick<Feature, "related" | "guide" | "inDemo">> = {
  [routes.transactions]: { related: [IMPORT_PATH, routes.scan, BUDGETS_PATH], guide: routes.guides.expenses, inDemo: true },
  [routes.scan]: { related: [routes.transactions, routes.phonePayments, routes.rules], guide: routes.guides.receipts, inDemo: false },
  [IMPORT_PATH]: { related: [routes.transactions, routes.rules, routes.accounts], guide: routes.banks, inDemo: false },
  [routes.phonePayments]: { related: [routes.scan, routes.transactions, routes.rules], inDemo: false },
  [routes.rules]: { related: [routes.transactions, IMPORT_PATH, BUDGETS_PATH], inDemo: false },
  [BUDGETS_PATH]: { related: [routes.transactions, routes.monthReview, routes.goals], guide: routes.guides.expenses, inDemo: false },
  [routes.accounts]: { related: [routes.splits, routes.recurring, routes.agenda], inDemo: true },
  [routes.splits]: { related: [routes.accounts, routes.transactions, routes.recurring], guide: routes.guides.splits, inDemo: true },
  [routes.recurring]: { related: [routes.agenda, routes.properties, BUDGETS_PATH], inDemo: true },
  [routes.agenda]: { related: [routes.recurring, routes.accounts, routes.goals], inDemo: true },
  [routes.goals]: { related: [routes.accounts, BUDGETS_PATH, routes.agenda], inDemo: true },
  [routes.monthReview]: { related: [routes.transactions, BUDGETS_PATH, routes.recurring], inDemo: false },
  [routes.investments]: { related: [routes.connections, DIVIDENDS_PATH, routes.wallets], guide: routes.guides.investments, inDemo: true },
  [routes.connections]: { related: [routes.investments, DIVIDENDS_PATH, routes.wallets], guide: routes.guides.investments, inDemo: false },
  [DIVIDENDS_PATH]: { related: [routes.investments, routes.connections, routes.agenda], inDemo: true },
  [routes.wallets]: { related: [routes.investments, routes.connections, routes.accounts], guide: routes.guides.investments, inDemo: true },
  [routes.properties]: { related: [routes.recurring, routes.investments, routes.accounts], guide: routes.calculators.mortgage, inDemo: true },
  [routes.assistants]: { related: [routes.transactions, routes.investments, routes.recurring], inDemo: false },
  [routes.profile]: { related: [routes.investments, routes.accounts, routes.links], inDemo: false },
  [routes.links]: { related: [routes.investments, routes.wallets, routes.profile], inDemo: false },
};

const es: Record<FeaturePath, FeatureText> = {
  [routes.transactions]: {
    label: "Movimientos",
    title: `Apunta y busca tus gastos e ingresos · ${site.name}`,
    description: "Apunta gastos e ingresos en segundos, encuéntralos por comercio, categoría o etiqueta y mira cuánto entra y cuánto sale cada mes. Gratis y sin conectar tu banco.",
    heading: "Todos tus gastos e ingresos, en una lista que se entiende",
    summary: "Apunta, busca y filtra lo que gastas y lo que ingresas.",
    intro: "Cada gasto y cada ingreso con su categoría, su comercio y su cuenta. Los apuntas tú o los traes del extracto de tu banco, y ves el total del mes sin hacer cuentas.",
    can: [
      "Apuntar un gasto o un ingreso con importe, fecha, categoría, comercio y nota.",
      "Buscar por texto y filtrar por periodo, categoría, cuenta o etiqueta.",
      "Ver cuánto ha entrado y cuánto ha salido en el periodo que elijas.",
      "Usar 65 divisas, con los totales en tu moneda.",
      "Descargar en Excel justo lo que estás viendo.",
    ],
    limit: `${site.name} no se conecta a tu banco: los movimientos los apuntas tú o los importas del extracto.`,
    example: {
      title: "Un día cualquiera",
      rows: [
        { name: "Supermercado", detail: "Compra semanal", value: "−62,40 €" },
        { name: "Transporte", detail: "Abono del mes", value: "−21,80 €" },
        { name: "Nómina", detail: "Ingreso", value: "+1.850,00 €" },
      ],
      total: { name: "Balance del día", value: "+1.765,80 €" },
    },
  },
  [routes.scan]: {
    label: "Escanear ticket",
    title: `Escanea un ticket y apunta el gasto solo · ${site.name}`,
    description: "Haz una foto al ticket y el importe, la fecha, el comercio y la categoría se rellenan solos. El texto se lee en tu móvil y lo revisas antes de guardar.",
    heading: "Una foto al ticket y el gasto queda apuntado",
    summary: "Haz una foto y el gasto se rellena solo.",
    intro: "Haces la foto, la app lee el ticket en tu propio móvil y te propone el gasto. Tú lo revisas y lo guardas, con la foto unida por si un día la necesitas.",
    can: [
      "Hacer la foto con la cámara o elegir una de la galería.",
      "Recibir una propuesta de importe, fecha, comercio y categoría.",
      "Corregir lo que haga falta: los datos dudosos vienen señalados.",
      "Guardar la foto con el gasto, sin los datos de ubicación.",
      "Volver a ver todos tus tickets cuando los necesites.",
    ],
    limit: "Un ticket arrugado o con poca luz puede leerse mal. Por eso nada se guarda hasta que lo revisas.",
    example: {
      title: "Lo que lee de un ticket",
      rows: [
        { name: "Comercio", detail: "Cafetería Inventada", value: "Leído" },
        { name: "Fecha", detail: "Del propio ticket", value: "27 dic" },
        { name: "Categoría", detail: "Propuesta", value: "Restaurantes" },
      ],
      total: { name: "Importe", value: "12,50 €" },
    },
  },
  [IMPORT_PATH]: {
    label: "Importar movimientos",
    title: `Importa el extracto de tu banco en Excel o PDF · ${site.name}`,
    description: "Trae de una vez los movimientos que descargas de tu banco en Excel, CSV o PDF. El archivo se lee en tu dispositivo y revisas todo antes de guardar.",
    heading: "Trae los movimientos de tu banco de una sola vez",
    summary: "Excel, CSV o PDF de tu banco, sin dar tus claves.",
    intro: "Descargas el extracto de la web de tu banco y lo eliges en la app. Se lee en tu dispositivo, ves qué se ha entendido y decides qué se guarda.",
    can: [
      `Importar hasta ${MAX_IMPORT_ROWS.toLocaleString("de")} movimientos de una vez, desde Excel, CSV o PDF con texto.`,
      "Corregir qué columna es la fecha, el concepto y el importe.",
      "Ver marcado lo que parece repetido, para no contarlo dos veces.",
      "Aprovechar las categorías que ya usaste con cada comercio.",
      "Deshacer la última importación entera.",
    ],
    limit: "No lee Norma 43 ni PDF escaneados, y no pide las claves de tu banco.",
    example: {
      title: "Antes de guardar, lo revisas",
      rows: [
        { name: "Recibo de la luz", detail: "Casa · propuesta", value: "−48,20 €" },
        { name: "Gimnasio", detail: "Salud · propuesta", value: "−29,90 €" },
        { name: "Supermercado", detail: "Ya lo tenías: sin marcar", value: "−62,40 €" },
      ],
      total: { name: "Se importan", value: "2 de 3" },
    },
  },
  [routes.phonePayments]: {
    label: "Pagos con el móvil",
    title: `Apunta lo que pagas con Google Wallet o Apple Pay · ${site.name}`,
    description: "Lo que pagas con Google Wallet o Apple Pay llega a una bandeja y se convierte en gasto cuando lo confirmas. Nunca se apunta nada sin tu permiso.",
    heading: "Pagas con el móvil y el gasto te espera en una bandeja",
    summary: "Google Wallet y Apple Pay, listos para confirmar.",
    intro: "Después de pagar, el importe y el comercio llegan a una bandeja con una categoría propuesta. Los confirmas, los corriges o los descartas.",
    can: [
      "Recibir los pagos de Google Wallet en la app de Android.",
      "Recibir los de Apple Pay con una automatización de Atajos en el iPhone.",
      "Dictarle un gasto a Siri con un atajo.",
      "Confirmar, corregir o descartar cada pago antes de que cuente.",
      "Quitar un móvil cuando quieras: deja de enviar en ese momento.",
    ],
    limit: "Requiere activarlo una vez en cada móvil. En el iPhone hay que crear la automatización a mano, con los pasos que te enseña la app.",
    example: {
      title: "Tu bandeja",
      rows: [
        { name: "Panadería", detail: "Hoy, 9:12 · Supermercado", value: "3,40 €" },
        { name: "Gasolinera", detail: "Ayer, 18:40 · Coche", value: "45,00 €" },
      ],
      total: { name: "Por revisar", value: "2 pagos" },
    },
  },
  [routes.rules]: {
    label: "Reglas y etiquetas",
    title: `Reglas que ordenan tus gastos solas · ${site.name}`,
    description: "Crea una regla y la categoría, las etiquetas y el nombre del comercio se ponen solos. Con etiquetas juntas gastos de varias categorías, como un viaje.",
    heading: "Dilo una vez y se ordena solo",
    summary: "Categorías y etiquetas que se ponen sin que hagas nada.",
    intro: "«Si el comercio contiene Mercadona, es Supermercado.» Escribes la regla una vez y se aplica a lo que apuntes, escanees o importes desde entonces.",
    can: [
      "Poner la categoría, las etiquetas y un nombre de comercio limpio.",
      "Aplicar una regla también a lo que ya tenías apuntado.",
      "Decidir el orden: si dos reglas chocan, manda la de arriba.",
      "Juntar con una etiqueta los gastos de un viaje, una reforma o el coche.",
      "Ver cuánto llevas gastado en cada etiqueta.",
    ],
    limit: "Lo que escribes a mano no se cambia: la regla rellena lo que falta.",
    example: {
      title: "Dos reglas y una etiqueta",
      rows: [
        { name: "Contiene «gasolinera»", detail: "Categoría", value: "Coche" },
        { name: "Contiene «renfe»", detail: "Categoría y etiqueta", value: "Viajes" },
        { name: "Escapada de abril", detail: "Etiqueta · 14 gastos", value: "386,20 €" },
      ],
    },
  },
  [BUDGETS_PATH]: {
    label: "Presupuestos",
    title: `Presupuesto mensual por categorías · ${site.name}`,
    description: "Pon un límite al mes a las categorías en las que más gastas y mira de un vistazo cuánto te queda. La barra cambia de color cuando te acercas. Gratis.",
    heading: "Un límite al mes para lo que más se te va",
    summary: "Cuánto te queda este mes en cada categoría.",
    intro: "Eliges una categoría, le pones un límite y la app va restando lo que gastas. Sabes cuánto te queda antes de pasarte, no después.",
    can: [
      "Poner un límite mensual a cada categoría de gasto.",
      "Ver lo gastado, lo que queda y el total de todos tus presupuestos.",
      "Notar que te acercas: la barra cambia de color al llegar al 85 %.",
      "Cambiar o quitar un límite cuando quieras.",
    ],
    limit: "Un presupuesto no bloquea ningún pago: te enseña cómo vas con lo que tienes apuntado.",
    example: {
      title: "Presupuestos de un mes",
      rows: [
        { name: "Supermercado", detail: "Quedan 88 €", value: "212 de 300 €" },
        { name: "Restaurantes", detail: "Te estás acercando", value: "104 de 120 €" },
        { name: "Ocio", detail: "Quedan 45 €", value: "35 de 80 €" },
      ],
      total: { name: "Total", value: "351 de 500 €" },
    },
  },
  [routes.accounts]: {
    label: "Cuentas",
    title: `Tus cuentas y las compartidas, con su saldo · ${site.name}`,
    description: "Lleva el saldo del banco, el ahorro, el efectivo y la tarjeta en un sitio. Comparte una cuenta con tu pareja o tu piso y mira quién debe a quién.",
    heading: "Cuánto tienes en cada sitio, y con quién lo compartes",
    summary: "Saldos de banco, ahorro, efectivo y tarjeta, también compartidos.",
    intro: "Creas una cuenta por cada sitio donde tienes dinero y dices de cuál sale cada gasto. El saldo se actualiza solo con lo que apuntas.",
    can: [
      "Llevar cuentas de banco, ahorro, efectivo y tarjeta, cada una en su moneda.",
      "Apuntar traspasos entre ellas sin que cuenten como gasto.",
      "Compartir una cuenta con hasta 5 personas y elegir qué puede hacer cada una.",
      "Repartir los gastos por porcentajes y ver quién debe a quién.",
      "Dejar de compartir cuando quieras.",
    ],
    limit: "Solo lleva las cuentas: no mueve dinero ni se conecta a tu banco.",
    example: {
      title: "Tres cuentas",
      rows: [
        { name: "Cuenta de siempre", detail: "Banco", value: "1.240,00 €" },
        { name: "Colchón", detail: "Ahorro", value: "3.500,00 €" },
        { name: "Piso", detail: "Compartida · Lucía te debe 32 €", value: "410,00 €" },
      ],
      total: { name: "En total", value: "5.150,00 €" },
    },
  },
  [routes.splits]: {
    label: "Dividir gastos",
    title: `Reparte la cuenta y mira quién te ha pagado · ${site.name}`,
    description: "Escribe el total y los nombres: sale lo que paga cada persona y marcas quién ha pagado. Envía un enlace para que vean su parte sin registrarse.",
    heading: "Has pagado tú: reparte la cuenta y cobra lo que toca",
    summary: "Cuánto pone cada uno y quién te ha pagado ya.",
    intro: "Una cena, un viaje, un regalo. Escribes el total y los nombres, la app calcula la parte de cada uno hasta el último céntimo y tú vas marcando los pagos.",
    can: [
      "Repartir a partes iguales o poner a mano lo de cada uno, hasta 30 personas.",
      "Enviar un enlace para que cada cual vea su parte sin crear cuenta.",
      "Recibir un aviso cuando alguien dice que ya ha pagado, y confirmarlo.",
      "Ver lo cobrado, lo que falta y cuánto te deben en total.",
    ],
    limit: "No cobra por ti: el dinero os lo pasáis por Bizum, transferencia o en efectivo.",
    example: {
      title: "Cena de 100 € entre cuatro",
      rows: [
        { name: "Marta", detail: "Te ha pagado", value: "25,00 €" },
        { name: "Iván", detail: "Te ha pagado", value: "25,00 €" },
        { name: "Noa", detail: "Todavía no", value: "25,00 €" },
      ],
      total: { name: "Te falta por cobrar", value: "25,00 €" },
    },
  },
  [routes.recurring]: {
    label: "Recurrentes",
    title: `Suscripciones, recibos e hipoteca bajo control · ${site.name}`,
    description: "Añade una vez la hipoteca, el seguro, las suscripciones o la nómina y mira cuánto entra y sale cada mes, qué toca después y cuánto te queda por pagar.",
    heading: "Lo que se repite cada mes, apuntado una sola vez",
    summary: "Hipoteca, seguros, suscripciones y nómina, con su próxima fecha.",
    intro: "Lo añades una vez y la app sabe cuándo toca. Eliges si se apunta solo ese día o si prefieres confirmarlo con su importe real.",
    can: [
      "Añadir gastos e ingresos que se repiten cada semana, cada mes o cada año.",
      "Dejar que se apunten solos o confirmarlos uno a uno.",
      "Llevar una hipoteca o un préstamo y ver cómo baja lo que debes.",
      "Recibir propuestas a partir de lo que ya se repite en tus movimientos.",
      "Pausar uno sin perder su historial.",
    ],
    limit: "No da de baja suscripciones ni paga recibos: te dice cuáles tienes y cuánto suman.",
    example: {
      title: "Lo que sale cada mes",
      rows: [
        { name: "Alquiler", detail: "Día 1 · se apunta solo", value: "720,00 €" },
        { name: "Seguro del coche", detail: "Una vez al año · 312 €", value: "26,00 €" },
        { name: "Música", detail: "Día 14 · lo confirmas tú", value: "10,99 €" },
      ],
      total: { name: "Al mes", value: "756,99 €" },
    },
  },
  [routes.agenda]: {
    label: "Agenda",
    title: `Agenda de cobros y pagos, con tu saldo previsto · ${site.name}`,
    description: "Mira en un calendario los recibos, las suscripciones y las nóminas que vienen y cómo quedará el saldo de tus cuentas antes de que llegue el día.",
    heading: "Lo que viene este mes, antes de que llegue",
    summary: "Un calendario de cobros y pagos, y el saldo que te quedará.",
    intro: "La agenda junta tus recurrentes y los vencimientos de tus inversiones, y calcula cómo quedará cada cuenta. Si un día te vas a quedar corto, lo ves con tiempo.",
    can: [
      "Ver los próximos cobros y pagos en lista o en calendario.",
      "Saber qué saldo tendrá cada cuenta a fin de mes.",
      "Ver cuál será el día con menos dinero en la cuenta.",
      "Confirmar desde ahí lo que ya ha llegado.",
    ],
    limit: "Cuenta lo apuntado y lo previsto, no los gastos que todavía no conoces.",
    example: {
      title: "Los próximos días",
      rows: [
        { name: "Nómina", detail: "Viernes 29", value: "+1.850,00 €" },
        { name: "Alquiler", detail: "Lunes 1", value: "−720,00 €" },
        { name: "Luz", detail: "Miércoles 3", value: "−48,20 €" },
      ],
      total: { name: "Saldo previsto", value: "2.321,80 €" },
    },
  },
  [routes.goals]: {
    label: "Objetivos",
    title: `Objetivos de ahorro con cifra y fecha · ${site.name}`,
    description: "Ponle nombre, cifra y fecha a lo que quieres conseguir y mira cuánto llevas, cuánto tienes que apartar al mes y cuándo llegarás a tu ritmo. Gratis.",
    heading: "Ahorra para algo concreto y mira cuándo llegas",
    summary: "Para qué ahorras, cuánto llevas y cuándo llegarás.",
    intro: "Un viaje, un colchón, la entrada de un piso. Apartas dinero a mano o dejas que el objetivo avance con el saldo de una cuenta.",
    can: [
      "Crear objetivos con nombre, cifra y, si quieres, una fecha.",
      "Saber cuánto apartar cada mes para llegar a tiempo.",
      "Ligar un objetivo al saldo de una de tus cuentas.",
      "Ver una estimación de cuándo llegarás con tu ritmo actual.",
    ],
    limit: "Apartar dinero aquí no lo mueve: sigue estando en tu cuenta.",
    example: {
      title: "Dos objetivos",
      rows: [
        { name: "Viaje a Japón", detail: "Para octubre · 150 € al mes", value: "1.350 de 3.000 €" },
        { name: "Colchón", detail: "Avanza con la cuenta de ahorro", value: "3.500 de 6.000 €" },
      ],
      total: { name: "Apartado", value: "4.850 €" },
    },
  },
  [routes.monthReview]: {
    label: "Cierre del mes",
    title: `Repaso de tu mes: qué ha subido y qué ha bajado · ${site.name}`,
    description: "Cuando acaba el mes, un repaso te dice qué categorías han subido o bajado, qué suscripciones han cambiado de precio y qué queda por revisar.",
    heading: "El repaso de tu mes, ya hecho",
    summary: "Qué ha cambiado frente al mes anterior y qué conviene mirar.",
    intro: "Al terminar cada mes, la app lo compara con el anterior y con tu media. En un minuto sabes qué ha cambiado y qué merece una segunda mirada.",
    can: [
      "Ver qué categorías han subido o bajado, y cuánto.",
      "Enterarte de una suscripción nueva, repetida o que ha subido de precio.",
      "Repasar los recurrentes que esperabas y no han llegado.",
      "Ver cómo han avanzado tus objetivos y tu saldo.",
    ],
    limit: "Compara meses completos: hace falta tener apuntado al menos uno anterior.",
    example: {
      title: "Noviembre frente a octubre",
      rows: [
        { name: "Restaurantes", detail: "De 96 € a 148 €", value: "+52 €" },
        { name: "Transporte", detail: "De 80 € a 41 €", value: "−39 €" },
        { name: "Vídeo", detail: "Ha subido de precio", value: "+2 €" },
      ],
    },
  },
  [routes.investments]: {
    label: "Inversiones",
    title: `Cuánto valen hoy tus inversiones, juntas · ${site.name}`,
    description: "Acciones, ETF, fondos, criptomonedas y depósitos en una sola lista, con lo que valen hoy y lo que has ganado o perdido desde que los compraste.",
    heading: "Lo que valen hoy todas tus inversiones",
    summary: "Acciones, ETF, fondos y cripto, a precio de hoy.",
    intro: "Dices qué compraste, cuánto y cuándo. La app busca el precio de hoy y te enseña cuánto vale, cuánto ganas o pierdes y cómo se reparte.",
    can: [
      "Seguir criptomonedas, acciones, ETF y fondos con su precio actual.",
      "Añadir depósitos, letras, planes de pensiones, crowdfunding o metales.",
      "Ver la ganancia de lo que ya vendiste y de lo que sigues teniendo.",
      "Mirar la evolución desde un mes hasta todo el periodo.",
      "Ver cada activo en tu moneda, aunque cotice en otra.",
    ],
    limit: "No compra, no vende y no recomienda inversiones. Los precios pueden llegar con retraso.",
    example: {
      title: "Una cartera de ejemplo",
      rows: [
        { name: "ETF mundial", detail: "12 participaciones", value: "1.284,00 €" },
        { name: "Bitcoin", detail: "0,01 BTC", value: "640,00 €" },
        { name: "Letra a 12 meses", detail: "Vence en junio", value: "1.000,00 €" },
      ],
      total: { name: "Valor de hoy", value: "2.924,00 €" },
    },
  },
  [routes.connections]: {
    label: "Conexiones",
    title: `Conecta tu bróker o exchange en solo lectura · ${site.name}`,
    description: "Trae solas tus operaciones de Interactive Brokers, Trading 212, Indexa Capital, Bitvavo y Bit2Me con una clave de solo lectura, que se guarda cifrada.",
    heading: "Tus operaciones llegan solas, sin copiarlas a mano",
    summary: "Interactive Brokers, Trading 212, Indexa, Bitvavo y Bit2Me.",
    intro: "Creas en tu bróker una clave que solo permite leer, la pegas en la app y tus compras, ventas y cobros aparecen en Inversiones. Se actualizan una vez al día.",
    can: [
      "Conectar Interactive Brokers, Trading 212, Indexa Capital, Bitvavo y Bit2Me.",
      "Importar el archivo de DEGIRO o Trade Republic, si prefieres no conectar nada.",
      "Revisar lo dudoso antes de que cuente en tu cartera.",
      "Desconectar cuando quieras: la clave se borra.",
    ],
    limit: `${site.name} nunca compra, vende ni mueve dinero. Al crear la clave, marca solo los permisos de lectura.`,
    example: {
      title: "Dos conexiones",
      rows: [
        { name: "Trading 212", detail: "Leído hoy · 38 operaciones", value: "4.120,00 €" },
        { name: "Bitvavo", detail: "Leído hoy · 12 operaciones", value: "915,00 €" },
      ],
      total: { name: "En Inversiones", value: "5.035,00 €" },
    },
  },
  [DIVIDENDS_PATH]: {
    label: "Dividendos e intereses",
    title: `Dividendos e intereses cobrados, año a año · ${site.name}`,
    description: "Apunta los dividendos e intereses que cobras, con lo que te retuvieron, y mira cuánto has cobrado cada año y cuánto suman a cada inversión.",
    heading: "Lo que tus inversiones ya te han pagado",
    summary: "Cuánto has cobrado cada año, en bruto y en neto.",
    intro: "Apuntas cada cobro con su bruto y su retención, o llega solo si conectas tu bróker. Ves los totales por año y cuánto aporta cada inversión.",
    can: [
      "Apuntar dividendos e intereses con su bruto y lo que te retuvieron.",
      "Ver los totales de cada año.",
      "Sumar los cobros a la rentabilidad de cada inversión.",
      "Usar la divisa en la que te pagan, convertida al cambio de ese día.",
    ],
    limit: "Es un resumen de lo que apuntas, no una declaración de impuestos: compáralo con el certificado de tu entidad.",
    example: {
      title: "Cobros de un año",
      rows: [
        { name: "ETF mundial", detail: "4 cobros", value: "38,60 €" },
        { name: "Letra a 12 meses", detail: "Al vencer", value: "24,00 €" },
        { name: "Retenciones", detail: "En origen y en España", value: "−11,90 €" },
      ],
      total: { name: "Neto cobrado", value: "50,70 €" },
    },
  },
  [routes.wallets]: {
    label: "Carteras",
    title: `El saldo de tus wallets, en solo lectura · ${site.name}`,
    description: `Pega la dirección pública de tu Ledger, Trezor, MetaMask o Phantom y mira su saldo en euros. ${walletNetworks.length} redes, solo lectura y sin pedirte la frase semilla.`,
    heading: "Mira tus wallets sin poner nada en riesgo",
    summary: `Ledger, MetaMask o Phantom, en ${walletNetworks.length} redes y solo lectura.`,
    intro: "Con la dirección pública basta para ver el saldo, y con ella nadie puede mover nada. Tus monedas aparecen en euros, junto al resto de tu dinero.",
    can: [
      `Añadir direcciones de ${walletNetworks.length} redes, como Bitcoin, Ethereum, Solana, XRP o Tron.`,
      "Usar la xpub para ver todas las direcciones de una cuenta de Bitcoin.",
      "Ver qué monedas y tokens hay en cada wallet, a precio de hoy.",
      "Sumar tus wallets a tu patrimonio.",
    ],
    limit: "No hay ningún campo para claves privadas ni frases semilla. Si alguien te las pide, es un fraude.",
    example: {
      title: "Dos wallets",
      rows: [
        { name: "Ledger", detail: "Bitcoin · solo lectura", value: "1.920,00 €" },
        { name: "MetaMask", detail: "Ethereum · 3 tokens", value: "430,00 €" },
      ],
      total: { name: "En total", value: "2.350,00 €" },
    },
  },
  [routes.properties]: {
    label: "Inmuebles",
    title: `Tu casa, tu hipoteca y lo que ya es tuyo · ${site.name}`,
    description: "Añade tu casa, un piso alquilado, un local o un garaje: cuánto vale, cuánto debes y qué parte ya es tuya. Suma a tu patrimonio y calcula el alquiler.",
    heading: "Cuánto vale tu casa y cuánto es ya tuya",
    summary: "Valor, hipoteca y alquiler, sumados a tu patrimonio.",
    intro: "Pones lo que te costó y la app estima lo que vale hoy con el índice de precios del INE, o escribes tú el valor. Con la hipoteca, ves la parte que ya es tuya.",
    can: [
      "Añadir viviendas, locales, garajes o terrenos, también si son de varios.",
      "Estimar el valor de una vivienda en España con el índice del INE.",
      "Ligar la hipoteca para que la deuda baje con cada cuota.",
      "Calcular la rentabilidad bruta y neta de un alquiler.",
      "Verlo todo en tu patrimonio neto.",
    ],
    limit: "La estimación sale de un índice de precios medio: no es una tasación.",
    example: {
      title: "Un piso de ejemplo",
      rows: [
        { name: "Valor estimado", detail: "Con el índice del INE", value: "184.000 €" },
        { name: "Hipoteca", detail: "Baja con cada cuota", value: "−112.000 €" },
      ],
      total: { name: "Ya es tuyo", value: "72.000 €" },
    },
  },
  [routes.assistants]: {
    label: "Asistentes",
    title: `Pregunta por tus gastos a Claude o ChatGPT · ${site.name}`,
    description: "Conecta Claude, ChatGPT u otro asistente y pregúntale por tus cuentas. Tú marcas qué puede ver, permiso a permiso, y lo quitas cuando quieras.",
    heading: "Pregunta por tu dinero a tu asistente de siempre",
    summary: "«¿Cuánto llevo gastado en restaurantes?», desde Claude o ChatGPT.",
    intro: "Conectas tu asistente una vez y le preguntas con tus palabras. Responde con tus datos de verdad, y solo con los que le hayas dejado ver.",
    can: [
      "Preguntar por gastos, saldos, recurrentes, objetivos e inversiones.",
      "Dar cada permiso por separado: ninguno viene marcado.",
      "Dejarle apuntar gastos e ingresos, si quieres. No puede cambiar ni borrar nada.",
      "Ver qué asistentes tienen acceso y quitárselo al momento.",
    ],
    limit: "Lo que consulte el asistente lo recibe la empresa que lo ofrece. Necesitas cuenta en ese servicio, y no todos los planes permiten conectarlo.",
    example: {
      title: "Una conversación",
      rows: [
        { name: "Tú", detail: "¿Cuánto llevo en restaurantes este mes?", value: "" },
        { name: "Tu asistente", detail: "104 € en 6 veces. Son 23 € más que el mes pasado.", value: "" },
        { name: "Tú", detail: "Apunta 12 € de la comida de hoy.", value: "" },
      ],
    },
  },
  [routes.profile]: {
    label: "Perfil público",
    title: `Un perfil para compartir tus inversiones · ${site.name}`,
    description: "Enseña qué cuentas, inversiones o wallets quieras con un enlace. Eliges una a una, quien no tiene cuenta no ve ninguna cifra y lo apagas cuando quieras.",
    heading: "Comparte lo que quieras de tu cartera, y nada más",
    summary: "Un enlace con las cuentas e inversiones que tú elijas.",
    intro: "El perfil público viene apagado. Si lo enciendes, eliges por separado qué se ve, y sirve también para invitar a quien quieras.",
    can: [
      "Elegir una a una las cuentas, los tipos de inversión y las wallets que se ven.",
      "Tener una dirección propia para compartir.",
      "Invitar a otras personas con el mismo enlace.",
      "Poner una foto y un marco.",
      "Volver a hacerlo privado en cualquier momento.",
    ],
    limit: `Quien no tiene cuenta ve los nombres de lo que compartes, sin cifras. ${site.name} no comprueba los datos de un perfil ni recomienda invertir.`,
    example: {
      title: "Tú decides qué se ve",
      rows: [
        { name: "ETF", detail: "Inversiones", value: "Se ve" },
        { name: "Cripto", detail: "Inversiones", value: "Se ve" },
        { name: "Cuenta de siempre", detail: "Banco", value: "Oculta" },
      ],
    },
  },
  [routes.links]: {
    label: "Links de interés",
    title: `Bancos, brókers y wallets explicados en un minuto · ${site.name}`,
    description: "Fichas cortas de bancos, brókers y wallets: qué son, para qué sirven, qué condiciones ponen y qué riesgos tienen, con la fecha en que se revisaron.",
    heading: "Qué ofrece cada servicio, con sus condiciones y sus riesgos",
    summary: "Fichas de bancos, brókers y wallets, con sus pegas.",
    intro: "Antes de abrir una cuenta en otro sitio, lee una ficha de un minuto: qué es, qué ventajas tiene, qué te piden y en qué tienes que fijarte.",
    can: [
      "Leer qué es cada servicio y para quién tiene sentido.",
      "Ver sus condiciones y sus riesgos en la misma ficha.",
      "Saber cuándo se revisó por última vez.",
    ],
    limit: "Algunos enlaces son de invitación: BeneficioDiario puede recibir una comisión sin coste para ti. No es asesoramiento financiero.",
    example: {
      title: "Qué trae una ficha",
      rows: [
        { name: "Qué es", detail: "En dos frases", value: "" },
        { name: "Qué te piden", detail: "Edad, residencia, mínimos", value: "" },
        { name: "En qué fijarte", detail: "Riesgos y letra pequeña", value: "" },
      ],
    },
  },
};

const TEXTS: Record<Lang, Record<FeaturePath, FeatureText>> = { es, en: featuresEn };

/** Todas, en el orden de `FEATURE_PATHS`. */
export const featuresFor = (lang: Lang): readonly Feature[] => FEATURE_PATHS.map((path) => ({ path, ...LINKS[path], ...TEXTS[lang][path] }));

export const featureAt = (path: FeaturePath, lang: Lang): Feature => ({ path, ...LINKS[path], ...TEXTS[lang][path] });
