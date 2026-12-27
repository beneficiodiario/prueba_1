import { computeBalances } from "@/features/accounts/calc";
import type { MoneyAccount, MoneyTransfer, Transaction } from "@/lib/db/schema";
import type { ISODate } from "@/lib/dates";
import type { AgendaEvent } from "./types";

/** Saldo previsto de cada cuenta. Puro. */

export interface AccountForecast {
  id: string;
  name: string;
  currency: string;
  todayCents: number;
  /** Saldo el último día pedido. */
  endCents: number;
  /** El más bajo por el que pasa hasta entonces y su primer día. */
  lowestCents: number;
  lowestDate: ISODate;
}

interface Delta {
  date: ISODate;
  accountId: string;
  cents: number;
}

/** Lo que falta por mover: lo que espera confirmación cuenta como si fuera hoy. */
const stillToCome = (event: AgendaEvent, today: ISODate) => event.status === "pending" || (event.status === "planned" && event.date >= today);

export function forecastAccounts(
  accounts: readonly Pick<MoneyAccount, "id" | "name" | "currency" | "openingCents">[],
  transactions: readonly Transaction[],
  transfers: readonly MoneyTransfer[],
  events: readonly AgendaEvent[],
  today: ISODate,
  to: ISODate,
): { accounts: AccountForecast[]; unassigned: number } {
  const currencies = new Map(accounts.map((a) => [a.id, a.currency]));
  const balances = computeBalances(accounts, transactions, transfers, today);
  const deltas: Delta[] = [];
  const add = (accountId: string | null | undefined, date: ISODate, cents: number) => {
    if (accountId && currencies.has(accountId) && date <= to) deltas.push({ date: date < today ? today : date, accountId, cents });
  };

  // Lo apuntado con fecha futura todavía no está en el saldo de hoy.
  for (const tx of transactions) if (tx.date > today) add(tx.accountId, tx.date, tx.kind === "income" ? tx.amountCents : -tx.amountCents);
  for (const t of transfers) {
    if (t.date <= today) continue;
    add(t.fromAccountId, t.date, -t.amountCents);
    add(t.toAccountId, t.date, t.receivedCents);
  }

  let unassigned = 0;
  for (const event of events) {
    if (event.kind === "info" || event.amountCents === null || event.date > to || !stillToCome(event, today)) continue;
    // Sin cuenta, o en otra moneda, no se sabe a qué saldo sumarlo.
    if (!event.accountId || currencies.get(event.accountId) !== event.currency) unassigned++;
    else add(event.accountId, event.date, event.kind === "income" ? event.amountCents : -event.amountCents);
  }
  deltas.sort((a, b) => a.date.localeCompare(b.date));

  return {
    unassigned,
    accounts: accounts.map(({ id, name, currency, openingCents }) => {
      const todayCents = balances.get(id)?.balanceCents ?? openingCents;
      const own = deltas.filter((d) => d.accountId === id);
      let balance = todayCents;
      let lowest = { cents: todayCents, date: today };
      own.forEach((d, i) => {
        balance += d.cents;
        // Dentro del mismo día no se sabe qué va antes: solo cuenta cómo acaba.
        if (own[i + 1]?.date !== d.date && balance < lowest.cents) lowest = { cents: balance, date: d.date };
      });
      return { id, name, currency, todayCents, endCents: balance, lowestCents: lowest.cents, lowestDate: lowest.date };
    }),
  };
}
