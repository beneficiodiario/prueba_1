/** Reglas de las metas: qué se comprueba con lo que la persona ha apuntado ese día. Módulo puro. */

type Trait = "receipt" | "note" | "method" | "account" | "place" | "category";

/** Qué compras mira una regla. Sin nada, todas. Los importes van en euros (ver `goalUnit`). */
export interface PurchaseFilter {
  in?: readonly string[];
  /** Desde esa hora, incluida. */
  from?: string;
  /** Hasta esa hora, sin incluirla. */
  to?: string;
}

export type GoalRule =
  /** Lo gastado no pasa de `max` (con `under`, tiene que quedarse por debajo). */
  | ({ type: "sum"; max: number; under?: true } & PurchaseFilter)
  /** Como mucho `max` compras; `below` y `above` cuentan solo las más baratas o más caras. */
  | ({ type: "count"; max: number; below?: number; above?: number } & PurchaseFilter)
  /** Minutos que tienen que pasar entre una compra y la siguiente. */
  | { type: "gap"; minutes: number }
  /** Todas las compras caben en esos minutos. */
  | { type: "span"; minutes: number }
  | { type: "distinctCategories"; max: number }
  | { type: "unique"; of: "place" | "category" }
  /** Ninguna categoría pasa de `max`. */
  | { type: "cap"; max: number; under?: true }
  /** Se gasta menos en `x` que en `y` (o nada en `x`). */
  | { type: "less"; x: readonly string[]; y: readonly string[] }
  | { type: "reference"; to: "yesterday" | "weekAgo" | "average" | "yesterdayCount" | "yesterdayMax"; factor?: number }
  /** Ningún presupuesto va más deprisa que el mes. */
  | { type: "pace" }
  | { type: "biggest"; has: "receipt" | "note" }
  | { type: "every"; has: Trait; above?: number }
  | { type: "some"; has: "receipt" }
  | { type: "sameMethod" }
  /** Cada compra, apuntada como mucho a esos minutos de hacerla. */
  | { type: "soon"; minutes: number }
  /** Todo apuntado ese mismo día antes de esa hora. */
  | { type: "loggedBy"; at: string }
  /** Dinero pasado a una cuenta de ahorro. */
  | { type: "save"; amount?: number; perPurchase?: number; cheapest?: true; share?: number };

/** Lo que hace falta para que la meta tenga sentido para esa persona. */
export type GoalNeed = "yesterday" | "history" | "accounts" | "savings" | "budget";

export interface Purchase {
  id: string;
  categoryId: string;
  /** En la moneda de la persona. */
  cents: number;
  /** Minutos desde las 00:00; null si no se sabe la hora. */
  minutes: number | null;
  /** Comercio, para comparar; null si no se ha apuntado. */
  place: string | null;
  method: string | null;
  receipt: boolean;
  note: boolean;
  account: boolean;
  /** Cuándo se apuntó, en minutos desde las 00:00 del día de la compra (más de 1.440 si fue otro día). */
  loggedAt: number;
}

export interface DayFacts {
  /** Las compras del día que cuentan para las metas (`countsForGoals`). */
  purchases: readonly Purchase[];
  /** Cuánto vale «1» en las metas, en unidades menores de su moneda (100 en euros). */
  unitCents: number;
  savedCents: number;
  yesterdayCents: number;
  yesterdayCount: number;
  yesterdayMaxCents: number;
  weekAgoCents: number;
  /** Media diaria de los días anteriores. */
  averageCents: number;
  onPace: boolean;
}

/** `time`: depende de la hora de alguna compra que no la tiene. */
export type Outcome = "met" | "failed" | "time";

/** Recibos, salud y estudios: una meta no puede empujar a nadie a dejar de pagarlos. */
export const EXEMPT_CATEGORIES: readonly string[] = ["vivienda", "suministros", "seguros", "impuestos", "salud", "educacion", "suscripciones"];

/** Tampoco cuentan los cargos domiciliados: se cobran solos, y sin hora. */
export const countsForGoals = (tx: { categoryId: string; paymentMethod: string | null }): boolean =>
  tx.paymentMethod !== "direct_debit" && !EXEMPT_CATEGORIES.includes(tx.categoryId);

export const toMinutes = (clock: string): number => {
  const [h, m] = clock.split(":").map(Number);
  return h * 60 + m;
};

const total = (list: readonly Purchase[]) => list.reduce((sum, p) => sum + p.cents, 0);
const highest = (list: readonly Purchase[]) => list.reduce((max, p) => Math.max(max, p.cents), 0);
/** La compra más cara; más de una si empatan. */
const biggest = (list: readonly Purchase[]) => list.filter((p) => p.cents === highest(list));
const decide = (ok: boolean): Outcome => (ok ? "met" : "failed");

