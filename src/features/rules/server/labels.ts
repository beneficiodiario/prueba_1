import "server-only";
import { tables } from "@/lib/db";
import { ApiError } from "@/server/api";
import { tr } from "@/server/i18n";
import { applyRules, createRuleEngine, type ChosenByHand, type RuleChanges, type RuleDraft } from "../apply";

/**
 * Lo que las reglas de la persona ponen a un movimiento nuevo suyo. Cuesta una orden, o ninguna si
 * ya lo ha elegido todo a mano.
 */
export async function ruleChangesFor(userId: string, draft: RuleDraft, chosen: ChosenByHand): Promise<RuleChanges> {
  if (chosen.category && chosen.merchant && chosen.tags) return {};
  return applyRules(await tables.rules.all(userId), draft, chosen).changes;
}

/**
 * Etiquetas que las reglas ponen a un movimiento nuevo que ya trae categoría y comercio. `read` es
 * el comercio como venía en el ticket: si el que llega es el que le ha puesto una regla, se mira aquel.
 */
export async function ruleTagIds(userId: string, draft: RuleDraft, read?: string | null): Promise<string[] | undefined> {
  const label = createRuleEngine(await tables.rules.all(userId));
  const original = { ...draft, merchant: read };
  const renamed = Boolean(read && draft.merchant) && label(original).changes.merchant === draft.merchant;
  return label(renamed ? original : draft).changes.tagIds;
}

/** De esas etiquetas, las que existen y son de esta persona. Sin ninguna no cuesta nada. */
export async function ownTagIds(userId: string, tagIds: readonly string[] | undefined): Promise<string[]> {
  if (!tagIds?.length) return [];
  return (await tables.tags.getMany(userId, [...new Set(tagIds)])).map((tag) => tag.id);
}

/** Lanza 400 si alguna etiqueta no es de esta persona. */
export async function assertTagsForUser(userId: string, tagIds: readonly string[] | undefined): Promise<void> {
  if ((await ownTagIds(userId, tagIds)).length === new Set(tagIds).size) return;
  const message = tr("Una de las etiquetas ya no existe. Recarga la página y vuelve a elegirlas.", "One of the tags no longer exists. Reload the page and choose them again.");
  throw new ApiError(400, message, { tagIds: message });
}
