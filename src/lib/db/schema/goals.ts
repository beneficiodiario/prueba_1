/** Objetivo de ahorro: cuánto se quiere juntar y para cuándo (`src/features/goals`). */
export interface SavingsGoal {
  id: string;
  userId: string;
  name: string;
  targetCents: number;
  currency: string;
  createdAt: number;
  updatedAt: number;
}
