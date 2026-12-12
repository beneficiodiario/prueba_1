import type { SplitExpense, SplitParticipant } from "@/lib/db/schema";

/**
 * Reparto a partes iguales en céntimos exactos: la suma siempre es el total.
 * Los céntimos que sobran van a los primeros (100 € entre 3 → 33,34 + 33,33 + 33,33).
 */
export function equalShares(totalCents: number, count: number): number[] {
  if (count <= 0) return [];
  const base = Math.floor(totalCents / count);
  const rest = totalCents - base * count;
  return Array.from({ length: count }, (_, i) => base + (i < rest ? 1 : 0));
}

type Split = Pick<SplitExpense, "totalCents" | "participants">;

/** Lo que aún te deben (partes sin pagar de los demás) y lo ya cobrado. */
export function balance(split: Split) {
  const others = split.participants.filter((p) => !p.isMe);
  const owedCents = others.filter((p) => !p.paid).reduce((s, p) => s + p.shareCents, 0);
  const collectedCents = others.filter((p) => p.paid).reduce((s, p) => s + p.shareCents, 0);
  const myShareCents = split.participants.find((p) => p.isMe)?.shareCents ?? 0;
  return {
    owedCents,
    collectedCents,
    myShareCents,
    pendingCount: others.filter((p) => !p.paid).length,
    settled: owedCents === 0,
  };
}

export function sumShares(participants: Pick<SplitParticipant, "shareCents">[]): number {
  return participants.reduce((s, p) => s + p.shareCents, 0);
}

/** Totales de varias cuentas para la cabecera. */
export function summarizeSplits(splits: Split[]) {
  let owedCents = 0;
  let openCount = 0;
  for (const s of splits) {
    const b = balance(s);
    owedCents += b.owedCents;
    if (!b.settled) openCount++;
  }
  return { owedCents, openCount };
}
