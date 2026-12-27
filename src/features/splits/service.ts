import "server-only";
import { z } from "zod";
import { assertAccountForUser, listAccounts } from "@/features/accounts/service";
import { defaultAccount } from "@/features/accounts/calc";
import { assertCategoryForUser, createTransactionForUser } from "@/features/transactions/service";
import { getUserCategories } from "@/features/transactions/queries";
import { FALLBACK_CATEGORY } from "@/lib/categories";
import { newId, tables, withUserLock } from "@/lib/db";
import type { SplitExpense, SplitParticipant } from "@/lib/db/schema";
import { isISODate } from "@/lib/dates";
import { ApiError, parseOrThrow } from "@/server/api";
import { tr } from "@/server/i18n";
import { equalShares, sumShares } from "./calc";
import { deleteMovement, expenseInput, forgetDeletedMovements, paymentInput, updateMovement } from "./movements";

const MAX_ROWS = 500;
const MAX_PEOPLE = 30;
/** Un reparto puede tocar un movimiento por persona: necesita más margen que el cerrojo normal. */
const LOCK_TTL_MS = 30_000;

const inputSchema = z
  .object({
    title: z.string().trim().min(1, { error: () => tr("Ponle un nombre (Cena, Viaje a Lisboa…).", "Give it a name (Dinner, Trip to Lisbon…).") }).max(80),
    totalCents: z.number().int().positive({ error: () => tr("Introduce el total.", "Enter the total.") }).max(1_000_000_000_00),
    currency: z.string().length(3).default("EUR"),
    date: z.string().refine(isISODate, { error: () => tr("Fecha no válida.", "That date isn't valid.") }),
    mode: z.enum(["equal", "custom"]),
    /** ¿Entras tú en el reparto? (si pagaste por otros sin consumir, no). */
    includeMe: z.boolean().default(true),
    people: z
      .array(
        z.object({
          id: z.string().max(64).optional(),
          name: z.string().trim().min(1, { error: () => tr("Falta un nombre.", "A name is missing.") }).max(40),
          shareCents: z.number().int().min(0).optional(),
        }),
      )
      .min(1, { error: () => tr("Añade al menos a una persona.", "Add at least one person.") })
      .max(MAX_PEOPLE, { error: () => tr(`Como mucho ${MAX_PEOPLE} personas.`, `${MAX_PEOPLE} people at most.`) }),
    myShareCents: z.number().int().min(0).optional(),
    categoryId: z.string().trim().min(1).max(64).default(FALLBACK_CATEGORY.expense),
    accountId: z.string().trim().max(64).nullable().default(null),
    note: z.string().trim().max(300).nullable().default(null),
  });

/** Construye los participantes con sus partes y conserva quién había pagado ya (si se edita). */
function buildParticipants(data: z.output<typeof inputSchema>, previous: SplitParticipant[] = []): SplitParticipant[] {
  const prevById = new Map(previous.map((p) => [p.id, p]));
  const names = data.includeMe ? [{ id: "me", name: tr("Yo", "Me") }, ...data.people] : data.people;
  let shares: number[];
  if (data.mode === "equal") {
    shares = equalShares(data.totalCents, names.length);
  } else {
    shares = [...(data.includeMe ? [data.myShareCents ?? 0] : []), ...data.people.map((p) => p.shareCents ?? 0)];
    if (sumShares(shares.map((shareCents) => ({ shareCents }))) !== data.totalCents) {
      throw new ApiError(400, tr("Las partes no suman el total.", "The shares don't add up to the total."), {
        people: tr("Las partes tienen que sumar el total.", "The shares must add up to the total."),
      });
    }
  }
  return names.map((person, i) => {
    const isMe = data.includeMe && i === 0;
    const id = isMe ? "me" : person.id && prevById.has(person.id) ? person.id : newId();
    const prev = prevById.get(id);
    // Un cambio de importe quita la marca de pagado (y con ella el ingreso apuntado).
    const stillPaid = !isMe && Boolean(prev?.paid && prev.shareCents === shares[i]);
    return {
      id,
      name: isMe ? tr("Yo", "Me") : person.name,
      shareCents: shares[i],
      isMe,
      // Tu parte cuenta como pagada.
      paid: isMe || stillPaid,
      paidAt: stillPaid ? (prev?.paidAt ?? null) : null,
      paymentTxId: stillPaid ? (prev?.paymentTxId ?? null) : null,
    };
  });
}

export async function listSplits(userId: string): Promise<SplitExpense[]> {
  const rows = await forgetDeletedMovements(userId, await tables.splits.all(userId));
  return rows.sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
}

/** Lee el reparto sin los enlaces a movimientos que ya se borraron en Movimientos. */
async function getSplit(userId: string, id: string): Promise<SplitExpense> {
  const row = await tables.splits.get(userId, id);
  if (!row) throw new ApiError(404, tr("Ese gasto compartido ya no existe.", "That split bill no longer exists."));
  return (await forgetDeletedMovements(userId, [row]))[0];
}

/** Apunta el total como gasto. */
async function recordExpense(userId: string, split: SplitExpense): Promise<SplitExpense> {
  const expense = await createTransactionForUser(userId, expenseInput(split));
  return { ...split, expenseTxId: expense.id };
}

/** Apunta como ingreso lo que ha pagado una persona. Una parte de 0 € no mueve dinero. */
async function recordPayment(userId: string, split: SplitExpense, participantId: string): Promise<SplitExpense> {
  const person = split.participants.find((p) => p.id === participantId);
  if (!person || person.shareCents === 0) return split;
  const income = await createTransactionForUser(userId, paymentInput(split, person));
  return { ...split, participants: split.participants.map((p) => (p.id === participantId ? { ...p, paymentTxId: income.id } : p)) };
}

