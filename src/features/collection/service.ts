import "server-only";
import { z } from "zod";
import { newId, tables, withUserLock } from "@/lib/db";
import type { CollectionCard } from "@/lib/db/schema";
import { ApiError, parseOrThrow } from "@/server/api";
import { currentLocale, tr } from "@/server/i18n";
import { ProviderError } from "@/server/market/http";
import { valueOf, type CollectionRow } from "./value";
import { getCard, getPrices, isTcgId } from "./tcgdex";

const MAX_CARDS = 2000;

const addSchema = z.object({
  externalId: z.string().refine(isTcgId, { error: () => tr("Carta no válida.", "Invalid card.") }),
  quantity: z.number().int().min(1).max(999).default(1),
  finish: z.enum(["normal", "holo"]).default("normal"),
  purchaseCents: z.number().int().min(0).max(100_000_000).nullable().default(null),
});

const updateSchema = addSchema.omit({ externalId: true });

/** Añade una carta (los datos se leen de TCGdex en el servidor, no se fían del navegador). Si ya la tienes con el mismo acabado, suma la cantidad. */
export async function addCard(userId: string, input: unknown): Promise<CollectionCard> {
  const data = parseOrThrow(addSchema, input);
  let fetched;
  try {
    fetched = await getCard(data.externalId);
  } catch (error) {
    if (error instanceof ProviderError && error.status === 404) throw new ApiError(404, tr("No encontramos esa carta.", "We couldn’t find that card."));
    throw new ApiError(502, tr("El catálogo de cartas no responde. Inténtalo en un momento.", "The card catalogue isn’t responding. Try again in a moment."));
  }
  return withUserLock(userId, "herramientas", async () => {
    const all = await tables.cards.all(userId);
    const existing = all.find((c) => c.externalId === data.externalId && c.finish === data.finish);
    const now = Date.now();
    if (existing) {
      const merged = { ...existing, quantity: Math.min(999, existing.quantity + data.quantity), updatedAt: now };
      await tables.cards.put(userId, merged);
      return merged;
    }
    if (all.length >= MAX_CARDS) throw new ApiError(400, tr(`Como mucho ${MAX_CARDS} cartas distintas.`, `You can have up to ${MAX_CARDS} different cards.`));
    const { card } = fetched;
    const row: CollectionCard = {
      id: newId(),
      userId,
      game: "pokemon",
      externalId: card.id,
      name: card.name,
      setName: card.setName,
      number: card.number,
      rarity: card.rarity,
      imageBase: card.imageBase,
      quantity: data.quantity,
      finish: data.finish,
      purchaseCents: data.purchaseCents,
      createdAt: now,
      updatedAt: now,
    };
    await tables.cards.put(userId, row);
    return row;
  });
}

export async function updateCard(userId: string, id: string, input: unknown): Promise<CollectionCard> {
  const data = parseOrThrow(updateSchema, input);
  const row = await tables.cards.update(userId, id, { ...data, updatedAt: Date.now() });
  if (!row) throw new ApiError(404, tr("Esa carta ya no está en tu colección.", "That card is no longer in your collection."));
  return row;
}

export async function deleteCard(userId: string, id: string): Promise<void> {
  if (!(await tables.cards.delete(userId, id))) throw new ApiError(404, tr("Esa carta ya no está en tu colección.", "That card is no longer in your collection."));
}

/** Colección con su valoración (precios de Cardmarket en EUR; con caché). */
export async function getCollection(userId: string): Promise<CollectionRow[]> {
  const cards = await tables.cards.all(userId);
  const prices = await getPrices(cards.map((c) => c.externalId));
  return cards
    .map((card) => valueOf(card, prices.get(card.externalId) ?? null))
    .sort((a, b) => (b.totalAvgCents ?? -1) - (a.totalAvgCents ?? -1) || a.card.name.localeCompare(b.card.name, currentLocale()));
}
