import "server-only";
import type { AgendaContext, AgendaEvent, AgendaSource } from "@/features/agenda/types";
import { tables } from "@/lib/db";
import type { RecurringExpense } from "@/lib/db/schema";
import { routes } from "@/lib/site";
import { chargeAmount, chargeDateIn, isAutomatic, isIncome, occurrenceTxId, upcomingCharges } from "./calc";
import type { ChargeRef } from "./components/charge-sheet";

type Range = Pick<AgendaContext, "today" | "from" | "to" | "transactions">;

export function recurringEvents(rows: readonly RecurringExpense[], { today, from, to, transactions }: Range): AgendaEvent[] {
  const posted = new Map(transactions.filter((tx) => tx.id.startsWith("rec-")).map((tx) => [tx.id, tx]));
  const inRange = (date: string) => date >= from && date <= to;

  return rows.flatMap((row) => {
    const flow = isIncome(row) ? "income" : "expense";
    const common = { title: row.name, kind: flow, currency: row.currency } as const;
    const ref = { recurringId: row.id, name: row.name, flow, currency: row.currency } as const;
    const event = (date: string, status: AgendaEvent["status"], amountCents: number, accountId: string | null, charge: ChargeRef): AgendaEvent => ({
      // Por la fecha prevista: dos veces distintas pueden haberse pagado el mismo día.
      ...common, id: `recurring:${row.id}:${charge.date}`, date, status, amountCents, accountId, charge,
    });
    const account = row.accountId ?? null;

    const open = upcomingCharges(row, today, to).flatMap(({ date, amountCents }) => {
      // El que se apunta solo no espera a nadie, aunque la tarea de hoy aún no haya pasado.
      const status = date <= today && !isAutomatic(row, date) ? "pending" : "planned";
      return status === "pending" || inRange(date) ? [event(date, status, amountCents, account, { ...ref, date, amountCents, status: "open" })] : [];
    });

    const decided = (row.log ?? []).flatMap((entry) => {
      if (entry.status === "reopened") return [];
      const tx = posted.get(occurrenceTxId(row.id, entry.date));
      if (entry.status === "posted" && tx) {
        // Manda el movimiento: su fecha y su importe pueden haberse cambiado después.
        return inRange(tx.date) ? [event(tx.date, "done", tx.amountCents, tx.accountId ?? null, { ...ref, date: entry.date, amountCents: tx.amountCents, status: "posted", paidOn: tx.date })] : [];
      }
      // Saltado, o apuntado y borrado después en Movimientos: en los dos casos, esa vez no hubo dinero.
      if (!inRange(entry.date)) return [];
      const amountCents = entry.amountCents ?? chargeAmount(row);
      return [event(entry.date, "skipped", amountCents, account, { ...ref, date: entry.date, amountCents, status: entry.status })];
    });

    // Antes solo se guardaba el último mes apuntado, sin decir con qué movimiento.
    const old = row.lastPaidMonth ? chargeDateIn(row.lastPaidMonth, row.chargeDay) : null;
    const legacy: AgendaEvent[] =
      old && inRange(old)
        ? [{ ...common, id: `recurring:${row.id}:${row.lastPaidMonth}`, date: old, status: "done", amountCents: row.monthlyCents, accountId: account, href: `${routes.transactions}?mes=${row.lastPaidMonth}` }]
        : [];
    return [...open, ...decided, ...legacy];
  });
}

export const recurringSource: AgendaSource = {
  id: "recurring",
  load: async (context) => recurringEvents(await tables.recurring.all(context.userId), context),
};
