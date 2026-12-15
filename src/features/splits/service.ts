import "server-only";
import { z } from "zod";
import { newId, tables, withUserLock } from "@/lib/db";
import type { SplitExpense, SplitParticipant } from "@/lib/db/schema";
import { isISODate } from "@/lib/dates";
import { ApiError, parseOrThrow } from "@/server/api";
import { tr } from "@/server/i18n";
import { equalShares, sumShares } from "./calc";

const MAX_ROWS = 500;
const MAX_PEOPLE = 30;

const inputSchema = z
  .object({
    title: z.string().trim().min(1, { error: () => tr("Ponle un nombre (Cena, Viaje a Lisboa…).", "Give it a name (Dinner, Trip to Lisbon…).") }).max(80),
    totalCents: z.number().int().positive({ error: () => tr("Introduce el total.", "Enter the total.") }).max(10_000_000_00),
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
    const sameShare = prev?.shareCents === shares[i];
    return {
      id,
      name: isMe ? tr("Yo", "Me") : person.name,
      shareCents: shares[i],
      isMe,
      // Tu parte cuenta como pagada; un cambio de importe deja la marca de los demás sin tocar solo si no cambió.
      paid: isMe ? true : Boolean(prev?.paid && sameShare),
      paidAt: isMe ? null : prev?.paid && sameShare ? prev.paidAt : null,
    };
  });
}

export async function listSplits(userId: string): Promise<SplitExpense[]> {
  const rows = await tables.splits.all(userId);
  return rows.sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
}

export async function saveSplit(userId: string, id: string | null, input: unknown): Promise<SplitExpense> {
  const data = parseOrThrow(inputSchema, input);
  return withUserLock(userId, "herramientas", async () => {
    const now = Date.now();
    const base = { title: data.title, totalCents: data.totalCents, currency: data.currency, date: data.date, mode: data.mode, note: data.note };
    if (!id) {
      if ((await tables.splits.count(userId)) >= MAX_ROWS) throw new ApiError(400, tr(`Como mucho ${MAX_ROWS} gastos compartidos.`, `You can have up to ${MAX_ROWS} split bills.`));
      const row: SplitExpense = { id: newId(), userId, ...base, participants: buildParticipants(data), createdAt: now, updatedAt: now };
      await tables.splits.put(userId, row);
      return row;
    }
    const current = await tables.splits.get(userId, id);
    if (!current) throw new ApiError(404, tr("Ese gasto compartido ya no existe.", "That split bill no longer exists."));
    const row: SplitExpense = { ...current, ...base, participants: buildParticipants(data, current.participants), updatedAt: now };
    await tables.splits.put(userId, row);
    return row;
  });
}

const toggleSchema = z.object({ splitId: z.string().min(1).max(64), participantId: z.string().min(1).max(64), paid: z.boolean() });

export async function setParticipantPaid(userId: string, input: unknown): Promise<SplitExpense> {
  const { splitId, participantId, paid } = parseOrThrow(toggleSchema, input);
  return withUserLock(userId, "herramientas", async () => {
    const current = await tables.splits.get(userId, splitId);
    if (!current) throw new ApiError(404, tr("Ese gasto compartido ya no existe.", "That split bill no longer exists."));
    if (!current.participants.some((p) => p.id === participantId && !p.isMe)) throw new ApiError(404, tr("Esa persona ya no está en el reparto.", "That person is no longer part of this split."));
    const participants = current.participants.map((p) =>
      p.id === participantId ? { ...p, paid, paidAt: paid ? Date.now() : null } : p,
    );
    const row = { ...current, participants, updatedAt: Date.now() };
    await tables.splits.put(userId, row);
    return row;
  });
}

export async function deleteSplit(userId: string, id: string): Promise<void> {
  if (!(await tables.splits.delete(userId, id))) throw new ApiError(404, tr("Ese gasto compartido ya no existe.", "That split bill no longer exists."));
}
