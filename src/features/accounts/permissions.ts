import type { AccountPermission, AccountTerms } from "@/lib/db/schema";
import type { Lang } from "@/lib/i18n";

/**
 * Qué puede hacer cada persona en una cuenta compartida. Reglas puras: la pantalla las usa para no
 * ofrecer lo que no toca, pero quien decide es el servidor (`sharing.ts` y `sharing-balance.ts`).
 */

/** De menos a más. La explicación va sin sujeto: la leen quien invita y quien recibe la invitación. */
export const PERMISSIONS: { id: AccountPermission; label: Record<Lang, string>; hint: Record<Lang, string> }[] = [
  {
    id: "view",
    label: { es: "Solo ver", en: "View only" },
    hint: { es: "Ver el saldo y el extracto, sin cambiar nada.", en: "See the balance and the statement, without changing anything." },
  },
  {
    id: "add",
    label: { es: "Ver y apuntar", en: "View and add" },
    hint: {
      es: "Verlo todo y apuntar gastos e ingresos. Solo se puede editar y borrar lo propio.",
      en: "See everything and add expenses and income. Only own entries can be edited or deleted.",
    },
  },
  {
    id: "manage",
    label: { es: "Gestionar", en: "Manage" },
    hint: {
      es: "Verlo todo, apuntar, y editar y borrar también lo de los demás.",
      en: "See everything, add entries, and edit or delete anyone's.",
    },
  },
];

export const DEFAULT_PERMISSION: AccountPermission = "add";

/** Permiso de una persona o de una invitación. Un valor que no conocemos se queda en lo mínimo. */
export function permissionOf({ permission }: Pick<AccountTerms, "permission">): AccountPermission {
  if (permission == null) return "manage";
  return PERMISSIONS.some((p) => p.id === permission) ? permission : "view";
}

export function permissionText(id: AccountPermission) {
  return PERMISSIONS.find((p) => p.id === id) ?? PERMISSIONS[0];
}

export const canAdd = (permission: AccountPermission): boolean => permission !== "view";

/** ¿Puede editar o borrar lo que apuntó `createdBy`? `memberId`: id de su acceso. */
export const canChange = (permission: AccountPermission, memberId: string, createdBy: string | null | undefined): boolean =>
  permission === "manage" || (permission === "add" && createdBy === memberId);
