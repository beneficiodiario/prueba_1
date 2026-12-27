import type { SplitExpense, SplitLink, SplitParticipant } from "@/lib/db/schema";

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

/** Cuántas personas han dicho desde el enlace que ya han pagado y esperan respuesta. */
export const pendingClaims = (splits: Pick<SplitExpense, "participants">[]): number =>
  splits.flatMap((s) => s.participants).filter((p) => !p.paid && p.claim?.status === "pending").length;

/** Totales de varias cuentas para la cabecera, en la moneda a la que pasa `convert`: cada una guarda la suya. */
export async function summarizeSplits(splits: (Split & { currency: string })[], convert: (cents: number, currency: string) => Promise<number>) {
  const open = splits.map((s) => ({ currency: s.currency, ...balance(s) })).filter((s) => !s.settled);
  const owed = await Promise.all(open.map((s) => convert(s.owedCents, s.currency)));
  return { owedCents: owed.reduce((sum, cents) => sum + cents, 0), openCount: open.length };
}

/** Lo que dura un enlace público y lo que cabe en él (`share.ts`). */
export const SPLIT_LINK_DAYS = 30;
export const PAYER_NAME_MAX = 40;
export const LINK_NOTE_MAX = 200;

/** Un reparto tal y como llega a la pantalla: del enlace, todo menos su hash. */
export type SplitView = Omit<SplitExpense, "link"> & { link: (Pick<SplitLink, "payerName" | "note" | "expiresAt"> & { live: boolean }) | null };

export const toSplitView = ({ link, ...split }: SplitExpense, now = Date.now()): SplitView => ({
  ...split,
  link: link ? { payerName: link.payerName, note: link.note, expiresAt: link.expiresAt, live: link.expiresAt > now } : null,
});
