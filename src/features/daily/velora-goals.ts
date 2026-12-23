import type { Lang } from "@/lib/i18n";
import type { GoalNeed, GoalRule, PurchaseFilter } from "./rules";
import type { Topic } from "./topics";
import { PAIRS } from "./velora-pairs";

/**
 * Metas de Velora. Cada una son dos retos de esta lista a la vez, siempre de temas distintos
 * (`PAIRS`, elegidas simulando días para que cuesten un poco y se puedan cumplir).
 *
 * Lo que se guarda de cada persona son POSICIONES en `PIECES` y en `PAIRS`: se puede retocar un
 * texto o añadir al final, pero no quitar ni mover. Para retirar un reto, `retired: true`.
 * `{12}` es un importe: se escribe en la moneda de la persona (ver `goalText`).
 */
export interface GoalPiece {
  topic: Topic;
  text: Record<Lang, string>;
  rule: GoalRule;
  needs?: GoalNeed;
  retired?: true;
}

const BARS = ["restaurantes"];
const GROCERIES = ["supermercado"];

const upTo = (max: number, filter: PurchaseFilter = {}): GoalRule => ({ type: "sum", max, ...filter });
const none = (filter: PurchaseFilter = {}): GoalRule => upTo(0, filter);
const atMost = (max: number, filter: PurchaseFilter & { below?: number; above?: number } = {}): GoalRule => ({ type: "count", max, ...filter });

const piece = (topic: Topic, es: string, en: string, rule: GoalRule, needs?: GoalNeed): GoalPiece => ({ topic, text: { es, en }, rule, needs });

