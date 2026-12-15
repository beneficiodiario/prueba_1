/**
 * Categorías predefinidas de gastos e ingresos.
 * El `id` es un slug estable que se guarda en `transactions.categoryId`.
 * Las categorías personalizadas del usuario viven en la tabla `categories`
 * y se combinan con estas mediante `mergeCategories`.
 */

import type { Lang } from "./i18n";

export type CategoryKind = "expense" | "income";

export interface Category {
  id: string;
  kind: CategoryKind;
  name: string;
  /** Clave de icono: ver `src/components/category-icon.tsx`. */
  icon: string;
  /** Color de acento (hex). */
  color: string;
  custom?: boolean;
}

export const DEFAULT_CATEGORIES: readonly Category[] = [
  // Gastos
  { id: "supermercado", kind: "expense", name: "Supermercado", icon: "shopping-cart", color: "#10b981" },
  { id: "restaurantes", kind: "expense", name: "Restaurantes y bares", icon: "utensils", color: "#f59e0b" },
  { id: "transporte", kind: "expense", name: "Transporte", icon: "bus", color: "#6366f1" },
  { id: "combustible", kind: "expense", name: "Combustible", icon: "fuel", color: "#f97316" },
  { id: "vivienda", kind: "expense", name: "Vivienda", icon: "home", color: "#0077b6" },
  { id: "suministros", kind: "expense", name: "Luz, agua e internet", icon: "zap", color: "#eab308" },
  { id: "salud", kind: "expense", name: "Salud y farmacia", icon: "heart-pulse", color: "#ef4444" },
  { id: "ocio", kind: "expense", name: "Ocio y cultura", icon: "ticket", color: "#a855f7" },
  { id: "compras", kind: "expense", name: "Compras", icon: "shopping-bag", color: "#ec4899" },
  { id: "suscripciones", kind: "expense", name: "Suscripciones", icon: "repeat", color: "#8b5cf6" },
  { id: "viajes", kind: "expense", name: "Viajes", icon: "plane", color: "#06b6d4" },
  { id: "educacion", kind: "expense", name: "Educación", icon: "graduation-cap", color: "#14b8a6" },
  { id: "seguros", kind: "expense", name: "Seguros", icon: "shield", color: "#64748b" },
  { id: "impuestos", kind: "expense", name: "Impuestos y tasas", icon: "landmark", color: "#78716c" },
  { id: "mascotas", kind: "expense", name: "Mascotas", icon: "paw-print", color: "#d97706" },
  { id: "regalos", kind: "expense", name: "Regalos y donaciones", icon: "gift", color: "#f43f5e" },
  { id: "otros-gastos", kind: "expense", name: "Otros gastos", icon: "tag", color: "#94a3b8" },
  // Ingresos
  { id: "nomina", kind: "income", name: "Nómina", icon: "briefcase", color: "#10b981" },
  { id: "autonomo", kind: "income", name: "Trabajo por cuenta propia", icon: "laptop", color: "#00b4d8" },
  { id: "rendimientos", kind: "income", name: "Rendimientos de inversión", icon: "trending-up", color: "#6366f1" },
  { id: "alquileres", kind: "income", name: "Alquileres", icon: "key", color: "#f59e0b" },
  { id: "reembolsos", kind: "income", name: "Reembolsos", icon: "undo", color: "#14b8a6" },
  { id: "regalos-recibidos", kind: "income", name: "Regalos recibidos", icon: "gift", color: "#ec4899" },
  { id: "otros-ingresos", kind: "income", name: "Otros ingresos", icon: "tag", color: "#94a3b8" },
] as const;

export const FALLBACK_CATEGORY: Record<CategoryKind, string> = {
  expense: "otros-gastos",
  income: "otros-ingresos",
};

