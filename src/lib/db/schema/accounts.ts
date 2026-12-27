/**
 * Cuentas de dinero de la persona (banco, ahorro, efectivo, tarjeta…) y traspasos entre ellas.
 * El saldo NO se guarda: es el saldo inicial más los movimientos y traspasos de la cuenta
 * (ver `src/features/accounts/calc.ts`), así que siempre cuadra con lo apuntado.
 */

export type MoneyAccountKind = "bank" | "savings" | "cash" | "card" | "other";

export interface MoneyAccount {
  id: string;
  userId: string;
  name: string;
  kind: MoneyAccountKind;
  /** No se puede cambiar: todos los movimientos de la cuenta están en esta moneda. */
  currency: string;
  /** Saldo antes del primer movimiento apuntado, en céntimos. Negativo si se debe dinero (tarjeta). */
  openingCents: number;
  color: string;
  /** Cuenta principal: la que viene elegida al apuntar un movimiento. Como mucho una por persona. */
  isDefault: boolean;
  createdAt: number;
  updatedAt: number;
}

/** Dinero que pasa de una cuenta propia a otra. No es gasto ni ingreso: no cuenta en los resúmenes. */
export interface MoneyTransfer {
  id: string;
  userId: string;
  /** null = la cuenta se eliminó (el traspaso se conserva por la otra). */
  fromAccountId: string | null;
  toAccountId: string | null;
  /** Lo que sale, en la moneda de la cuenta de origen. */
  amountCents: number;
  currency: string;
  /** Lo que llega, en la moneda de la cuenta de destino (igual que `amountCents` si coinciden). */
  receivedCents: number;
  receivedCurrency: string;
  date: string;
  note: string | null;
  createdAt: number;
  updatedAt: number;
}

/**
 * Cuentas compartidas. La cuenta y sus movimientos siguen viviendo en los datos de su titular;
 * quien se une solo recibe una membresía. Manda la fila del titular (`AccountMember`): la de la
 * persona invitada (`SharedAccountLink`) es solo el puntero que le dice dónde mirar, y por sí
 * sola no da acceso a nada (ver `src/features/accounts/sharing.ts`).
 */

/**
 * Qué puede hacer en la cuenta quien se ha unido:
 *  - `view`: ver el saldo y el extracto;
 *  - `add`: además apuntar, y editar y borrar lo que ha apuntado;
 *  - `manage`: además, editar y borrar lo de los demás.
 * Invitar, quitar a alguien, cambiar permisos o porcentajes y borrar la cuenta es siempre del titular.
 */
export type AccountPermission = "view" | "add" | "manage";

/** Condiciones de una persona en la cuenta: se ofrecen al invitarla y el titular las puede cambiar. */
export interface AccountTerms {
  /** Falta en lo guardado antes de que hubiera permisos: entonces se podía editar y borrar todo (`manage`). */
  permission?: AccountPermission;
  /** Su parte de la cuenta, en centésimas de punto (33,33 % = 3333). Falta o null = sin porcentaje. */
  shareBps?: number | null;
}

/** Persona con acceso a una cuenta. Vive en los datos del titular. */
export interface AccountMember extends AccountTerms {
  id: string;
  /** Titular de la cuenta. */
  userId: string;
  accountId: string;
  /** Persona invitada (id de usuario). Nunca se envía al navegador. */
  memberId: string;
  /** Nombre con el que se unió. */
  name: string;
  createdAt: number;
}

/** Enlace de invitación pendiente: como mucho uno por cuenta, de un solo uso. Vive en los datos del titular. */
export interface AccountInvite extends AccountTerms {
  id: string;
  userId: string;
  accountId: string;
  /** SHA-256 del código del enlace. El código solo se enseña una vez, al crearlo. */
  tokenHash: string;
  /** Nombre del titular que ve la persona invitada. */
  ownerName: string;
  createdAt: number;
  expiresAt: number;
}

/** Puntero a una cuenta ajena a la que la persona se ha unido. Mismo id que su `AccountMember`. */
export interface SharedAccountLink {
  id: string;
  userId: string;
  ownerId: string;
  accountId: string;
  ownerName: string;
  /** Suma su parte de la cuenta en su total. El porcentaje no está aquí: manda la fila del titular. */
  inTotal?: boolean;
  createdAt: number;
}

/**
 * Reparto de los gastos de una cuenta con porcentajes: de aquí sale quién debe a quién. Una fila por
 * cuenta, con su mismo id, en los datos del titular. Las personas van por el id de su `AccountMember`,
 * que se conserva cuando salen: lo que quedó a deber no desaparece.
 */
export interface AccountSplit {
  /** Id de la cuenta. */
  id: string;
  userId: string;
  /** Día desde el que cuentan los gastos. */
  since: string;
  /** Porcentajes que valían desde cada día, del más antiguo al más reciente. */
  periods: SharePeriod[];
  settlements: Settlement[];
  createdAt: number;
  updatedAt: number;
}

export interface SharePeriod {
  from: string;
  /** Id de `AccountMember` → centésimas de punto. Lo que falte hasta el 100 % es del titular; vacío = sin porcentajes. */
  shares: Record<string, number>;
}

/** Dinero que una persona ha devuelto a otra fuera de la aplicación. No es gasto, ingreso ni traspaso. */
export interface Settlement {
  id: string;
  /** Id de `AccountMember`; null = la persona titular. */
  fromId: string | null;
  toId: string | null;
  amountCents: number;
  date: string;
  /** Desde cuándo se contaban los gastos al marcarla: los que salda no pueden dejar de contar sin ella. */
  since: string;
  /** Quién la marcó. */
  createdBy: string | null;
  createdAt: number;
}