function has(p: Purchase, trait: Trait): boolean {
  if (trait === "category") return p.categoryId !== "otros-gastos";
  return Boolean(p[trait]);
}

function inFilter(p: Purchase, filter: PurchaseFilter & { below?: number; above?: number }, unit: number): boolean {
  return (
    (!filter.in || filter.in.includes(p.categoryId)) &&
    (filter.below === undefined || p.cents < filter.below * unit) &&
    (filter.above === undefined || p.cents > filter.above * unit)
  );
}

const inWindow = (minutes: number, { from, to }: PurchaseFilter) => (!from || minutes >= toMinutes(from)) && (!to || minutes < toMinutes(to));

/** Una compra sin hora puede caer en el rato que se vigila, salvo que ese mismo día se apuntara antes de que empezase. */
const mayFit = (p: Purchase, filter: PurchaseFilter) =>
  p.minutes !== null ? inWindow(p.minutes, filter) : !(filter.from && p.loggedAt >= 0 && p.loggedAt < toMinutes(filter.from));

/** Compras sin hora que podrían cambiar el resultado: basta con saber la suya para decidirlo. */
export function purchasesMissingTime(rule: GoalRule, facts: DayFacts): Purchase[] {
  if (evaluate(rule, facts) !== "time") return [];
  const filter = rule.type === "sum" || rule.type === "count" ? rule : {};
  return facts.purchases.filter((p) => p.minutes === null && inFilter(p, filter, facts.unitCents) && mayFit(p, filter));
}

export function evaluate(rule: GoalRule, facts: DayFacts): Outcome {
  const { purchases, unitCents: unit } = facts;
  const timed = purchases.filter((p) => p.minutes !== null).sort((a, b) => a.minutes! - b.minutes!);
  const untimed = purchases.length - timed.length;

  switch (rule.type) {
    case "sum":
    case "count": {
      const fits = (list: Purchase[]) => {
        if (rule.type === "count") return list.length <= rule.max;
        return rule.under ? total(list) < rule.max * unit : total(list) <= rule.max * unit;
      };
      const matching = purchases.filter((p) => inFilter(p, rule, unit));
      if (!rule.from && !rule.to) return decide(fits(matching));
      if (!fits(matching.filter((p) => p.minutes !== null && inWindow(p.minutes, rule)))) return "failed";
      return fits(matching.filter((p) => mayFit(p, rule))) ? "met" : "time";
    }
    case "gap":
      if (timed.some((p, i) => i > 0 && p.minutes! - timed[i - 1].minutes! < rule.minutes)) return "failed";
      return untimed > 0 && purchases.length > 1 ? "time" : "met";
    case "span":
      if (timed.length > 0 && timed[timed.length - 1].minutes! - timed[0].minutes! > rule.minutes) return "failed";
      return untimed > 0 && purchases.length > 1 ? "time" : "met";
    case "distinctCategories":
      return decide(new Set(purchases.map((p) => p.categoryId)).size <= rule.max);
    case "unique": {
      const values = purchases.map((p) => (rule.of === "place" ? p.place : p.categoryId)).filter((v) => v !== null);
      return decide(new Set(values).size === values.length);
    }
    case "cap": {
      const sums = new Map<string, number>();
      for (const p of purchases) sums.set(p.categoryId, (sums.get(p.categoryId) ?? 0) + p.cents);
      return decide([...sums.values()].every((sum) => (rule.under ? sum < rule.max * unit : sum <= rule.max * unit)));
    }
    case "less": {
      const x = total(purchases.filter((p) => rule.x.includes(p.categoryId)));
      return decide(x === 0 || x < total(purchases.filter((p) => rule.y.includes(p.categoryId))));
    }
    case "reference": {
      const value = rule.to === "yesterdayCount" ? purchases.length : rule.to === "yesterdayMax" ? highest(purchases) : total(purchases);
      const reference = {
        yesterday: facts.yesterdayCents,
        weekAgo: facts.weekAgoCents,
        average: facts.averageCents,
        yesterdayCount: facts.yesterdayCount,
        yesterdayMax: facts.yesterdayMaxCents,
      }[rule.to];
      // No se puede bajar de cero: igualarlo vale.
      return decide(value === 0 || value < reference * (rule.factor ?? 1));
    }
    case "pace":
      return decide(facts.onPace);
    case "biggest":
      return decide(purchases.length === 0 || biggest(purchases).some((p) => has(p, rule.has)));
    case "every":
      return decide(purchases.every((p) => (rule.above !== undefined && p.cents <= rule.above * unit) || has(p, rule.has)));
    case "some":
      return decide(purchases.length === 0 || purchases.some((p) => has(p, rule.has)));
    case "sameMethod":
      return decide(purchases.every((p) => p.method !== null && p.method === purchases[0].method));
    case "soon":
      if (timed.some((p) => p.loggedAt - p.minutes! > rule.minutes)) return "failed";
      return untimed > 0 ? "time" : "met";
    case "loggedBy":
      return decide(purchases.every((p) => p.loggedAt <= toMinutes(rule.at)));
    case "save": {
      const goal =
        (rule.amount ?? 0) * unit +
        (rule.perPurchase ?? 0) * unit * purchases.length +
        (rule.share ?? 0) * total(purchases) +
        (rule.cheapest && purchases.length > 0 ? Math.min(...purchases.map((p) => p.cents)) : 0);
      return decide(facts.savedCents >= Math.floor(goal));
    }
  }
}

