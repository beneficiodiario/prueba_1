import type { Lang } from "@/lib/i18n";

/**
 * Permisos que se pueden dar a un asistente. Cada uno se marca por separado al conectarlo y
 * protege sus propias herramientas (`tools.ts`). El único de escritura es `transactions:write`.
 */
export const ASSISTANT_SCOPES = [
  "summary:read",
  "transactions:read",
  "recurring:read",
  "goals:read",
  "investments:read",
  "transactions:write",
] as const;

export type AssistantScope = (typeof ASSISTANT_SCOPES)[number];

/** Permiso técnico de OAuth: la conexión se renueva sola en vez de caducar a la hora. No da acceso a ningún dato. */
export const OFFLINE_SCOPE = "offline_access";

interface ScopeText {
  title: string;
  detail: string;
}

const TEXTS: Record<AssistantScope, Record<Lang, ScopeText>> = {
  "summary:read": {
    es: { title: "Ver tu patrimonio y tus saldos", detail: "Tus cuentas con su nombre y su saldo, y cuánto suman tus inversiones, inmuebles y deudas." },
    en: { title: "See your net worth and balances", detail: "Your accounts with their name and balance, and how much your investments, property and debts add up to." },
  },
  "transactions:read": {
    es: { title: "Ver tus movimientos", detail: "Gastos e ingresos con su comercio y su nota, y los totales por categoría y mes." },
    en: { title: "See your transactions", detail: "Expenses and income with their merchant and note, plus totals by category and month." },
  },
  "recurring:read": {
    es: { title: "Ver tus recurrentes", detail: "Recibos, suscripciones, nóminas y préstamos, con sus próximos cobros." },
    en: { title: "See your recurring payments", detail: "Bills, subscriptions, wages and loans, with their next charges." },
  },
  "goals:read": {
    es: { title: "Ver tus objetivos", detail: "Cuánto llevas, cuánto te falta y la fecha de cada uno." },
    en: { title: "See your goals", detail: "How much you have saved, how much is left and the date of each one." },
  },
  "investments:read": {
    es: { title: "Ver tus inversiones", detail: "Tus posiciones con su valor y su resultado, y el valor de tus wallets, sin sus direcciones." },
    en: { title: "See your investments", detail: "Your positions with their value and result, and the value of your wallets, without their addresses." },
  },
  "transactions:write": {
    es: {
      title: "Apuntar gastos e ingresos",
      detail: "Podrá añadir movimientos y ver los nombres de tus cuentas y categorías. No puede cambiar ni borrar nada.",
    },
    en: {
      title: "Add expenses and income",
      detail: "It can add transactions and see the names of your accounts and categories. It cannot change or delete anything.",
    },
  },
};

export function scopeText(scope: AssistantScope, lang: Lang): ScopeText {
  return TEXTS[scope][lang];
}

export const isWriteScope = (scope: AssistantScope): boolean => scope === "transactions:write";

/** Los permisos conocidos de una lista, sin repetir y siempre en el mismo orden. */
export function knownScopes(values: readonly string[]): AssistantScope[] {
  return ASSISTANT_SCOPES.filter((scope) => values.includes(scope));
}
