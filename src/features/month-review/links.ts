import type { TransactionKind } from "@/lib/db/schema";
import { routes } from "@/lib/site";

/** Enlaces a Movimientos ya filtrados y al propio cierre. */

const MAX_SEARCH = 80;

export interface MovementsFilter {
  /** "YYYY-MM"; sin él, todo el historial. */
  month?: string;
  kind?: TransactionKind;
  categoryId?: string;
  /** Texto que se busca en el comercio y en la nota. */
  search?: string | null;
}

export function movementsHref({ month, kind, categoryId, search }: MovementsFilter): string {
  const params = new URLSearchParams(month ? { mes: month } : { periodo: "todo" });
  if (kind) params.set("tipo", kind === "expense" ? "gastos" : "ingresos");
  if (categoryId) params.set("categoria", categoryId);
  const q = search?.trim().slice(0, MAX_SEARCH).trim();
  if (q) params.set("q", q);
  return `${routes.transactions}?${params}`;
}

export const monthReviewHref = (month: string): string => `${routes.monthReview}?mes=${month}`;
