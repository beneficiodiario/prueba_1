import "server-only";
import { z } from "zod";
import { assertAccountForUser } from "@/features/accounts/service";
import type { FxConverter } from "@/features/transactions/queries";
import { createTransactionForUser } from "@/features/transactions/service";
import { newId, tables, withUserLock } from "@/lib/db";
import type { RecurringExpense } from "@/lib/db/schema";
import { isISODate, monthKey, todayISO } from "@/lib/dates";
import { ApiError, parseOrThrow } from "@/server/api";
import { currentLocale, tr } from "@/server/i18n";
import { isFinished, nextCharge, recurringKind, splitPayment, summarize } from "./calc";

const MAX_ROWS = 200;
const MAX_CENTS = 1_000_000_000_00;

const isoDate = z.string().refine(isISODate, { error: () => tr("Fecha no válida.", "That date isn't valid.") });

const inputSchema = z
  .object({
    name: z.string().trim().min(1, { error: () => tr("Ponle un nombre.", "Give it a name.") }).max(80),
    kind: z.enum(["mortgage", "loan", "insurance", "rent", "subscription", "utility", "other"]),
    monthlyCents: z.number().int().positive({ error: () => tr("La cuota tiene que ser mayor que cero.", "The payment must be greater than zero.") }).max(MAX_CENTS),
    currency: z.string().length(3).default("EUR"),
    chargeDay: z.number().int().min(1).max(31),
    startDate: isoDate,
    endDate: isoDate.nullable().default(null),
    pendingCents: z.number().int().min(0).max(MAX_CENTS).nullable().default(null),
    annualRate: z.number().min(0).max(0.5, { error: () => tr("Interés fuera de rango.", "That interest rate is out of range.") }).nullable().default(null),
    categoryId: z.string().trim().min(1).max(64).optional(),
    accountId: z.string().trim().max(64).nullable().default(null),
    note: z.string().trim().max(300).nullable().default(null),
  })
  .refine((v) => v.endDate === null || v.endDate >= v.startDate, {
    error: () => tr("La fecha de fin no puede ser anterior al inicio.", "The end date can't be before the start date."),
    path: ["endDate"],
  });

export type RecurringInput = z.input<typeof inputSchema>;

export async function listRecurring(userId: string): Promise<RecurringExpense[]> {
  const rows = await tables.recurring.all(userId);
  return rows.sort((a, b) => a.chargeDay - b.chargeDay || a.name.localeCompare(b.name, currentLocale()));
}

/** Resumen en una sola moneda: cada gasto guarda la suya, que puede no ser la principal de ahora. */
export async function recurringTotals(rows: RecurringExpense[], today: string, fx: FxConverter) {
  const converted = await Promise.all(
    // Los terminados no suman: sin ellos, un cambio que falte tampoco marca el total como aproximado.
    rows.filter((row) => !isFinished(row, today)).map(async (row) => ({
      ...row,
      monthlyCents: await fx.convert(row.monthlyCents, row.currency),
      pendingCents: row.pendingCents === null ? null : await fx.convert(row.pendingCents, row.currency),
    })),
  );
  return { ...summarize(converted, today), approximate: fx.approximate };
}

export async function saveRecurring(userId: string, id: string | null, input: unknown): Promise<RecurringExpense> {
  const data = parseOrThrow(inputSchema, input);
  await assertAccountForUser(userId, data.accountId, data.currency);
  const now = Date.now();
  const categoryId = data.categoryId ?? recurringKind(data.kind).categoryId;
  if (!id) {
    if ((await tables.recurring.count(userId)) >= MAX_ROWS) throw new ApiError(400, tr(`Como mucho ${MAX_ROWS} gastos recurrentes.`, `You can have up to ${MAX_ROWS} recurring payments.`));
    const row: RecurringExpense = { id: newId(), userId, ...data, categoryId, lastPaidMonth: null, createdAt: now, updatedAt: now };
    await tables.recurring.put(userId, row);
    return row;
  }
  const updated = await tables.recurring.update(userId, id, { ...data, categoryId, updatedAt: now });
  if (!updated) throw new ApiError(404, tr("Ese gasto recurrente ya no existe.", "That recurring payment no longer exists."));
  return updated;
}

export async function deleteRecurring(userId: string, id: string): Promise<void> {
  if (!(await tables.recurring.delete(userId, id))) throw new ApiError(404, tr("Ese gasto recurrente ya no existe.", "That recurring payment no longer exists."));
}

/**
 * Apunta el próximo cargo como gasto en Movimientos y avanza el gasto recurrente:
 * marca el mes como pagado y, si hay saldo pendiente, le resta la parte de capital.
 * Bajo cerrojo para que dos toques seguidos no apunten el mismo mes dos veces.
 */
export async function payRecurring(userId: string, id: string) {
  return withUserLock(userId, "herramientas", async () => {
    const row = await tables.recurring.get(userId, id);
    if (!row) throw new ApiError(404, tr("Ese gasto recurrente ya no existe.", "That recurring payment no longer exists."));
    const due = nextCharge(row, todayISO());
    if (!due) throw new ApiError(400, tr("Este gasto ya no tiene cargos pendientes.", "This one has no payments left."));

    const account = row.accountId ? await tables.accounts.get(userId, row.accountId) : null;
    const kindLabel = recurringKind(row.kind).label;
    const transaction = await createTransactionForUser(userId, {
      kind: "expense",
      amountCents: row.monthlyCents,
      currency: row.currency,
      date: due,
      categoryId: row.categoryId,
      merchant: row.name,
      note: tr(`Cargo recurrente (${kindLabel.es.toLowerCase()})`, `Recurring payment (${kindLabel.en.toLowerCase()})`),
      paymentMethod: "direct_debit",
      accountId: account?.id ?? null,
    });

    const pendingCents = row.pendingCents === null ? null : splitPayment(row.pendingCents, row.monthlyCents, row.annualRate).pendingAfterCents;
    const updated = await tables.recurring.update(userId, id, { lastPaidMonth: monthKey(due), pendingCents, updatedAt: Date.now() });
    return { recurring: updated ?? row, transactionId: transaction.id, date: due };
  });
}
