import type { PaymentMethod, TransactionKind } from "./core";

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

export type RuleTextOperator = "contains" | "equals" | "startsWith";

/** Lo que tiene que cumplir un movimiento. El importe solo se compara en su moneda. */
export type RuleCondition =
  | { field: "merchant" | "note"; operator: RuleTextOperator; value: string }
  | { field: "amount"; minCents: number | null; maxCents: number | null; currency: string }
  | { field: "kind"; value: TransactionKind }
  | { field: "account"; value: string }
  | { field: "paymentMethod"; value: PaymentMethod };

/** Lo que pone la regla. Al menos una de las tres cosas. */
export interface RuleActions {
  categoryId: string | null;
  /** De qué tipo es esa categoría: solo se pone a movimientos del mismo. Null sin categoría. */
  categoryKind: TransactionKind | null;
  /** Etiquetas que añade (nunca quita las que ya haya). */
  tagIds: string[];
  /** Nombre de comercio limpio. */
  merchant: string | null;
}

/** Regla: si un movimiento cumple las condiciones, se le pone categoría, etiquetas o comercio. */
export interface TransactionRule {
  id: string;
  userId: string;
  /** Vacío si no se le ha puesto: se muestra un resumen de lo que hace. */
  name: string;
  enabled: boolean;
  /** Prioridad: manda la de número más bajo. */
  position: number;
  /** ¿Tienen que cumplirse todas las condiciones o basta con una? */
  match: "all" | "any";
  conditions: RuleCondition[];
  actions: RuleActions;
  createdAt: number;
  updatedAt: number;
}

/** Última vez que se aplicó una regla a movimientos ya apuntados: lo justo para deshacerlo. */
export interface RuleRun {
  id: string;
  ruleId: string;
  /** Cómo se llamaba la regla (o su resumen) al aplicarla. */
  ruleName: string;
  /** Movimientos que cambió. */
  count: number;
  /** Lo que puso la regla: al deshacer solo se toca lo que siga así. */
  categoryId: string | null;
  merchant: string | null;
  /** En cuántas partes se guardaron los cambios (`RuleRunChange[]`). */
  parts: number;
  createdAt: number;
}

/** Cómo estaba un movimiento antes de la regla. Solo lleva lo que cambió. */
export interface RuleRunChange {
  id: string;
  categoryId?: string;
  merchant?: string | null;
  /** Etiquetas que añadió la regla. */
  tagIds?: string[];
}
