import { routes } from "@/lib/site";

/**
 * Enlaces a las guías para el pie, que es un componente cliente: así no arrastra al navegador el
 * texto completo de `guides.ts`. Un test comprueba que las etiquetas coinciden.
 */
export const guideLinks = [
  { href: routes.guides.expenses, label: { es: "Control de gastos", en: "Expense tracking" } },
  { href: routes.guides.receipts, label: { es: "Escáner de tickets", en: "Receipt scanner" } },
  { href: routes.guides.investments, label: { es: "Seguimiento de inversiones", en: "Investment tracking" } },
  { href: routes.guides.splits, label: { es: "Dividir gastos", en: "Split bills" } },
] as const;
