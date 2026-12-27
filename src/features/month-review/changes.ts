import { merchantKey } from "@/features/transactions/import/match";
import { computeCategoryBreakdown, type DateRange, type FxConverter } from "@/features/transactions/queries";
import type { Transaction } from "@/lib/db/schema";
import type { ISODate } from "@/lib/dates";
import { foldText } from "@/lib/fold";

/** Qué categorías de gasto suben y bajan entre dos meses, y qué gastos lo explican. */

/** Categorías que se enseñan por cada lado. */
const MAX_CATEGORIES = 3;
/** Gastos que se nombran en cada categoría. */
const MAX_REASONS = 2;
/** Una diferencia menor que esto (en unidades menores) no es un cambio que contar. */
const MIN_CHANGE = 100;
/** Un gasto explica el cambio si por sí solo supone al menos esta parte. */
const MIN_WEIGHT = 0.2;

/** Un comercio (o un gasto suelto) que explica parte del cambio. En la moneda base. */
export interface Reason {
  /** Comercio o nota, tal como se apuntó. null si el gasto no lleva ninguno. */
  name: string | null;
  nowCents: number;
  beforeCents: number;
  /** Cuántas veces en cada mes. */
  nowCount: number;
  beforeCount: number;
  /** Día del gasto, si es uno solo. */
  date: ISODate | null;
  /** Lo que hay que buscar para ver justo estos movimientos. null si no hay un texto que los encuentre. */
  search: string | null;
}

export interface CategoryChange {
  categoryId: string;
  nowCents: number;
  beforeCents: number;
  /** Positivo si se ha gastado más. */
  deltaCents: number;
  nowCount: number;
  beforeCount: number;
  reasons: Reason[];
}

export interface Changes {
  up: CategoryChange[];
  down: CategoryChange[];
}

const label = (tx: Transaction): string | null => tx.merchant?.trim() || tx.note?.trim() || null;

/** El texto más corto con el que el buscador de Movimientos encuentra todos: el nombre entero o, si cambia cada mes, una de sus palabras. */
export function searchFor(transactions: readonly Pick<Transaction, "merchant" | "note">[]): string | null {
  const texts = transactions.map((tx) => foldText(tx.merchant?.trim() || tx.note?.trim() || ""));
  if (texts.length === 0 || texts.some((text) => !text)) return null;
  const names = transactions.map((tx) => tx.merchant?.trim() || tx.note?.trim() || "").sort((a, b) => a.length - b.length);
  const key = merchantKey(names[0]);
  const words = key.split(" ").sort((a, b) => b.length - a.length);
  return [names[0], key, ...words].find((candidate) => candidate && texts.every((text) => text.includes(foldText(candidate)))) ?? null;
}

interface Side {
  transactions: Transaction[];
  cents: number;
}

async function reasonsFor(now: readonly Transaction[], before: readonly Transaction[], deltaCents: number, fx: FxConverter): Promise<Reason[]> {
  const groups = new Map<string, { now: Side; before: Side }>();
  const add = async (tx: Transaction, side: "now" | "before") => {
    // Sin comercio no se sabe si dos gastos son lo mismo: cada uno va por su cuenta.
    const key = merchantKey(tx.merchant) || foldText(tx.merchant?.trim() ?? "") || `#${tx.id}`;
    const group = groups.get(key) ?? { now: { transactions: [], cents: 0 }, before: { transactions: [], cents: 0 } };
    groups.set(key, group);
    group[side].transactions.push(tx);
    group[side].cents += await fx.convert(tx.amountCents, tx.currency);
  };
  for (const tx of now) await add(tx, "now");
  for (const tx of before) await add(tx, "before");

  const direction = Math.sign(deltaCents);
  return [...groups.values()]
    .map((group) => ({ ...group, weight: (group.now.cents - group.before.cents) * direction }))
    .filter(({ weight }) => weight >= Math.abs(deltaCents) * MIN_WEIGHT)
    .sort((a, b) => b.weight - a.weight)
    .slice(0, MAX_REASONS)
    .map((group): Reason => {
      const main = direction > 0 ? group.now.transactions : group.before.transactions;
      return {
        name: label(main[0]),
        nowCents: group.now.cents,
        beforeCents: group.before.cents,
        nowCount: group.now.transactions.length,
        beforeCount: group.before.transactions.length,
        date: main.length === 1 ? main[0].date : null,
        search: searchFor(main),
      };
    });
}

export async function categoryChanges(transactions: readonly Transaction[], month: DateRange, previous: DateRange, fx: FxConverter): Promise<Changes> {
  const [now, before] = await Promise.all([month, previous].map((range) => computeCategoryBreakdown(transactions, range, "expense", fx)));
  const beforeById = new Map(before.map((item) => [item.categoryId, item]));
  const all = [
    ...now.map((item) => ({ categoryId: item.categoryId, now: item, before: beforeById.get(item.categoryId) })),
    ...before.filter((item) => !now.some((n) => n.categoryId === item.categoryId)).map((item) => ({ categoryId: item.categoryId, now: undefined, before: item })),
  ].map((c) => ({ ...c, deltaCents: (c.now?.totalCents ?? 0) - (c.before?.totalCents ?? 0) }));

  const expenses = (categoryId: string, { from, to }: DateRange) =>
    transactions.filter((tx) => tx.kind === "expense" && tx.categoryId === categoryId && tx.date >= from && tx.date <= to);
  const top = (direction: 1 | -1) =>
    Promise.all(
      all
        .filter((c) => c.deltaCents * direction >= MIN_CHANGE)
        .sort((a, b) => (b.deltaCents - a.deltaCents) * direction || a.categoryId.localeCompare(b.categoryId))
        .slice(0, MAX_CATEGORIES)
        .map(async (c): Promise<CategoryChange> => ({
          categoryId: c.categoryId,
          nowCents: c.now?.totalCents ?? 0,
          beforeCents: c.before?.totalCents ?? 0,
          deltaCents: c.deltaCents,
          nowCount: c.now?.count ?? 0,
          beforeCount: c.before?.count ?? 0,
          reasons: await reasonsFor(expenses(c.categoryId, month), expenses(c.categoryId, previous), c.deltaCents, fx),
        })),
    );
  const [up, down] = await Promise.all([top(1), top(-1)]);
  return { up, down };
}
