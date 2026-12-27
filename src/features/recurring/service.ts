import "server-only";
import { z } from "zod";
import { assertAccountForUser } from "@/features/accounts/service";
import { notifyOwnMovement } from "@/features/notifications/shared";
import type { FxConverter } from "@/features/transactions/queries";
import { assertCategoryForUser, deleteTransactionForUser } from "@/features/transactions/service";
import { FALLBACK_CATEGORY, isDefaultCategoryId } from "@/lib/categories";
import { newId, tables, withUserLock } from "@/lib/db";
import type { RecurringEntry, RecurringExpense, RecurringKind, Transaction } from "@/lib/db/schema";
import { isISODate, todayISO, type ISODate } from "@/lib/dates";
import { ApiError, describeError, parseOrThrow } from "@/server/api";
import { currentLocale, tr } from "@/server/i18n";
import { MOVEMENTS_LOCK_SCOPE, createTransaction, loadTransactions } from "@/server/transactions";
import {
  RECURRING_KINDS,
  dueAmount,
  isAutomatic,
  isFinished,
  isOpen,
  monthlyEquivalent,
  nextCharge,
  occurrenceTxId,
  overdueCharges,
  recurringKind,
  sinceAfterReschedule,
  splitCharge,
  summarize,
  withEntry,
} from "./calc";
import { detectRecurring, type Suggestion } from "./detect";
import { MAX_EVERY, MONTHLY, isMonthly } from "./schedule";
import { knownTimeZone, readRecurringState, rememberDismissed, todayOf, trackAutomatic } from "./state";

const MAX_ROWS = 200;
const MAX_CENTS = 1_000_000_000_00;
/** Como mucho, tantas veces apuntadas de una pasada: el resto, en la siguiente. */
export const MAX_POSTS_PER_RUN = 60;
/** Apuntar varios atrasos de golpe tarda más que una acción normal. */
const POSTING_LOCK = { ttlMs: 30_000 };

const isoDate = z.string().refine(isISODate, { error: () => tr("Fecha no válida.", "That date isn't valid.") });
const cents = z
  .number({ error: () => tr("Introduce un importe.", "Enter an amount.") })
  .int()
  .positive({ error: () => tr("El importe tiene que ser mayor que cero.", "The amount must be greater than zero.") })
  .max(MAX_CENTS, { error: () => tr("El importe es demasiado grande.", "That amount is too large.") });
const badEvery = () => tr("Elige una frecuencia más corta.", "Choose a shorter interval.");

