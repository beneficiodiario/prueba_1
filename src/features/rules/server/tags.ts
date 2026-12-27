import "server-only";
import { z } from "zod";
import { CHART_COLORS } from "@/components/charts/palette";
import { kv, newId, tables, withUserLock, type KVOp } from "@/lib/db";
import type { Tag, Transaction } from "@/lib/db/schema";
import { foldText } from "@/lib/fold";
import { ApiError, parseOrThrow } from "@/server/api";
import { tr } from "@/server/i18n";
import { MOVEMENTS_LOCK_SCOPE, loadTransactions } from "@/server/transactions";
import { addTags } from "../apply";
import { MAX_BULK_TRANSACTIONS, MAX_TAGS, MAX_TAGS_PER_TRANSACTION } from "../limits";
import { replaceTag, rulesWithoutTag } from "../references";
import { assertTagsForUser } from "./labels";

/**
 * Etiquetas de los movimientos. Todo va con el cerrojo de movimientos: borrar o fusionar una
 * etiqueta reescribe los movimientos y las reglas que la llevan.
 */

const idSchema = z.string().trim().min(1, { error: () => tr("Falta el identificador.", "The identifier is missing.") }).max(64);

const nameSchema = z
  .string({ error: () => tr("Ponle un nombre.", "Give it a name.") })
  .trim()
  .min(1, { error: () => tr("Ponle un nombre.", "Give it a name.") })
  .max(30, { error: () => tr("Máximo 30 caracteres.", "30 characters maximum.") });

const colorSchema = z
  .string()
  .refine((v) => CHART_COLORS.includes(v), { error: () => tr("Elige uno de los colores disponibles.", "Choose one of the available colours.") });

/** Sin color, le toca el siguiente de la paleta. */
const createSchema = z.object({ name: nameSchema, color: colorSchema.optional() });
const updateSchema = z.object({ id: idSchema, name: nameSchema, color: colorSchema });
const mergeSchema = z.object({ id: idSchema, intoId: idSchema });

const tagIdsSchema = z.array(idSchema).max(MAX_TAGS).default([]);
const bulkSchema = z.object({
  ids: z
    .array(idSchema)
    .min(1, { error: () => tr("Elige al menos un movimiento.", "Choose at least one transaction.") })
    .max(MAX_BULK_TRANSACTIONS, { error: () => tr(`Hasta ${MAX_BULK_TRANSACTIONS} movimientos de una vez.`, `Up to ${MAX_BULK_TRANSACTIONS} transactions at a time.`) }),
  add: tagIdsSchema,
  remove: tagIdsSchema,
});

const tagGone = () => new ApiError(404, tr("Esa etiqueta ya no existe.", "That tag no longer exists."));

export function sortTags(tags: readonly Tag[]): Tag[] {
  return [...tags].sort((a, b) => a.name.localeCompare(b.name, "es", { numeric: true }) || a.createdAt - b.createdAt);
}

export async function listTags(userId: string): Promise<Tag[]> {
  return sortTags(await tables.tags.all(userId));
}

function assertUniqueName(tags: readonly Tag[], name: string, exceptId?: string): void {
  if (!tags.some((tag) => tag.id !== exceptId && foldText(tag.name) === foldText(name))) return;
  const message = tr("Ya tienes una etiqueta con ese nombre.", "You already have a tag with that name.");
  throw new ApiError(400, message, { name: message });
}

export async function createTagForUser(userId: string, input: unknown): Promise<Tag> {
  const { name, color } = parseOrThrow(createSchema, input);
  return withUserLock(userId, MOVEMENTS_LOCK_SCOPE, async () => {
    const tags = await tables.tags.all(userId);
    if (tags.length >= MAX_TAGS) throw new ApiError(409, tr(`Puedes tener hasta ${MAX_TAGS} etiquetas.`, `You can have up to ${MAX_TAGS} tags.`));
    assertUniqueName(tags, name);
    const now = Date.now();
    const tag: Tag = { id: newId(), userId, name, color: color ?? CHART_COLORS[tags.length % CHART_COLORS.length], createdAt: now, updatedAt: now };
    await tables.tags.put(userId, tag);
    return tag;
  });
}

export async function updateTagForUser(userId: string, input: unknown): Promise<Tag> {
  const { id, name, color } = parseOrThrow(updateSchema, input);
  return withUserLock(userId, MOVEMENTS_LOCK_SCOPE, async () => {
    const tags = await tables.tags.all(userId);
    const tag = tags.find((x) => x.id === id);
    if (!tag) throw tagGone();
    assertUniqueName(tags, name, id);
    const next: Tag = { ...tag, name, color, updatedAt: Date.now() };
    await tables.tags.put(userId, next);
    return next;
  });
}

/** Movimientos por petición atómica (ver `KV.atomic`: una petición admite 10 MB). */
const WRITE_CHUNK = 500;

