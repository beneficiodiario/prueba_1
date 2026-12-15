import { categoryName, findCategory, type Category } from "@/lib/categories";
import type { Transaction } from "@/lib/db/schema";
import type { Lang } from "@/lib/i18n";
import type { LedgerItem } from "./calc";

/** Apunte del extracto ya listo para pintar (lo prepara la página). */
export interface LedgerRow {
  id: string;
  type: "transaction" | "transfer";
  date: string;
  title: string;
  subtitle: string | null;
  /** Quién lo apuntó. Solo en cuentas compartidas. */
  author: string | null;
  /** Icono y color de la categoría (solo movimientos). */
  category: { icon: string; color: string } | null;
  deltaCents: number;
  balanceCents: number;
  upcoming: boolean;
}

/** Apuntes que se pintan como mucho en el extracto de una cuenta. */
export const MAX_LEDGER_ROWS = 200;

type RowTx = Pick<Transaction, "categoryId" | "kind" | "merchant" | "note">;

export function toLedgerRows<Tx extends RowTx, Transfer>(
  ledger: readonly LedgerItem<Tx, Transfer>[],
  opts: {
    categories: readonly Category[];
    lang: Lang;
    today: string;
    describeTransfer: (item: LedgerItem<Tx, Transfer> & { type: "transfer" }) => { title: string; subtitle: string | null };
    authorOf?: (transaction: Tx) => string | null;
  },
): LedgerRow[] {
  return ledger.slice(0, MAX_LEDGER_ROWS).map((item): LedgerRow => {
    const common = {
      id: item.id,
      type: item.type,
      date: item.date,
      deltaCents: item.deltaCents,
      balanceCents: item.balanceCents,
      upcoming: item.date > opts.today,
    };
    if (item.type === "transfer") return { ...common, ...opts.describeTransfer(item), author: null, category: null };
    const tx = item.transaction;
    const category = findCategory(tx.categoryId, opts.categories, tx.kind);
    const name = categoryName(category, opts.lang);
    return {
      ...common,
      title: tx.merchant || name,
      subtitle: tx.merchant ? name : tx.note,
      author: opts.authorOf?.(tx) ?? null,
      category: { icon: category.icon, color: category.color },
    };
  });
}
