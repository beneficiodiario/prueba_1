/** Etiquetas y reglas para clasificar movimientos (`src/features/rules`). */

/** Etiqueta propia. Un movimiento puede llevar varias, además de su categoría. */
export interface Tag {
  id: string;
  userId: string;
  name: string;
  color: string;
  createdAt: number;
  updatedAt: number;
}

/** Regla: si un movimiento cumple la condición, se le pone categoría, etiquetas o cuenta. */
export interface TransactionRule {
  id: string;
  userId: string;
  name: string;
  createdAt: number;
  updatedAt: number;
}