/** Guarda movimientos por tandas; `last` va con la última: si algo falla a medias, repetirlo termina el trabajo. */
export async function writeTransactions(
  userId: string,
  rows: readonly Transaction[],
  opts: { first?: KVOp[]; last?: KVOp[]; perChunk?: (index: number) => KVOp[] } = {},
): Promise<void> {
  const chunks = Math.max(1, Math.ceil(rows.length / WRITE_CHUNK));
  for (let i = 0; i < chunks; i++) {
    const slice = rows.slice(i * WRITE_CHUNK, (i + 1) * WRITE_CHUNK);
    const ops = [
      ...(i === 0 ? (opts.first ?? []) : []),
      ...(slice.length > 0 ? [tables.transactions.putManyOp(userId, slice)] : []),
      ...(opts.perChunk?.(i) ?? []),
      ...(i === chunks - 1 ? (opts.last ?? []) : []),
    ];
    if (ops.length > 0) await kv.atomic(ops);
  }
}
/** Las mismas tandas en las que `writeTransactions` parte los movimientos. */
export const chunksOf = <T>(items: readonly T[]): T[][] =>
  Array.from({ length: Math.ceil(items.length / WRITE_CHUNK) }, (_, i) => items.slice(i * WRITE_CHUNK, (i + 1) * WRITE_CHUNK));

/** El movimiento con otras etiquetas. Sin ninguna, la fila no guarda el campo. */
export function withTags(tx: Transaction, tagIds: readonly string[], now: number): Transaction {
  const next: Transaction = { ...tx, updatedAt: now };
  if (tagIds.length > 0) next.tagIds = [...tagIds];
  else delete next.tagIds;
  return next;
}

/** Quita la etiqueta de movimientos y reglas (o la cambia por `into`) y la borra. Los movimientos siguen ahí. */
async function removeTag(userId: string, id: string, intoId?: string): Promise<{ changed: number }> {
  return withUserLock(
    userId,
    MOVEMENTS_LOCK_SCOPE,
    async () => {
      const [tags, transactions, rules] = await Promise.all([
        tables.tags.getMany(userId, intoId ? [id, intoId] : [id]),
        loadTransactions(userId),
        tables.rules.all(userId),
      ]);
      if (tags.length !== (intoId ? 2 : 1)) throw tagGone();
      const now = Date.now();
      const rows = transactions
        .filter((tx) => tx.tagIds?.includes(id))
        .map((tx) => withTags(tx, replaceTag(tx.tagIds ?? [], id, intoId), now));
      const changedRules = rulesWithoutTag(rules, id, now, intoId);
      await writeTransactions(userId, rows, {
        last: [...(changedRules.length > 0 ? [tables.rules.putManyOp(userId, changedRules)] : []), tables.tags.deleteOp(userId, id)],
      });
      return { changed: rows.length };
    },
    { ttlMs: 30_000 },
  );
}

/** Borra la etiqueta y la quita de los movimientos, que no se borran. */
export async function deleteTagForUser(userId: string, id: unknown): Promise<{ changed: number }> {
  return removeTag(userId, parseOrThrow(idSchema, id));
}

/** Pasa a `intoId` todo lo que llevaba `id`, que desaparece. */
export async function mergeTagForUser(userId: string, input: unknown): Promise<{ changed: number }> {
  const { id, intoId } = parseOrThrow(mergeSchema, input);
  if (id === intoId) throw new ApiError(400, tr("Elige otra etiqueta con la que juntarla.", "Choose a different tag to merge it with."));
  return removeTag(userId, id, intoId);
}

/** Pone y quita etiquetas a varios movimientos. `full`: a cuántos no les cabían todas. */
export async function tagTransactionsForUser(userId: string, input: unknown): Promise<{ changed: number; full: number }> {
  const { ids, add, remove } = parseOrThrow(bulkSchema, input);
  return withUserLock(
    userId,
    MOVEMENTS_LOCK_SCOPE,
    async () => {
      const [rows] = await Promise.all([tables.transactions.getMany(userId, [...new Set(ids)]), assertTagsForUser(userId, add)]);
      if (rows.length === 0) throw new ApiError(404, tr("No encontramos esos movimientos.", "We couldn't find those transactions."));
      const now = Date.now();
      const removed = new Set(remove);
      let full = 0;
      const changed = rows.flatMap((tx) => {
        const had = tx.tagIds ?? [];
        const kept = had.filter((id) => !removed.has(id));
        const next = addTags(kept, add);
        if (next.length === MAX_TAGS_PER_TRANSACTION && add.some((id) => !next.includes(id))) full++;
        const same = next.length === had.length && next.every((id) => had.includes(id));
        return same ? [] : [withTags(tx, next, now)];
      });
      if (changed.length > 0) await writeTransactions(userId, changed);
      return { changed: changed.length, full };
    },
    { ttlMs: 30_000 },
  );
}
