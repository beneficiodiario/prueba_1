import type { Transaction } from "@/lib/db/schema";
import { foldText } from "@/lib/fold";

/** Filtro, búsqueda y orden de los movimientos ya cargados. Puro: sin servidor. */

export interface TransactionFilter {
  /** Inclusivo, "YYYY-MM-DD". */
  from?: string;
  /** Inclusivo, "YYYY-MM-DD". */
  to?: string;
  kind?: "expense" | "income";
  categoryId?: string;
  /** Busca en comercio y nota. */
  search?: string;
  limit?: number;
  offset?: number;
}

/**
 * ¿Aparece el texto buscado en el comercio o en la nota? No distingue mayúsculas ni
 * tildes, y trata cualquier carácter que escriba el usuario (%, _, *…) como texto literal.
 */
export function matchesSearch(tx: Pick<Transaction, "merchant" | "note">, search: string | null | undefined): boolean {
  const term = search?.trim();
  if (!term) return true;
  const needle = foldText(term);
  return (tx.merchant !== null && foldText(tx.merchant).includes(needle)) || (tx.note !== null && foldText(tx.note).includes(needle));
}

/** Aplica el filtro (sin paginar ni ordenar) a un array ya cargado. */
export function filterTransactions(rows: readonly Transaction[], filter: TransactionFilter = {}): Transaction[] {
  return rows.filter(
    (tx) =>
      (!filter.from || tx.date >= filter.from) &&
      (!filter.to || tx.date <= filter.to) &&
      (!filter.kind || tx.kind === filter.kind) &&
      (!filter.categoryId || tx.categoryId === filter.categoryId) &&
      matchesSearch(tx, filter.search),
  );
}

/** Del más reciente al más antiguo (por fecha y, dentro del día, por momento de alta). */
export function sortTransactions(rows: Transaction[]): Transaction[] {
  return rows.sort((a, b) => (a.date === b.date ? b.createdAt - a.createdAt || (a.id < b.id ? 1 : -1) : a.date < b.date ? 1 : -1));
}