/** Al cambiar uno que ya existe, lo que no venga se queda como estaba. */
const inputSchema = z
  .object({
    name: z.string().trim().min(1, { error: () => tr("Ponle un nombre.", "Give it a name.") }).max(80),
    kind: z.enum(RECURRING_KINDS.map((k) => k.id) as [RecurringKind, ...RecurringKind[]]),
    /** Importe de cada vez. `monthlyCents` es su nombre de cuando todos eran de cada mes. */
    amountCents: cents.optional(),
    monthlyCents: cents.optional(),
    frequency: z
      .object({ unit: z.enum(["week", "month"]), every: z.number().int().min(1, { error: badEvery }) })
      .refine((f) => f.every <= MAX_EVERY[f.unit], { error: badEvery })
      .optional(),
    mode: z.enum(["auto", "ask"]).optional(),
    currency: z.string().length(3).default("EUR"),
    chargeDay: z.number().int().min(1).max(31),
    startDate: isoDate,
    endDate: isoDate.nullable().default(null),
    pendingCents: z.number().int().min(0).max(MAX_CENTS).nullable().optional(),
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

/** Quien llama dice qué día es para la persona. Sin él, el de la aplicación. */
export interface Moment {
  today?: ISODate;
  timeZone?: string | null;
}

const gone = () => new ApiError(404, tr("Ese recurrente ya no existe.", "That recurring item no longer exists."));

async function requireRow(userId: string, id: string): Promise<RecurringExpense> {
  const row = await tables.recurring.get(userId, id);
  if (!row) throw gone();
  return row;
}

async function patchRow(userId: string, id: string, patch: Partial<RecurringExpense>): Promise<RecurringExpense> {
  const row = await tables.recurring.update(userId, id, { ...patch, updatedAt: Date.now() });
  if (!row) throw gone();
  return row;
}

const locked = <T>(userId: string, fn: () => Promise<T>): Promise<T> => withUserLock(userId, "herramientas", fn, POSTING_LOCK);

/** Pone al día quién tiene algo que se apunta solo. Lee las filas otra vez: lo llama quien acaba de cambiar una. */
const track = async (userId: string, today: ISODate, timeZone: string | null = null) =>
  trackAutomatic(userId, await tables.recurring.all(userId), today, timeZone);

// ───────────────────────── Leer ─────────────────────────

export async function listRecurring(userId: string): Promise<RecurringExpense[]> {
  const rows = await tables.recurring.all(userId);
  return rows.sort((a, b) => a.chargeDay - b.chargeDay || a.name.localeCompare(b.name, currentLocale()));
}

/** Resumen en una sola moneda: cada recurrente guarda la suya, que puede no ser la principal de ahora. */
export async function recurringTotals(rows: RecurringExpense[], today: string, fx: FxConverter) {
  const converted = await Promise.all(
    // Los terminados no suman: sin ellos, un cambio que falte tampoco marca el total como aproximado.
    rows.filter((row) => !isFinished(row, today)).map(async (row) => ({
      ...row,
      monthlyCents: await fx.convert(row.monthlyCents, row.currency),
      amountCents: row.amountCents === undefined ? undefined : await fx.convert(row.amountCents, row.currency),
      pendingCents: row.pendingCents === null ? null : await fx.convert(row.pendingCents, row.currency),
    })),
  );
  return { ...summarize(converted, today), approximate: fx.approximate };
}

// ───────────────────────── Crear, cambiar y borrar ─────────────────────────

export async function saveRecurring(userId: string, id: string | null, input: unknown, moment: Moment = {}): Promise<RecurringExpense> {
  const { amountCents: given, monthlyCents, frequency: chosen, pendingCents, ...data } = parseOrThrow(inputSchema, input);
  const amount = given ?? monthlyCents;
  if (amount === undefined) {
    const message = tr("Introduce un importe.", "Enter an amount.");
    throw new ApiError(400, message, { amountCents: message });
  }
  const today = moment.today ?? todayISO();
  const kind = recurringKind(data.kind);
  await assertAccountForUser(userId, data.accountId, data.currency);
  if (data.categoryId) await assertCategoryForUser(userId, data.categoryId, kind.flow);

  return locked(userId, async () => {
    const before = id ? await requireRow(userId, id) : null;
    if (!before && (await tables.recurring.count(userId)) >= MAX_ROWS) {
      throw new ApiError(400, tr(`Como mucho ${MAX_ROWS} recurrentes.`, `You can have up to ${MAX_ROWS} recurring items.`));
    }
    const now = Date.now();
    const frequency = chosen ?? before?.frequency ?? MONTHLY;
    const plain = isMonthly(frequency);
    const mode = data.mode ?? (before ? before.mode : "ask");
    const pending = pendingCents === undefined ? (before?.pendingCents ?? null) : pendingCents;
    const row: RecurringExpense = {
      ...(before ?? { id: newId(), userId, lastPaidMonth: null, createdAt: now }),
      ...data,
      categoryId: data.categoryId ?? kind.categoryId,
      monthlyCents: plain ? amount : Math.max(1, monthlyEquivalent(amount, frequency)),
      amountCents: plain ? undefined : amount,
      frequency: plain ? undefined : frequency,
      pendingCents: kind.hasBalance ? pending : null,
      annualRate: kind.hasBalance ? data.annualRate : null,
      mode,
      updatedAt: now,
    };
    // Uno nuevo cuenta desde hoy: lo de antes, si hacía falta, ya estará apuntado.
    row.since = before ? sinceAfterReschedule(before, row, today) : today;
    // Empezar a apuntarse solo nunca alcanza a lo atrasado: eso se pregunta.
    row.autoFrom = mode !== "auto" ? undefined : before?.mode === "auto" ? before.autoFrom : today;

    if (before) {
      if (!(await tables.recurring.replaceIfExists(userId, row))) throw gone();
    } else await tables.recurring.put(userId, row);
    await track(userId, today, moment.timeZone);
    // Si le toca hoy, no se espera a mañana.
    return mode === "auto" ? (await postAutomatic(userId, [row], today)).rows[0] : row;
  });
}

export async function deleteRecurring(userId: string, id: string): Promise<void> {
  await locked(userId, async () => {
    if (!(await tables.recurring.delete(userId, id))) throw gone();
    await track(userId, todayISO());
  });
}

/** En pausa no se apunta ni se pide nada. Al reanudar cuenta desde hoy: lo de la pausa no se reclama. */
export async function pauseRecurring(userId: string, id: string, paused: boolean, moment: Moment = {}): Promise<RecurringExpense> {
  const today = moment.today ?? todayISO();
  return locked(userId, async () => {
    const row = await requireRow(userId, id);
    if (Boolean(row.pausedOn) === paused) return row;
    const next = await patchRow(userId, id, paused ? { pausedOn: today } : { pausedOn: null, since: today, ...(row.mode === "auto" ? { autoFrom: today } : {}) });
    await track(userId, today, moment.timeZone);
    return !paused && row.mode === "auto" ? (await postAutomatic(userId, [next], today)).rows[0] : next;
  });
}

// ───────────────────────── Apuntar ─────────────────────────

/** La categoría del recurrente, o la de «otros» si era propia y ya se borró. */
async function usableCategory(userId: string, row: RecurringExpense): Promise<string> {
  const { flow } = recurringKind(row.kind);
  if (isDefaultCategoryId(row.categoryId)) return row.categoryId;
  const custom = await tables.categories.get(userId, row.categoryId);
  return custom?.kind === flow ? row.categoryId : FALLBACK_CATEGORY[flow];
}

/**
 * Crea el movimiento de una vez y deja el recurrente como queda después (sin guardarlo). El id del
 * movimiento sale del recurrente y la fecha: si ya existía, porque algo se cortó a mitad o coincidieron
 * dos procesos, se da por bueno el que hay en vez de crear otro.
 */
async function post(userId: string, row: RecurringExpense, charge: { date: ISODate; amountCents: number; paidOn?: ISODate; auto?: true }, today: ISODate): Promise<{ row: RecurringExpense; tx: Transaction }> {
  const { flow, label } = recurringKind(row.kind);
  const id = occurrenceTxId(row.id, charge.date);
  const [existing, account, categoryId] = await Promise.all([
    tables.transactions.get(userId, id),
    row.accountId ? tables.accounts.get(userId, row.accountId) : null,
    usableCategory(userId, row),
  ]);
  const tx =
    existing ??
    (await createTransaction(
      userId,
      {
        kind: flow,
        amountCents: charge.amountCents,
        currency: row.currency,
        date: charge.paidOn ?? charge.date,
        categoryId,
        merchant: row.name,
        note:
          flow === "income"
            ? tr(`Ingreso recurrente (${label.es.toLowerCase()})`, `Recurring income (${label.en.toLowerCase()})`)
            : tr(`Cargo recurrente (${label.es.toLowerCase()})`, `Recurring payment (${label.en.toLowerCase()})`),
        paymentMethod: flow === "income" ? null : "direct_debit",
        accountId: account && account.currency === row.currency ? account.id : null,
      },
      { id },
    ));
  if (!existing) notifyOwnMovement(userId, tx);

  const split = splitCharge(row, tx.amountCents);
  const entry: RecurringEntry = {
    date: charge.date,
    status: "posted",
    amountCents: tx.amountCents,
    ...(split && split.principalCents > 0 ? { principalCents: split.principalCents } : {}),
    ...(charge.auto ? { auto: true } : {}),
  };
  return { tx, row: { ...row, log: withEntry(row.log, charge.date, entry, today), pendingCents: split ? split.pendingAfterCents : row.pendingCents } };
}

export interface AutomaticRun {
  /** Las filas recibidas, como quedan. */
  rows: RecurringExpense[];
  /** Lo que se ha apuntado, por orden. */
  posted: { name: string; date: ISODate }[];
  /** Quedan más por apuntar: se llegó al tope de una pasada. */
  more: boolean;
}

/** Apunta lo que ya tocaba en los que se apuntan solos. Con el cerrojo «herramientas» puesto. */
async function postAutomatic(userId: string, rows: RecurringExpense[], today: ISODate): Promise<AutomaticRun> {
  const run: AutomaticRun = { rows: [], posted: [], more: false };
  const due = new Map(rows.map((row) => [row.id, overdueCharges(row, today).filter((c) => isAutomatic(row, c.date))]));
  if ([...due.values()].every((charges) => charges.length === 0)) return { ...run, rows };

  // La cuenta o la categoría podrían estar borrándose a la vez.
  await withUserLock(userId, MOVEMENTS_LOCK_SCOPE, async () => {
    for (const original of rows) {
      let row = original;
      for (const { date } of due.get(original.id) ?? []) {
        if (run.posted.length >= MAX_POSTS_PER_RUN) {
          run.more = true;
          break;
        }
        // El importe se mira otra vez: la última cuota de una deuda depende de las de antes.
        row = (await post(userId, row, { date, amountCents: dueAmount(row), auto: true }, today)).row;
        run.posted.push({ name: row.name, date });
      }
      if (row !== original) row = await patchRow(userId, row.id, { log: row.log, pendingCents: row.pendingCents });
      run.rows.push(row);
    }
  }, POSTING_LOCK);
  return run;
}

/**
 * Pone al día los recurrentes que se apuntan solos. Lo llaman la tarea diaria y la aplicación al abrirse;
 * repetirlo, o que coincidan las dos, no duplica nada.
 */
export async function catchUpRecurring(userId: string, timeZone: unknown = null): Promise<Omit<AutomaticRun, "rows">> {
  const zone = knownTimeZone(timeZone);
  // Casi nadie tendrá nada que apuntar: se mira antes de pedir el cerrojo.
  if (!(await tables.recurring.all(userId)).some((row) => row.mode === "auto")) return { posted: [], more: false };
  return locked(userId, async () => {
    const [rows, state] = await Promise.all([tables.recurring.all(userId), readRecurringState(userId)]);
    const today = todayOf(zone ? { timeZone: zone } : state);
    const run = await postAutomatic(userId, rows, today);
    await trackAutomatic(userId, run.rows, today, zone);
    return { posted: run.posted, more: run.more };
  });
}

// ───────────────────────── Decidir cada vez ─────────────────────────

const chargeSchema = z.object({
  /** Fecha prevista: es la que dice qué vez es. */
  date: isoDate,
  amountCents: cents.optional(),
  /** Día en que se pagó o se cobró de verdad. */
  paidOn: isoDate.optional(),
});

async function requireOpen(userId: string, id: string, date: ISODate, today: ISODate): Promise<RecurringExpense> {
  const row = await requireRow(userId, id);
  if (!isOpen(row, date, today)) throw new ApiError(409, tr("Eso ya estaba apuntado o ya no toca.", "That one was already recorded or is no longer due."));
  return row;
}

/** Apunta una vez en Movimientos, con el importe y la fecha que diga la persona. */
export async function confirmCharge(userId: string, id: string, input: unknown, today: ISODate = todayISO()) {
  const { date, amountCents, paidOn } = parseOrThrow(chargeSchema, input);
  return locked(userId, async () => {
    const row = await requireOpen(userId, id, date, today);
    const done = await withUserLock(userId, MOVEMENTS_LOCK_SCOPE, () => post(userId, row, { date, amountCents: amountCents ?? dueAmount(row), paidOn }, today));
    const recurring = await patchRow(userId, id, { log: done.row.log, pendingCents: done.row.pendingCents });
    return { recurring, transactionId: done.tx.id, date };
  });
}

/** Apunta la próxima tal como estaba prevista. */
export async function payRecurring(userId: string, id: string, today: ISODate = todayISO()) {
  const due = nextCharge(await requireRow(userId, id), today);
  if (!due) throw new ApiError(400, tr("A este recurrente no le queda nada por apuntar.", "There’s nothing left to record for this one."));
  return confirmCharge(userId, id, { date: due }, today);
}

export async function skipCharge(userId: string, id: string, input: unknown, today: ISODate = todayISO()): Promise<RecurringExpense> {
  const { date } = parseOrThrow(chargeSchema.pick({ date: true }), input);
  return locked(userId, async () => {
    const row = await requireOpen(userId, id, date, today);
    return patchRow(userId, id, { log: withEntry(row.log, date, { date, status: "skipped" }, today) });
  });
}

/**
 * Deshace lo decidido: borra el movimiento, si sigue ahí, y devuelve a la deuda el capital que bajó. Lo que
 * ya tocaba vuelve a quedar pendiente y no se apunta solo otra vez; lo adelantado, como si nada.
 */
export async function undoCharge(userId: string, id: string, input: unknown, today: ISODate = todayISO()): Promise<RecurringExpense> {
  const { date } = parseOrThrow(chargeSchema.pick({ date: true }), input);
  return locked(userId, async () => {
    const row = await requireRow(userId, id);
    const entry = row.log?.find((e) => e.date === date);
    if (!entry || entry.status === "reopened") throw new ApiError(409, tr("Eso ya estaba deshecho.", "That was already undone."));
    if (entry.status === "posted") {
      const txId = occurrenceTxId(id, date);
      if (await tables.transactions.get(userId, txId)) await deleteTransactionForUser(userId, txId);
    }
    return patchRow(userId, id, {
      log: withEntry(row.log, date, date <= today ? { date, status: "reopened" } : null, today),
      pendingCents: row.pendingCents === null ? null : row.pendingCents + (entry.principalCents ?? 0),
    });
  });
}

// ───────────────────────── Propuestas ─────────────────────────

/** Lo que parece repetirse en los movimientos y aún no está. Es una ayuda: si falla, no hay propuestas. */
export async function suggestRecurring(userId: string, rows: RecurringExpense[], today: ISODate): Promise<Suggestion[]> {
  try {
    const [transactions, state] = await Promise.all([loadTransactions(userId), readRecurringState(userId)]);
    return detectRecurring(transactions, rows, today, state.dismissed);
  } catch (error) {
    console.error("[recurrentes] no se han podido buscar propuestas:", describeError(error));
    return [];
  }
}

/** La propuesta descartada no vuelve a salir. */
export async function dismissSuggestion(userId: string, key: unknown): Promise<void> {
  const parsed = parseOrThrow(z.string().min(1).max(200), key);
  await locked(userId, () => rememberDismissed(userId, parsed));
}