export const PIECES: readonly GoalPiece[] = [
  piece("hours", "no gastes nada antes de las 11:00", "spend nothing before 11:00", none({ to: "11:00" })),
  piece("hours", "no gastes nada antes de las 14:00", "spend nothing before 14:00", none({ to: "14:00" })),
  piece("hours", "no gastes nada entre las 9:00 y las 13:00", "spend nothing between 9:00 and 13:00", none({ from: "9:00", to: "13:00" })),
  piece("hours", "no gastes nada entre las 15:00 y las 19:00", "spend nothing between 15:00 and 19:00", none({ from: "15:00", to: "19:00" })),
  piece("hours", "no gastes nada después de las 17:00", "spend nothing after 17:00", none({ from: "17:00" })),
  piece("hours", "no gastes nada después de las 20:00", "spend nothing after 20:00", none({ from: "20:00" })),
  piece("hours", "no pases de {5} antes de las 14:00", "spend no more than {5} before 14:00", upTo(5, { to: "14:00" })),
  piece("hours", "no pases de {12} después de las 17:00", "spend no more than {12} after 17:00", upTo(12, { from: "17:00" })),
  piece("pace", "deja al menos tres horas entre una compra y la siguiente", "leave at least three hours between one purchase and the next", { type: "gap", minutes: 180 }),
  piece("pace", "espera una hora antes de volver a comprar algo", "wait an hour before buying anything else", { type: "gap", minutes: 60 }),
  piece("pace", "junta todas tus compras en un rato de dos horas", "fit all your purchases into a two-hour window", { type: "span", minutes: 120 }),
  piece("count", "no hagas más de una compra", "make no more than one purchase", atMost(1)),
  piece("count", "no hagas más de dos compras", "make no more than two purchases", atMost(2)),
  piece("count", "no hagas más de tres compras", "make no more than three purchases", atMost(3)),
  piece("variety", "no compres dos veces en el mismo sitio", "don’t buy from the same place twice", { type: "unique", of: "place" }),
  piece("variety", "gasta en una sola categoría", "spend in just one category", { type: "distinctCategories", max: 1 }),
  piece("variety", "no toques más de dos categorías", "stick to two categories at most", { type: "distinctCategories", max: 2 }),
  piece("variety", "no repitas categoría en ninguna compra", "don’t repeat a category", { type: "unique", of: "category" }),
  piece("amounts", "no hagas ninguna compra de más de {15}", "make no purchase over {15}", atMost(0, { above: 15 })),
  piece("amounts", "no hagas ninguna compra de más de {25}", "make no purchase over {25}", atMost(0, { above: 25 })),
  piece("amounts", "no hagas ninguna compra de menos de {3}", "make no purchase under {3}", atMost(0, { below: 3 })),
  piece("amounts", "no hagas más de un pago de menos de {5}", "make no more than one payment under {5}", atMost(1, { below: 5 })),
  piece("amounts", "no hagas ninguna compra de más de {12} a partir de las 15:00", "make no purchase over {12} from 15:00", atMost(0, { above: 12, from: "15:00" })),
  piece("total", "no pases de {12} en todo el día", "spend no more than {12} all day", upTo(12)),
  piece("total", "no pases de {20} en todo el día", "spend no more than {20} all day", upTo(20)),
  piece("total", "no pases de {35} en todo el día", "spend no more than {35} all day", upTo(35)),
  piece("total", "no pases de {18} en ninguna categoría", "spend no more than {18} in any category", { type: "cap", max: 18 }),
  piece("eatingOut", "no gastes nada en bares ni restaurantes", "spend nothing in bars or restaurants", none({ in: BARS })),
  piece("eatingOut", "desayuna en casa", "have breakfast at home", none({ in: BARS, to: "12:00" })),
  piece("eatingOut", "come en casa o de táper", "eat lunch at home or bring your own", none({ in: BARS, from: "12:00", to: "17:00" })),
  piece("eatingOut", "cena en casa", "have dinner at home", none({ in: BARS, from: "20:00" })),
  piece("eatingOut", "pasa el día sin cafés de fuera", "go the day without a coffee out", atMost(0, { in: BARS, below: 4 })),
  piece("eatingOut", "no pases de {6} en bares y restaurantes", "spend no more than {6} in bars and restaurants", upTo(6, { in: BARS })),
  piece("eatingOut", "no pases de {15} en bares y restaurantes", "spend no more than {15} in bars and restaurants", upTo(15, { in: BARS })),
  piece("eatingOut", "no pagues en más de un bar o restaurante", "pay at no more than one bar or restaurant", atMost(1, { in: BARS })),
  piece("eatingOut", "gasta menos en bares que en el súper", "spend less in bars than at the supermarket", { type: "less", x: BARS, y: GROCERIES }),
  piece("supermarket", "no pises el súper", "stay out of the supermarket", none({ in: GROCERIES })),
  piece("supermarket", "no pases de {15} en el súper", "spend no more than {15} at the supermarket", upTo(15, { in: GROCERIES })),
  piece("supermarket", "no vayas al súper a partir de las 15:00", "stay out of the supermarket from 15:00", none({ in: GROCERIES, from: "15:00" })),
  piece("supermarket", "no hagas compras de menos de {6} en el súper", "make no supermarket purchase under {6}", atMost(0, { in: GROCERIES, below: 6 })),
  piece("treats", "no compres ropa, tecnología ni cosas de casa", "buy no clothes, tech or homeware", none({ in: ["compras"] })),
  piece("treats", "no gastes en caprichos ni en ocio", "spend nothing on treats or leisure", none({ in: ["compras", "ocio"] })),
  piece("treats", "no pases de {15} entre bares y ocio", "spend no more than {15} on bars and leisure combined", upTo(15, { in: ["restaurantes", "ocio"] })),
  piece("moving", "muévete sin gastar en transporte", "get around without paying for transport", none({ in: ["transporte"] })),
  piece("moving", "muévete sin gastar en transporte ni gasolina", "get around without paying for transport or fuel", none({ in: ["transporte", "combustible"] })),
  piece("better", "gasta menos que ayer", "spend less than yesterday", { type: "reference", to: "yesterday" }, "yesterday"),
  piece("better", "gasta menos que hace justo una semana", "spend less than exactly a week ago", { type: "reference", to: "weekAgo" }, "history"),
  piece("better", "quédate un 20 % por debajo de tu media diaria", "stay 20% below your daily average", { type: "reference", to: "average", factor: 0.8 }, "history"),
  piece("better", "haz menos compras que ayer", "make fewer purchases than yesterday", { type: "reference", to: "yesterdayCount" }, "yesterday"),
  piece("better", "consigue que tu mayor compra sea más barata que la de ayer", "keep your biggest purchase below yesterday’s", { type: "reference", to: "yesterdayMax" }, "yesterday"),
  piece("receipts", "escanea el ticket de tu compra más cara", "scan the receipt for your biggest purchase", { type: "biggest", has: "receipt" }),
  piece("receipts", "escanea todos los tickets", "scan every receipt", { type: "every", has: "receipt" }),
  piece("receipts", "escanea al menos un ticket", "scan at least one receipt", { type: "some", has: "receipt" }),
  piece("logging", "apunta cada compra en menos de una hora", "log every purchase within an hour", { type: "soon", minutes: 60 }),
  piece("logging", "apunta cada compra en menos de diez minutos", "log every purchase within ten minutes", { type: "soon", minutes: 10 }),
  piece("logging", "deja el día apuntado antes de las 22:00", "have the day logged before 22:00", { type: "loggedBy", at: "22:00" }),
  piece("detail", "escribe en una nota por qué hiciste tu compra más cara", "write a note on why you made your biggest purchase", { type: "biggest", has: "note" }),
  piece("detail", "pon una nota en cada compra", "add a note to every purchase", { type: "every", has: "note" }),
  piece("detail", "pon una nota en cada compra de más de {10}", "add a note to every purchase over {10}", { type: "every", has: "note", above: 10 }),
  piece("detail", "no dejes nada en «Otros gastos»", "leave nothing in “Other expenses”", { type: "every", has: "category" }),
  piece("detail", "apunta el comercio de cada compra", "log the merchant for every purchase", { type: "every", has: "place" }),
  piece("payments", "apunta cómo has pagado cada compra", "log how you paid for every purchase", { type: "every", has: "method" }),
  piece("payments", "usa la misma forma de pago en todas las compras", "use the same payment method for every purchase", { type: "sameMethod" }),
  piece("accounts", "asigna cada compra a su cuenta", "assign every purchase to its account", { type: "every", has: "account" }, "accounts"),
  piece("savings", "aparta {2} en tu cuenta de ahorro", "put {2} into your savings account", { type: "save", amount: 2 }, "savings"),
  piece("savings", "aparta {1} en ahorro por cada compra", "put {1} into savings for every purchase", { type: "save", perPurchase: 1 }, "savings"),
  piece("savings", "aparta en ahorro lo mismo que cueste tu compra más barata", "put the price of your cheapest purchase into savings", { type: "save", cheapest: true }, "savings"),
  piece("savings", "aparta en ahorro el 10 % de lo que gastes", "put 10% of what you spend into savings", { type: "save", share: 0.1 }, "savings"),
  piece("budgets", "acaba por debajo del ritmo de todos tus presupuestos", "finish the day under pace on all your budgets", { type: "pace" }, "budget"),
];

/** Los dos retos de la meta que ocupa esa posición; null si ya no existe. */
export function veloraGoal(index: number): readonly [GoalPiece, GoalPiece] | null {
  const pair = PAIRS[index];
  return pair ? [PIECES[pair[0]], PIECES[pair[1]]] : null;
}
