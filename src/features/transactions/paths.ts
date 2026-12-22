import { routes } from "@/lib/site";

/** Rutas propias del módulo de movimientos (derivadas de `routes.transactions`). */
export const BUDGETS_PATH = `${routes.transactions}/presupuestos`;
export const CATEGORIES_PATH = `${routes.transactions}/categorias`;
export const IMPORT_PATH = `${routes.transactions}/importar`;

/** Enlace para abrir el formulario de nuevo movimiento. */
export function newTransactionHref(kind: "expense" | "income" = "expense"): string {
  return `${routes.transactions}?nuevo=${kind === "income" ? "ingreso" : "gasto"}`;
}