/** Claves de icono disponibles para categorías personalizadas. */
export const CATEGORY_ICON_KEYS = [
  "shopping-cart", "utensils", "bus", "fuel", "home", "zap", "heart-pulse", "ticket",
  "shopping-bag", "repeat", "plane", "graduation-cap", "shield", "landmark", "paw-print",
  "gift", "tag", "briefcase", "laptop", "trending-up", "key", "undo", "coffee", "car",
  "baby", "dumbbell", "music", "gamepad", "book", "scissors", "wrench", "smartphone",
  "shirt", "wine", "pill", "bike", "train", "building", "piggy-bank", "banknote",
] as const;

export type CategoryIconKey = (typeof CATEGORY_ICON_KEYS)[number];

/** Combina las categorías predefinidas con las personalizadas del usuario. */
export function mergeCategories(
  custom: { id: string; kind: CategoryKind; name: string; icon: string; color: string }[] = [],
): Category[] {
  return [...DEFAULT_CATEGORIES, ...custom.map((c) => ({ ...c, custom: true }))];
}

/** Busca una categoría; si no existe (p. ej. se borró), devuelve la genérica del tipo. */
export function findCategory(
  categoryId: string,
  all: readonly Category[] = DEFAULT_CATEGORIES,
  kind: CategoryKind = "expense",
): Category {
  return (
    all.find((c) => c.id === categoryId) ??
    DEFAULT_CATEGORIES.find((c) => c.id === FALLBACK_CATEGORY[kind]) ??
    DEFAULT_CATEGORIES[0]
  );
}

export function isDefaultCategoryId(categoryId: string): boolean {
  return DEFAULT_CATEGORIES.some((c) => c.id === categoryId);
}

export const PAYMENT_METHODS = [
  { id: "card", name: "Tarjeta" },
  { id: "cash", name: "Efectivo" },
  { id: "bizum", name: "Bizum" },
  { id: "transfer", name: "Transferencia" },
  { id: "direct_debit", name: "Domiciliación" },
  { id: "other", name: "Otro" },
] as const;

// ── Nombres en inglés ────────────────────────────────────────────────────────
// En la base de datos solo se guarda el `id`: el nombre se traduce al mostrarlo.
// Las categorías que crea la persona se quedan como las escribió.

const CATEGORY_NAMES_EN: Readonly<Record<string, string>> = {
  "supermercado": "Groceries",
  "restaurantes": "Restaurants and bars",
  "transporte": "Transport",
  "combustible": "Fuel",
  "vivienda": "Housing",
  "suministros": "Utilities and internet",
  "salud": "Health and pharmacy",
  "ocio": "Leisure and culture",
  "compras": "Shopping",
  "suscripciones": "Subscriptions",
  "viajes": "Travel",
  "educacion": "Education",
  "seguros": "Insurance",
  "impuestos": "Taxes and fees",
  "mascotas": "Pets",
  "regalos": "Gifts and donations",
  "otros-gastos": "Other expenses",
  "nomina": "Salary",
  "autonomo": "Self-employment",
  "rendimientos": "Investment income",
  "alquileres": "Rental income",
  "reembolsos": "Refunds",
  "regalos-recibidos": "Gifts received",
  "otros-ingresos": "Other income",
};

const PAYMENT_NAMES_EN: Readonly<Record<string, string>> = {
  "card": "Card",
  "cash": "Cash",
  "bizum": "Bizum",
  "transfer": "Bank transfer",
  "direct_debit": "Direct debit",
  "other": "Other",
};

/** Nombre de una categoría en el idioma pedido. */
export function categoryName(category: Pick<Category, "id" | "name" | "custom">, lang: Lang): string {
  return lang === "en" && !category.custom ? (CATEGORY_NAMES_EN[category.id] ?? category.name) : category.name;
}

/** Nombre de un método de pago en el idioma pedido; null si no existe. */
export function paymentMethodName(id: string, lang: Lang): string | null {
  const found = PAYMENT_METHODS.find((m) => m.id === id);
  if (!found) return null;
  return lang === "en" ? (PAYMENT_NAMES_EN[id] ?? found.name) : found.name;
}