/**
 * Crea o edita un reparto. Al crearlo, el total se apunta como gasto en Movimientos; al editarlo,
 * los movimientos enlazados cambian con él.
 */
export async function saveSplit(userId: string, id: string | null, input: unknown): Promise<SplitExpense> {
  const data = parseOrThrow(inputSchema, input);
  return withUserLock(
    userId,
    "herramientas",
    async () => {
      const now = Date.now();
      const base = {
        title: data.title,
        totalCents: data.totalCents,
        date: data.date,
        mode: data.mode,
        note: data.note,
        categoryId: data.categoryId,
        accountId: data.accountId,
      };
      if (!id) {
        if ((await tables.splits.count(userId)) >= MAX_ROWS) throw new ApiError(400, tr(`Como mucho ${MAX_ROWS} gastos compartidos.`, `You can have up to ${MAX_ROWS} split bills.`));
        const row = await recordExpense(userId, {
          id: newId(),
          userId,
          ...base,
          currency: data.currency,
          participants: buildParticipants(data),
          createdAt: now,
          updatedAt: now,
        });
        await tables.splits.put(userId, row);
        return row;
      }

      const current = await getSplit(userId, id);
      await assertCategoryForUser(userId, data.categoryId, "expense");
      await assertAccountForUser(userId, data.accountId, current.currency);
      const row: SplitExpense = { ...current, ...base, participants: buildParticipants(data, current.participants), updatedAt: now };
      if (current.expenseTxId) await updateMovement(userId, current.expenseTxId, expenseInput(current), expenseInput(row));
      for (const before of current.participants) {
        if (!before.paymentTxId) continue;
        const after = row.participants.find((p) => p.paymentTxId === before.paymentTxId);
        if (after) await updateMovement(userId, before.paymentTxId, paymentInput(current, before), paymentInput(row, after));
        else await deleteMovement(userId, before.paymentTxId);
      }
      await tables.splits.put(userId, row);
      return row;
    },
    { ttlMs: LOCK_TTL_MS },
  );
}

/**
 * Apunta en Movimientos un reparto que no está: los anteriores a este enlace y aquellos cuyo gasto
 * se borró allí. Añade el gasto y los ingresos de quien ya había pagado. Guarda tras cada paso:
 * si algo falla a medias, repetirlo no duplica lo ya apuntado.
 */
export async function recordSplit(userId: string, id: string): Promise<SplitExpense> {
  return withUserLock(
    userId,
    "herramientas",
    async () => {
      const current = await getSplit(userId, id);
      const [categories, accounts] = await Promise.all([getUserCategories(userId), listAccounts(userId)]);
      const usable = accounts.filter((a) => a.currency === current.currency);
      const account = current.accountId === undefined ? defaultAccount(usable) : usable.find((a) => a.id === current.accountId);
      let row: SplitExpense = {
        ...current,
        categoryId: categories.find((c) => c.kind === "expense" && c.id === current.categoryId)?.id ?? FALLBACK_CATEGORY.expense,
        accountId: account?.id ?? null,
        updatedAt: Date.now(),
      };
      for (const person of row.participants) {
        if (person.isMe || !person.paid || person.paymentTxId) continue;
        row = await recordPayment(userId, row, person.id);
        await tables.splits.put(userId, row);
      }
      // El gasto va el último: mientras falte, la pantalla sigue ofreciendo apuntarlo.
      if (!row.expenseTxId) row = await recordExpense(userId, row);
      await tables.splits.put(userId, row);
      return row;
    },
    { ttlMs: LOCK_TTL_MS },
  );
}

const toggleSchema = z.object({ splitId: z.string().min(1).max(64), participantId: z.string().min(1).max(64), paid: z.boolean() });

/** Marca quién ha pagado: al marcar se apunta un ingreso por su parte y al desmarcar se borra. */
export async function setParticipantPaid(userId: string, input: unknown): Promise<SplitExpense> {
  const { splitId, participantId, paid } = parseOrThrow(toggleSchema, input);
  return withUserLock(userId, "herramientas", async () => {
    const current = await getSplit(userId, splitId);
    const person = current.participants.find((p) => p.id === participantId && !p.isMe);
    if (!person) throw new ApiError(404, tr("Esa persona ya no está en el reparto.", "That person is no longer part of this split."));
    // Un segundo toque igual (o un reintento de red) no apunta el ingreso dos veces.
    if (person.paid === paid) return current;
    if (person.paymentTxId) await deleteMovement(userId, person.paymentTxId);
    let row: SplitExpense = {
      ...current,
      participants: current.participants.map((p) => (p.id === participantId ? { ...p, paid, paidAt: paid ? Date.now() : null, paymentTxId: null } : p)),
      updatedAt: Date.now(),
    };
    // Sin el gasto apuntado, el ingreso suelto descuadraría las cuentas: `recordSplit` añade los dos.
    if (paid && row.expenseTxId) row = await recordPayment(userId, row, participantId);
    await tables.splits.put(userId, row);
    return row;
  });
}

/** Borra el reparto junto con el gasto y los ingresos que apuntó. */
export async function deleteSplit(userId: string, id: string): Promise<void> {
  await withUserLock(
    userId,
    "herramientas",
    async () => {
      const current = await getSplit(userId, id);
      for (const txId of [current.expenseTxId, ...current.participants.map((p) => p.paymentTxId)]) {
        if (txId) await deleteMovement(userId, txId);
      }
      await tables.splits.delete(userId, id);
    },
    { ttlMs: LOCK_TTL_MS },
  );
}
