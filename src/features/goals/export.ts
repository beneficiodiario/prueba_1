import type { SavingsGoal } from "@/lib/db/schema";
import { contributedCents } from "./calc";

const iso = (ms: number): string => new Date(ms).toISOString();

/** Objetivos de ahorro para la descarga de datos, con su historial de aportaciones. */
export function exportGoal(goal: SavingsGoal) {
  return {
    id: goal.id,
    name: goal.name,
    icon: goal.icon,
    color: goal.color,
    targetCents: goal.targetCents,
    currency: goal.currency,
    deadline: goal.deadline,
    /** Cuenta cuyo saldo hace de avance; null = aportaciones a mano. */
    accountId: goal.accountId,
    contributedCents: contributedCents(goal),
    contributions: goal.contributions.map((c) => ({ id: c.id, amountCents: c.amountCents, date: c.date, note: c.note, createdAt: iso(c.createdAt) })),
    archived: goal.archived ? { at: iso(goal.archived.at), savedCents: goal.archived.savedCents } : null,
    celebratedAt: goal.celebratedAt === null ? null : iso(goal.celebratedAt),
    createdAt: iso(goal.createdAt),
    updatedAt: iso(goal.updatedAt),
  };
}
