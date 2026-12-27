import "server-only";
import { isDebt, loanBalance, ownShare, recurringBalance, valueAt } from "@/features/property/calc";
import { buildPropertyViews } from "@/features/property/service";
import { createFxConverter } from "@/features/transactions/queries";
import type { MoneyAccount, Property, RecurringExpense } from "@/lib/db/schema";
import { dateInTimeZone, type ISODate } from "@/lib/dates";
import type { HistoryPoint } from "./net-worth";

/** Lo que tiene y lo que debe la persona fuera de cuentas, inversiones y carteras. En la moneda base. */
export interface Wealth {
  /** Su parte de los inmuebles. */
  propertiesCents: number;
  propertiesCount: number;
  /** En positivo. Cada deuda cuenta una vez, esté o no vinculada a un inmueble. */
  mortgagesCents: number;
  loansCents: number;
  /** Cuentas y tarjetas con saldo negativo, en positivo. Ya restan en el total de Cuentas. */
  overdrawnCents: number;
  /** Lo que todo esto suma al patrimonio: inmuebles menos hipotecas y préstamos. */
  netCents: number;
  /** Hay una hipoteca que resta y ninguna casa que sume. */
  mortgageWithoutProperty: boolean;
  approximate: boolean;
  /** Desde cuándo hay algo que contar (para el inicio de la gráfica). */
  firstDates: ISODate[];
  /** `netCents` en cada fecha, a los tipos de cambio de hoy. */
  history: (dates: readonly ISODate[]) => Promise<HistoryPoint[]>;
}

/** Algo que suma o resta, con su valor en cada fecha. */
interface Item {
  group: "properties" | "mortgages" | "loans";
  currency: string;
  /** Positivo siempre: el signo lo pone el grupo. */
  centsAt: (date: ISODate) => number;
}

export async function getWealth({
  properties,
  recurring,
  accounts,
  currency,
  today,
}: {
  properties: readonly Property[];
  recurring: readonly RecurringExpense[];
  /** `partCents`: lo que es suyo de una cuenta compartida con porcentajes; sin él, todo el saldo. */
  accounts: readonly (Pick<MoneyAccount, "currency"> & { balanceCents: number; partCents?: number })[];
  currency: string;
  today: ISODate;
}): Promise<Wealth> {
  const fx = createFxConverter(currency);
  const views = await buildPropertyViews(properties, recurring, today);
  const debts = recurring.filter((row) => isDebt(row, today));
  const linked = new Map(properties.flatMap((p) => (p.debt?.type === "recurring" ? [[p.debt.recurringId, p] as const] : [])));

  const items: Item[] = [
    ...views.map(({ property, value, ownValueCents }): Item => ({
      group: "properties",
      currency: property.currency,
      centsAt: (date) => (date >= today ? ownValueCents : ownShare(valueAt(value.points, date), property.ownershipPercent)),
    })),
    ...properties.flatMap(({ debt, currency: own, ownershipPercent }): Item[] =>
      debt?.type === "loan" ? [{ group: "mortgages", currency: own, centsAt: (date) => ownShare(loanBalance(debt, date), debt.shared ? ownershipPercent : 100) }] : [],
    ),
    ...debts.map((row): Item => {
      const property = linked.get(row.id);
      const share = property?.debt?.shared ? property.ownershipPercent : 100;
      return {
        group: row.kind === "mortgage" ? "mortgages" : "loans",
        currency: row.currency,
        centsAt: (date) => ownShare(date >= today ? (row.pendingCents ?? 0) : recurringBalance(row, date), share),
      };
    }),
  ];

  const totalsAt = async (date: ISODate) => {
    const totals = { properties: 0, mortgages: 0, loans: 0 };
    for (const item of items) totals[item.group] += await fx.convert(item.centsAt(date), item.currency);
    return { ...totals, netCents: totals.properties - totals.mortgages - totals.loans };
  };

  const now = await totalsAt(today);
  let overdrawnCents = 0;
  for (const account of accounts) overdrawnCents -= await fx.convert(Math.min(0, account.partCents ?? account.balanceCents), account.currency);

  return {
    propertiesCents: now.properties,
    propertiesCount: properties.length,
    mortgagesCents: now.mortgages,
    loansCents: now.loans,
    overdrawnCents: overdrawnCents || 0,
    netCents: now.netCents,
    mortgageWithoutProperty: debts.some((row) => row.kind === "mortgage" && (row.pendingCents ?? 0) > 0 && !linked.has(row.id)) && properties.length === 0,
    approximate: fx.approximate,
    firstDates: [...properties.map((p) => p.purchaseDate), ...debts.map((row) => dateInTimeZone(new Date(row.createdAt)))],
    history: (dates) => Promise.all(dates.map(async (date) => ({ date, valueCents: (await totalsAt(date)).netCents }))),
  };
}
