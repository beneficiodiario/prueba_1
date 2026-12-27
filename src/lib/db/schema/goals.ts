/**
 * Objetivos de ahorro: cuánto se quiere juntar, para qué y para cuándo (`src/features/goals`).
 *
 * Lo ahorrado NO se guarda: a mano es la suma de las aportaciones, y con una cuenta vinculada, la parte
 * de su saldo que le toca (ver `src/features/goals/calc.ts`). Las aportaciones son una reserva sobre
 * dinero que ya se tiene: no crean movimientos ni cuentan en el patrimonio.
 */

/** Dinero apartado a mano (positivo) o devuelto (negativo), en la moneda del objetivo. */
export interface GoalContribution {
  id: string;
  amountCents: number;
  /** Fecha civil "YYYY-MM-DD". Nunca futura. */
  date: string;
  note: string | null;
  createdAt: number;
}

export interface SavingsGoal {
  id: string;
  userId: string;
  name: string;
  /** Clave de icono: ver `GOAL_ICONS`. */
  icon: string;
  color: string;
  targetCents: number;
  /** Con cuenta vinculada, siempre la de la cuenta. */
  currency: string;
  /** Fecha límite "YYYY-MM-DD", o null si no tiene. */
  deadline: string | null;
  /** Cuenta propia cuyo saldo hace de avance; null = aportaciones a mano. Puede ser de una cuenta ya eliminada. */
  accountId: string | null;
  /** Se conservan al vincular una cuenta, pero mientras tanto no cuentan. */
  contributions: GoalContribution[];
  /** Al archivarlo deja de reservar dinero. Se guarda lo que tenía ese día para poder enseñarlo. */
  archived: { at: number; savedCents: number } | null;
  /** Cuándo se celebró haberlo conseguido, para hacerlo una sola vez. */
  celebratedAt: number | null;
  createdAt: number;
  updatedAt: number;
}
