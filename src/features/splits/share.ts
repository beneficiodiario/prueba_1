import "server-only";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { hashToken } from "@/features/accounts/sharing-store";
import { kv, tables, withUserLock } from "@/lib/db";
import type { SplitLink, SplitParticipant } from "@/lib/db/schema";
import { ApiError, parseOrThrow } from "@/server/api";
import { tr } from "@/server/i18n";
import { LINK_NOTE_MAX, PAYER_NAME_MAX, SPLIT_LINK_DAYS } from "./calc";
import { findLinkedSplit, putLinkOp, revokeLinkOps, type LinkedSplit } from "./link-store";
import { getSplit, withPerson } from "./service";

/**
 * Enlace público de un reparto: la única puerta por la que alguien sin cuenta lee o cambia algo de él.
 *
 *  - Hay uno por reparto y cada cual elige su nombre: se manda una sola vez a todo el grupo.
 *  - Solo salen el concepto, la fecha, el nombre que quien pagó haya querido poner, los nombres del
 *    reparto y, de la persona elegida, su parte y en qué punto está. Nunca el total, lo que pagan o deben
 *    los demás, la nota privada, la categoría, la cuenta ni ningún id de usuario.
 *  - Lo único que se puede hacer es avisar de que se ha pagado. Lo confirma quien creó el reparto
 *    (`resolveClaim`): cualquiera con el enlace puede elegir cualquier nombre.
 *  - Un código que no existe, uno caducado y un nombre que no está responden lo mismo.
 */

const linkGone = () => new ApiError(404, tr("Este enlace ya no vale. Pide uno nuevo a quien te lo envió.", "This link is no longer valid. Ask whoever sent it to you for a new one."));

// ───────────────────────── Quien crea el reparto ─────────────────────────

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, { error: () => tr(`Máximo ${max} caracteres.`, `${max} characters maximum.`) })
    .default("");

const linkSchema = z.object({ splitId: z.string().min(1).max(64), payerName: optionalText(PAYER_NAME_MAX), note: optionalText(LINK_NOTE_MAX) });

/** Crea el enlace de un reparto propio. Solo hay uno a la vez: el anterior deja de valer. */
export async function createSplitLink(userId: string, input: unknown): Promise<{ token: string; expiresAt: number }> {
  const { splitId, payerName, note } = parseOrThrow(linkSchema, input);
  return withUserLock(userId, "herramientas", async () => {
    const current = await getSplit(userId, splitId);
    const token = randomBytes(24).toString("base64url");
    const now = Date.now();
    const link: SplitLink = { tokenHash: hashToken(token), payerName, note: note || null, createdAt: now, expiresAt: now + SPLIT_LINK_DAYS * 24 * 60 * 60 * 1000 };
    const row: LinkedSplit = { ...current, link };
    await kv.atomic([...revokeLinkOps(current), tables.splits.putOp(userId, row), putLinkOp(row)]);
    return { token, expiresAt: link.expiresAt };
  });
}

/** Anula el enlace. Los avisos que ya hubieran llegado siguen pendientes de respuesta. */
export async function revokeSplitLink(userId: string, splitId: string): Promise<void> {
  await withUserLock(userId, "herramientas", async () => {
    const current = await getSplit(userId, splitId);
    if (current.link) await kv.atomic([...revokeLinkOps(current), tables.splits.putOp(userId, { ...current, link: null })]);
  });
}

// ───────────────────────── Quien abre el enlace ─────────────────────────

/** `owed`: por pagar · `claimed`: ha avisado y falta confirmarlo · `rejected`: no se ha confirmado · `paid`: pagada. */
export type ShareStatus = "owed" | "claimed" | "rejected" | "paid";

export interface PublicSplit {
  title: string;
  date: string;
  payerName: string;
  note: string | null;
  /** Entre quiénes se reparte, sin quien pagó. */
  people: { id: string; name: string }[];
  /** La persona elegida. null si aún no se ha elegido. */
  person: { id: string; name: string; shareCents: number; currency: string; status: ShareStatus } | null;
}

function statusOf({ paid, claim }: SplitParticipant): ShareStatus {
  if (paid) return "paid";
  if (!claim) return "owed";
  return claim.status === "pending" ? "claimed" : "rejected";
}

/** Lo que enseña un enlace, o null si no vale. Abrirlo no cambia nada: las vistas previas de mensajería también lo abren. */
export async function openSplitLink(token: unknown, personId?: unknown): Promise<PublicSplit | null> {
  const split = await findLinkedSplit(token);
  if (!split) return null;
  const others = split.participants.filter((p) => !p.isMe);
  // Si solo hay una persona, no hay nada que elegir.
  const person = others.length === 1 ? others[0] : others.find((p) => p.id === personId);
  return {
    title: split.title,
    date: split.date,
    payerName: split.link.payerName,
    note: split.link.note,
    people: others.map(({ id, name }) => ({ id, name })),
    person: person ? { id: person.id, name: person.name, shareCents: person.shareCents, currency: split.currency, status: statusOf(person) } : null,
  };
}

export interface NewClaim {
  ownerId: string;
  splitId: string;
  title: string;
  person: { id: string; name: string };
}

/** Su parte sigue por pagar y todavía no ha avisado (o le rechazaron el aviso anterior). */
const canClaim = (p: SplitParticipant) => !p.paid && p.shareCents > 0 && p.claim?.status !== "pending";

async function findPerson(token: unknown, personId: unknown): Promise<{ split: LinkedSplit; person: SplitParticipant }> {
  const split = await findLinkedSplit(token);
  const person = split?.participants.find((p) => p.id === personId && !p.isMe);
  if (!split || !person) throw linkGone();
  return { split, person };
}

/** «Ya he pagado»: deja la parte pendiente de confirmar. Devuelve null si ya se había avisado o ya consta pagada. */
export async function claimPaid(token: unknown, personId: unknown): Promise<NewClaim | null> {
  const found = await findPerson(token, personId);
  if (!canClaim(found.person)) return null;
  const ownerId = found.split.userId;
  return withUserLock(ownerId, "herramientas", async () => {
    // Otra vez, ya con el cerrojo: puede haberse anulado, borrado o confirmado entretanto.
    const { split, person } = await findPerson(token, personId);
    if (!canClaim(person)) return null;
    await tables.splits.put(ownerId, withPerson(split, person.id, { claim: { status: "pending", at: Date.now() } }));
    return { ownerId, splitId: split.id, title: split.title, person: { id: person.id, name: person.name } };
  });
}
