import type { Lang } from "@/lib/i18n";
import type { GoalNeed, GoalRule, PurchaseFilter } from "./rules";
import type { Topic } from "./topics";

/**
 * Metas que puede elegir cada persona. Es una lista cerrada: nadie escribe la suya.
 * `{10}` es un importe: se escribe en la moneda de la persona (ver `goalText`).
 * El `id` se guarda: se pueden añadir, retocar u ordenar metas, pero no cambiar ni reutilizar un id.
 */
export interface PersonalGoal {
  id: string;
  text: Record<Lang, string>;
  /** Palabras para encontrarla que no salen en el texto. */
  words: string;
  rule: GoalRule;
  needs?: GoalNeed;
}

export interface PersonalGroup {
  id: string;
  title: Record<Lang, string>;
  /** Temas de las metas de Velora que hablan de lo mismo: no salen los días que cuenta esta. */
  overlaps: readonly Topic[];
  goals: readonly PersonalGoal[];
}

const BARS = ["restaurantes"];
const GROCERIES = ["supermercado"];
const SHOPPING = ["compras"];
const LEISURE = ["ocio"];
const TRANSPORT = ["transporte"];

const none = (filter: PurchaseFilter = {}): GoalRule => ({ type: "sum", max: 0, ...filter });
const under = (max: number, filter: PurchaseFilter = {}): GoalRule => ({ type: "sum", max, under: true, ...filter });
const atMost = (max: number, filter: PurchaseFilter & { below?: number; above?: number } = {}): GoalRule => ({ type: "count", max, ...filter });

const goal = (id: string, es: string, en: string, words: string, rule: GoalRule, needs?: GoalNeed): PersonalGoal => ({ id, text: { es, en }, words, rule, needs });

