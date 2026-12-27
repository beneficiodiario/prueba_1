import type { Tag, Transaction } from "@/lib/db/schema";
import type { RuleChanges } from "./apply";

/** Etiqueta para pintar o elegir. */
export type TagOption = Pick<Tag, "id" | "name" | "color">;

export const toTagOption = ({ id, name, color }: TagOption): TagOption => ({ id, name, color });

/** Etiquetas de un movimiento, en el orden de la lista. Los ids que ya no existen no salen. */
export function tagsOf(tagIds: readonly string[] | undefined, tags: readonly TagOption[]): TagOption[] {
  return tagIds?.length ? tags.filter((tag) => tagIds.includes(tag.id)) : [];
}

/** Valor de `?etiqueta=` para ver solo los movimientos sin etiquetas. */
export const NO_TAG = "ninguna";

/** Qué cambiaría una regla en los movimientos que ya hay. */
export interface RulePreview {
  count: number;
  /** Otros que también la cumplen, pero en los que manda una regla que va antes. */
  outranked: number;
  /** Los más recientes, como ejemplo. */
  samples: (Pick<Transaction, "id" | "kind" | "date" | "amountCents" | "currency" | "merchant" | "categoryId"> & { changes: RuleChanges })[];
}
