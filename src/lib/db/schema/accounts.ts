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