export const PERSONAL_GROUPS: readonly PersonalGroup[] = [
  {
    id: "horas",
    title: { es: "Por horas", en: "By time of day" },
    overlaps: ["hours"],
    goals: [
      goal("nada-antes-10", "No gastar nada antes de las 10:00", "Spend nothing before 10:00", "mañana desayuno temprano morning breakfast early", none({ to: "10:00" })),
      goal("nada-antes-12", "No gastar nada antes de las 12:00", "Spend nothing before 12:00", "mañana mediodía morning noon", none({ to: "12:00" })),
      goal("nada-antes-14", "No gastar nada antes de las 14:00", "Spend nothing before 14:00", "mañana comida morning lunch", none({ to: "14:00" })),
      goal("nada-10-14", "No gastar nada entre las 10:00 y las 14:00", "Spend nothing between 10:00 and 14:00", "mañana trabajo morning work", none({ from: "10:00", to: "14:00" })),
      goal("nada-15-20", "No gastar nada entre las 15:00 y las 20:00", "Spend nothing between 15:00 and 20:00", "tarde merienda afternoon snack", none({ from: "15:00", to: "20:00" })),
      goal("nada-tras-18", "No gastar nada después de las 18:00", "Spend nothing after 18:00", "tarde noche evening night", none({ from: "18:00" })),
      goal("nada-tras-20", "No gastar nada después de las 20:00", "Spend nothing after 20:00", "noche cena evening dinner", none({ from: "20:00" })),
      goal("nada-tras-22", "No gastar nada después de las 22:00", "Spend nothing after 22:00", "noche madrugada internet night online", none({ from: "22:00" })),
      goal("menos-5-antes-12", "Menos de {5} antes de las 12:00", "Less than {5} before 12:00", "mañana desayuno café morning breakfast coffee", under(5, { to: "12:00" })),
      goal("menos-10-antes-12", "Menos de {10} antes de las 12:00", "Less than {10} before 12:00", "mañana morning", under(10, { to: "12:00" })),
      goal("menos-15-antes-15", "Menos de {15} antes de las 15:00", "Less than {15} before 15:00", "mañana comida menú morning lunch", under(15, { to: "15:00" })),
      goal("menos-10-tras-18", "Menos de {10} después de las 18:00", "Less than {10} after 18:00", "tarde noche cena evening dinner", under(10, { from: "18:00" })),
      goal("menos-20-tras-18", "Menos de {20} después de las 18:00", "Less than {20} after 18:00", "tarde noche cena evening dinner", under(20, { from: "18:00" })),
    ],
  },
  {
    id: "comer-fuera",
    title: { es: "Comer fuera", en: "Eating out" },
    overlaps: ["eatingOut"],
    goals: [
      goal("bares-nada", "No gastar nada en bares ni restaurantes", "Spend nothing in bars or restaurants", "comer fuera café delivery domicilio cero takeaway zero", none({ in: BARS })),
      goal("desayunar-casa", "Desayunar en casa", "Have breakfast at home", "café bar tostada mañana coffee toast morning", none({ in: BARS, to: "12:00" })),
      goal("comer-casa", "Comer en casa o de táper", "Eat lunch at home or bring your own", "menú mediodía oficina tupper office packed", none({ in: BARS, from: "12:00", to: "17:00" })),
      goal("cenar-casa", "Cenar en casa", "Have dinner at home", "noche restaurante domicilio pizza night takeaway", none({ in: BARS, from: "20:00" })),
      goal("cafe-nada", "Pasar el día sin cafés de fuera", "Go the day without a coffee out", "bar cafetería desayuno café", atMost(0, { in: BARS, below: 4 })),
      goal("cafe-uno", "Un solo café fuera, como mucho", "One coffee out at most", "bar cafetería café", atMost(1, { in: BARS, below: 4 })),
      goal("bares-uno", "Un solo bar o restaurante en todo el día", "Just one bar or restaurant all day", "comer cenar lunch dinner", atMost(1, { in: BARS })),
      goal("bares-menos-5", "Menos de {5} en bares y restaurantes", "Less than {5} in bars and restaurants", "café comer coffee", under(5, { in: BARS })),
      goal("bares-menos-10", "Menos de {10} en bares y restaurantes", "Less than {10} in bars and restaurants", "comer menú lunch", under(10, { in: BARS })),
      goal("bares-menos-20", "Menos de {20} en bares y restaurantes", "Less than {20} in bars and restaurants", "comer cenar menú lunch dinner", under(20, { in: BARS })),
      goal("super-gana-bares", "Gastar más en el súper que en bares", "Spend more at the supermarket than in bars", "cocinar comida casa cook groceries", { type: "less", x: BARS, y: GROCERIES }),
    ],
  },
  {
    id: "supermercado",
    title: { es: "Supermercado", en: "Supermarket" },
    overlaps: ["supermarket"],
    goals: [
      goal("super-nada", "No pisar el súper", "Stay out of the supermarket", "compra comida nevera despensa groceries fridge", none({ in: GROCERIES })),
      goal("super-uno", "Una sola visita al súper", "Just one trip to the supermarket", "compra lista groceries list", atMost(1, { in: GROCERIES })),
      goal("super-menos-15", "Menos de {15} en el súper", "Less than {15} at the supermarket", "compra comida groceries", under(15, { in: GROCERIES })),
      goal("super-menos-30", "Menos de {30} en el súper", "Less than {30} at the supermarket", "compra comida groceries", under(30, { in: GROCERIES })),
      goal("super-menos-50", "Menos de {50} en el súper", "Less than {50} at the supermarket", "compra semanal weekly groceries", under(50, { in: GROCERIES })),
      goal("super-menos-80", "Menos de {80} en el súper", "Less than {80} at the supermarket", "compra grande mensual monthly groceries", under(80, { in: GROCERIES })),
      goal("super-manana", "Ir al súper solo antes de las 15:00", "Only go to the supermarket before 15:00", "compra mañana tarde hambre hungry morning afternoon", none({ in: GROCERIES, from: "15:00" })),
      goal("super-sin-sueltas", "Sin compras sueltas de menos de {5} en el súper", "No odd supermarket purchases under {5}", "picar snack pan bread", atMost(0, { in: GROCERIES, below: 5 })),
    ],
  },
  {
    id: "caprichos",
    title: { es: "Ropa, casa y caprichos", en: "Clothes, home and treats" },
    overlaps: ["treats"],
    goals: [
      goal("compras-nada", "No comprar ropa, tecnología ni cosas de casa", "Buy no clothes, tech or homeware", "capricho impulso amazon tienda online zapatos móvil impulse shop shoes phone", none({ in: SHOPPING })),
      goal("compras-menos-10", "Menos de {10} en compras", "Less than {10} on shopping", "capricho ropa treat clothes", under(10, { in: SHOPPING })),
      goal("compras-menos-20", "Menos de {20} en compras", "Less than {20} on shopping", "capricho ropa treat clothes", under(20, { in: SHOPPING })),
      goal("compras-menos-40", "Menos de {40} en compras", "Less than {40} on shopping", "ropa rebajas regalo clothes sales gift", under(40, { in: SHOPPING })),
      goal("no-comida-uno", "Una sola compra que no sea comida", "Just one purchase that isn’t food", "capricho impulso treat impulse", atMost(1, { in: ["compras", "ocio", "regalos", "otros-gastos"] })),
      goal("compras-noche", "No comprar caprichos después de las 21:00", "Buy no treats after 21:00", "online noche amazon impulso night impulse", none({ in: SHOPPING, from: "21:00" })),
      goal("caprichos-ocio-25", "Caprichos y ocio, menos de {25} juntos", "Treats and leisure, less than {25} combined", "impulso impulse", under(25, { in: ["compras", "ocio"] })),
    ],
  },
  {
    id: "ocio",
    title: { es: "Ocio", en: "Leisure" },
    overlaps: ["treats"],
    goals: [
      goal("ocio-nada", "Un plan gratis: cero en ocio", "A free plan: nothing on leisure", "cine concierto juegos parque cinema gig games park", none({ in: LEISURE })),
      goal("ocio-menos-10", "Menos de {10} en ocio", "Less than {10} on leisure", "cine juegos cinema games", under(10, { in: LEISURE })),
      goal("ocio-menos-20", "Menos de {20} en ocio", "Less than {20} on leisure", "cine concierto salir cinema gig night out", under(20, { in: LEISURE })),
      goal("ocio-menos-40", "Menos de {40} en ocio", "Less than {40} on leisure", "concierto salir fiesta gig party night out", under(40, { in: LEISURE })),
      goal("ocio-uno", "Un solo plan de pago", "Just one paid plan", "cine entradas cinema tickets", atMost(1, { in: LEISURE })),
      goal("ocio-bares-30", "Ocio y bares, menos de {30} juntos", "Leisure and bars, less than {30} combined", "salir fiesta copas party drinks", under(30, { in: ["ocio", "restaurantes"] })),
    ],
  },
  {
    id: "moverse",
    title: { es: "Moverse", en: "Getting around" },
    overlaps: ["moving"],
    goals: [
      goal("transporte-nada", "Cero en transporte", "Nothing on transport", "andar bici metro bus taxi walk bike tube", none({ in: TRANSPORT })),
      goal("transporte-menos-3", "Menos de {3} en transporte", "Less than {3} on transport", "metro bus tube", under(3, { in: TRANSPORT })),
      goal("transporte-menos-6", "Menos de {6} en transporte", "Less than {6} on transport", "metro bus taxi tube", under(6, { in: TRANSPORT })),
      goal("transporte-menos-15", "Menos de {15} en transporte", "Less than {15} on transport", "taxi tren parking train", under(15, { in: TRANSPORT })),
      goal("transporte-dos", "Dos viajes de pago como mucho", "Two paid trips at most", "metro bus ida vuelta tube return", atMost(2, { in: TRANSPORT })),
      goal("gasolina-nada", "No echar gasolina", "Buy no fuel", "coche moto diésel combustible car petrol", none({ in: ["combustible"] })),
      goal("moverse-gratis", "Moverse gratis: ni transporte ni gasolina", "Get around for free: no transport, no fuel", "andar bici coche walk bike car petrol", none({ in: ["transporte", "combustible"] })),
    ],
  },
  {
    id: "total",
    title: { es: "Total del día", en: "Daily total" },
    overlaps: ["total"],
    goals: [
      goal("total-nada", "Un día sin gastar nada", "A day without spending anything", "cero reto no spend zero challenge", none()),
      goal("total-menos-5", "Menos de {5} en todo el día", "Less than {5} all day", "total máximo limit", under(5)),
      goal("total-menos-10", "Menos de {10} en todo el día", "Less than {10} all day", "total máximo limit", under(10)),
      goal("total-menos-15", "Menos de {15} en todo el día", "Less than {15} all day", "total máximo limit", under(15)),
      goal("total-menos-20", "Menos de {20} en todo el día", "Less than {20} all day", "total máximo limit", under(20)),
      goal("total-menos-30", "Menos de {30} en todo el día", "Less than {30} all day", "total máximo limit", under(30)),
      goal("total-menos-50", "Menos de {50} en todo el día", "Less than {50} all day", "total máximo limit", under(50)),
      goal("total-menos-80", "Menos de {80} en todo el día", "Less than {80} all day", "total máximo fin de semana limit weekend", under(80)),
      goal("categoria-menos-20", "Menos de {20} en cada categoría", "Less than {20} in each category", "repartir límite split limit", { type: "cap", max: 20, under: true }),
    ],
  },
  {
    id: "numero",
    title: { es: "Número de compras", en: "Number of purchases" },
    overlaps: ["count", "pace", "variety", "amounts"],
    goals: [
      goal("compras-una", "Una compra como mucho", "One purchase at most", "veces pagos times payments", atMost(1)),
      goal("compras-dos", "Dos compras como mucho", "Two purchases at most", "veces pagos times payments", atMost(2)),
      goal("compras-tres", "Tres compras como mucho", "Three purchases at most", "veces pagos times payments", atMost(3)),
      goal("compras-cuatro", "Cuatro compras como mucho", "Four purchases at most", "veces pagos times payments", atMost(4)),
      goal("ninguna-bajo-3", "Ninguna compra de menos de {3}", "No purchase under {3}", "hormiga pequeño café small coffee", atMost(0, { below: 3 })),
      goal("ninguna-sobre-20", "Ninguna compra de más de {20}", "No purchase over {20}", "grande cara big expensive", atMost(0, { above: 20 })),
      goal("ninguna-sobre-50", "Ninguna compra de más de {50}", "No purchase over {50}", "grande cara big expensive", atMost(0, { above: 50 })),
      goal("pausa-dos-horas", "Dejar dos horas entre compra y compra", "Leave two hours between purchases", "impulso esperar impulse wait", { type: "gap", minutes: 120 }),
      goal("sitio-sin-repetir", "No comprar dos veces en el mismo sitio", "Don’t buy from the same place twice", "repetir tienda repeat shop", { type: "unique", of: "place" }),
    ],
  },
  {
    id: "mejor",
    title: { es: "Mejor que antes", en: "Better than before" },
    overlaps: ["better"],
    goals: [
      goal("menos-que-ayer", "Gastar menos que ayer", "Spend less than yesterday", "comparar bajar compare", { type: "reference", to: "yesterday" }),
      goal("menos-que-semana", "Gastar menos que hace una semana", "Spend less than a week ago", "comparar mismo día compare same day", { type: "reference", to: "weekAgo" }),
      goal("menos-que-media", "Gastar menos que mi media diaria", "Spend less than my daily average", "comparar promedio compare", { type: "reference", to: "average" }),
      goal("media-20-abajo", "Quedarme un 20 % por debajo de mi media", "Stay 20% below my average", "comparar promedio compare", { type: "reference", to: "average", factor: 0.8 }),
      goal("media-mitad", "Gastar la mitad que un día normal", "Spend half of what I do on a normal day", "comparar promedio compare average", { type: "reference", to: "average", factor: 0.5 }),
      goal("menos-compras-que-ayer", "Hacer menos compras que ayer", "Make fewer purchases than yesterday", "comparar veces compare times", { type: "reference", to: "yesterdayCount" }),
    ],
  },
  {
    id: "apuntar",
    title: { es: "Tener todo apuntado", en: "Everything logged" },
    overlaps: ["receipts", "logging", "detail", "payments", "accounts"],
    goals: [
      goal("tickets-todos", "Escanear todos los tickets", "Scan every receipt", "foto recibo orden photo tidy", { type: "every", has: "receipt" }),
      goal("tickets-uno", "Escanear al menos un ticket", "Scan at least one receipt", "foto recibo orden photo tidy", { type: "some", has: "receipt" }),
      goal("apuntar-una-hora", "Apuntar cada compra en menos de una hora", "Log every purchase within an hour", "rápido al momento orden quick tidy", { type: "soon", minutes: 60 }),
      goal("apuntado-22", "Tener el día apuntado antes de las 22:00", "Have the day logged before 22:00", "noche orden night tidy", { type: "loggedBy", at: "22:00" }),
      goal("nota-todas", "Poner una nota en cada compra", "Add a note to every purchase", "motivo por qué orden reason why tidy", { type: "every", has: "note" }),
      goal("sin-otros", "No dejar nada en «Otros gastos»", "Leave nothing in “Other expenses”", "categoría clasificar orden category sort tidy", { type: "every", has: "category" }),
      goal("pago-todas", "Apuntar cómo pago cada compra", "Log how I pay for every purchase", "tarjeta efectivo bizum card cash", { type: "every", has: "method" }),
      goal("cuenta-todas", "Asignar cada compra a su cuenta", "Assign every purchase to its account", "banco cuadrar saldo bank balance", { type: "every", has: "account" }, "accounts"),
    ],
  },
  {
    id: "ahorro",
    title: { es: "Ahorro y presupuestos", en: "Savings and budgets" },
    overlaps: ["savings", "budgets"],
    goals: [
      goal("ahorro-1", "Apartar {1} en ahorro", "Put {1} into savings", "hucha guardar traspaso piggy bank transfer", { type: "save", amount: 1 }, "savings"),
      goal("ahorro-2", "Apartar {2} en ahorro", "Put {2} into savings", "hucha guardar traspaso piggy bank transfer", { type: "save", amount: 2 }, "savings"),
      goal("ahorro-5", "Apartar {5} en ahorro", "Put {5} into savings", "hucha guardar traspaso piggy bank transfer", { type: "save", amount: 5 }, "savings"),
      goal("ahorro-10", "Apartar {10} en ahorro", "Put {10} into savings", "hucha guardar traspaso piggy bank transfer", { type: "save", amount: 10 }, "savings"),
      goal("ahorro-por-compra", "Apartar {1} por cada compra", "Put {1} aside for every purchase", "hucha redondeo piggy bank round up", { type: "save", perPurchase: 1 }, "savings"),
      goal("ahorro-mas-barata", "Apartar lo que cueste mi compra más barata", "Put aside the price of my cheapest purchase", "hucha guardar piggy bank save", { type: "save", cheapest: true }, "savings"),
      goal("ahorro-10-por-ciento", "Apartar el 10 % de lo que gaste", "Put aside 10% of what I spend", "hucha porcentaje piggy bank percent", { type: "save", share: 0.1 }, "savings"),
      goal("presupuestos-ritmo", "Ir por debajo del ritmo de todos mis presupuestos", "Stay under pace on all my budgets", "límite mes categoría limit month category", { type: "pace" }, "budget"),
    ],
  },
];

const BY_ID = new Map(PERSONAL_GROUPS.flatMap((group) => group.goals.map((g) => [g.id, { goal: g, group }] as const)));

export const findPersonalGoal = (id: string): PersonalGoal | null => BY_ID.get(id)?.goal ?? null;

export const overlapsOf = (id: string | null): readonly Topic[] => (id ? (BY_ID.get(id)?.group.overlaps ?? []) : []);