/**
 * Cómo va durante el día:
 * `idle` aún no hay nada que mirar · `holding` va bien, pero puede romperse · `todo` falta hacer algo ·
 * `done` hecho · `broken` ya no tiene arreglo · `time` falta la hora de una compra.
 */
export type LiveState = "idle" | "holding" | "todo" | "done" | "broken" | "time";

/** Tareas: se hacen. Lo demás son límites, que se respetan hasta el final del día. */
const TASKS: readonly GoalRule["type"][] = ["biggest", "some", "save"];

/** ¿Se puede arreglar todavía? Un gasto de más no se deshace; una nota que falta se escribe. */
export function isFixable(rule: GoalRule, facts: DayFacts): boolean {
  if (rule.type === "sameMethod") return new Set(facts.purchases.map((p) => p.method).filter((m) => m !== null)).size <= 1;
  return [...TASKS, "less", "every"].includes(rule.type);
}

/** ¿Ha acabado ya el rato que vigila? */
export function windowIsOver(rule: GoalRule, now: number): boolean {
  if (rule.type === "loggedBy") return now >= toMinutes(rule.at);
  return (rule.type === "sum" || rule.type === "count") && rule.to !== undefined && now >= toMinutes(rule.to);
}

export function liveState(rule: GoalRule, facts: DayFacts, now: number): LiveState {
  const outcome = evaluate(rule, facts);
  if (outcome === "time") return "time";
  if (outcome === "failed") return isFixable(rule, facts) ? "todo" : "broken";
  if (facts.purchases.length === 0 && rule.type !== "save") return windowIsOver(rule, now) ? "holding" : "idle";
  return TASKS.includes(rule.type) ? "done" : "holding";
}

/** La compra con la que se rompió la meta, si se sabe: la primera, por hora, con la que ya no salía. */
export function breakingPurchase(rule: GoalRule, facts: DayFacts): Purchase | null {
  const timed = facts.purchases.filter((p) => p.minutes !== null).sort((a, b) => a.minutes! - b.minutes!);
  const failsWith = (n: number) => evaluate(rule, { ...facts, purchases: timed.slice(0, n) }) === "failed";
  if (failsWith(0)) return null;
  return timed.find((_, i) => failsWith(i + 1)) ?? null;
}

/** Compra que hay que retocar para cumplir una tarea pendiente (poner la nota, la forma de pago…). */
export function purchaseToFix(rule: GoalRule, facts: DayFacts): Purchase | null {
  if (evaluate(rule, facts) === "time") return purchasesMissingTime(rule, facts)[0] ?? null;
  if (evaluate(rule, facts) !== "failed" || !isFixable(rule, facts)) return null;
  if (rule.type === "biggest") return biggest(facts.purchases)[0] ?? null;
  if (rule.type === "every") return facts.purchases.find((p) => !has(p, rule.has) && !(rule.above !== undefined && p.cents <= rule.above * facts.unitCents)) ?? null;
  if (rule.type === "sameMethod") return facts.purchases.find((p) => p.method === null) ?? null;
  return null;
}

/** «10» en las metas son 10 €. En otras monedas, una cifra redonda parecida: 200 pesos mexicanos, 1.500 yenes… */
const UNIT_BY_CURRENCY: Record<string, number> = { MXN: 20, ARS: 1500, COP: 5000, CLP: 1000, PEN: 4, BRL: 6, JPY: 150, SEK: 10, NOK: 10, DKK: 10, PLN: 5 };

export const goalUnit = (currency: string): number => UNIT_BY_CURRENCY[currency.toUpperCase()] ?? 1;
