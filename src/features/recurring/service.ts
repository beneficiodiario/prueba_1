import "server-only";
import { z } from "zod";
import { assertAccountForUser } from "@/features/accounts/service";
import { createTransactionForUser } from "@/features/transactions/service";
import { newId, tables, withUserLock } from "@/lib/db";
import type { RecurringExpense } from "@/lib/db/schema";
import { isISODate, monthKey, todayISO } from "@/lib/dates";
import { ApiError, parseOrThrow } from "@/server/api";
import { nextCharge, recurringKind, splitPayment } from "./calc";

const MAX_ROWS = 200;
const MAX_CENTS = 100_000_000_00;

const isoDate = z.string().refine(isISODate, "Fecha no válida.");

const inputSchema = z
  .object({
    name: z.string().trim().min(1, "Ponle un nombre.").max(80),
    kind: z.enum(["mortgage", "loan", "insurance", "rent", "subscription", "utility", "other"]),
    monthlyCents: z.number().int().positive("La cuota tiene que ser mayor que cero.").max(MAX_CENTS),
    currency: z.string().length(3).default("EUR"),
    chargeDay: z.number().int().min(1).max(31),
    startDate: isoDate,
    endDate: isoDate.nullable().default(null),
    pendingCents: z.number().int().min(0).max(MAX_CENTS).nullable().default(null),
    annualRate: z.number().min(0).max(0.5, "Interés fuera de rango.").nullable().default(null),
    categoryId: z.string().trim().min(1).max(64).optional(),
    accountId: z.string().trim().max(64).nullable().default(null),
    note: z.string().trim().max(300).nullable().default(null),
  })
  .refine((v) => v.endDate === null || v.endDate >= v.startDate, {
    message: "La fecha de fin no puede ser anterior al inicio.",
    path: ["endDate"],
  });

export type RecurringInput = z.input<typeof inputSchema>;

export async function listRecurring(userId: string): Promise<RecurringExpense[]> {
  const rows = await tables.recurring.all(userId);
  return rows.sort((a, b) => a.chargeDay - b.chargeDay || a.name.localeCompare(b.name, "es"));
}

export async function saveRecurring(userId: string, id: string | null, input: unknown): Promise<RecurringExpense> {
  const data = parseOrThrow(inputSchema, input);
  await assertAccountForUser(userId, data.accountId, data.currency);
  const now = Date.now();
  const categoryId = data.categoryId ?? recurringKind(data.kind).categoryId;
  if (!id) {
    if ((await tables.recurring.count(userId)) >= MAX_ROWS) throw new ApiError(400, `Como mucho ${MAX_ROWS} gastos recurrentes.`);
    const row: RecurringExpense = { id: newId(), userId, ...data, categoryId, lastPaidMonth: null, createdAt: now, updatedAt: now };
    await tables.recurring.put(userId, row);
    return row;
  }
  const updated = await tables.recurring.update(userId, id, { ...data, categoryId, updatedAt: now });
  if (!updated) throw new ApiError(404, "Ese gasto recurrente ya no existe.");
  return updated;
}

export async function deleteRecurring(userId: string, id: string): Promise<void> {
  if (!(await tables.recurring.delete(userId, id))) throw new ApiError(404, "Ese gasto recurrente ya no existe.");
}

/**
 * Apunta el próximo cargo como gasto en Movimientos y avanza el gasto recurrente:
 * marca el mes como pagado y, si hay saldo pendiente, le resta la parte de capital.
 * Bajo cerrojo para que dos toques seguidos no apunten el mismo mes dos veces.
 */
export async function payRecurring(userId: string, id: string) {
  return withUserLock(userId, "herramientas", async () => {
    const row = await tables.recurring.get(userId, id);
    if (!row) throw new ApiError(404, "Ese gasto recurrente ya no existe.");
    const due = nextCharge(row, todayISO());
    if (!due) throw new ApiError(400, "Este gasto ya no tiene cargos pendientes.");

    const account = row.accountId ? await tables.accounts.get(userId, row.accountId) : null;
    const transaction = await createTransactionForUser(userId, {
      kind: "expense",
      amountCents: row.monthlyCents,
      currency: row.currency,
      date: due,
      categoryId: row.categoryId,
      merchant: row.name,
      note: `Cargo recurrente (${recurringKind(row.kind).label.toLowerCase()})`,
      paymentMethod: "direct_debit",
      accountId: account?.id ?? null,
    });

    const pendingCents = row.pendingCents === null ? null : splitPayment(row.pendingCents, row.monthlyCents, row.annualRate).pendingAfterCents;
    const updated = await tables.recurring.update(userId, id, { lastPaidMonth: monthKey(due), pendingCents, updatedAt: Date.now() });
    return { recurring: updated ?? row, transactionId: transaction.id, date: due };
  });
}
