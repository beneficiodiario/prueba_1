import { FALLBACK_CATEGORY } from "@/lib/categories";
import type { SplitExpense, SplitParticipant, Transaction } from "@/lib/db/schema";
import { dateInTimeZone, todayISO } from "@/lib/dates";
import type { Translate } from "@/lib/i18n";
import { equalShares, sumShares } from "./calc";

/** Cómo quedan las filas al guardar un reparto o cobrar una parte, sin leer ni escribir nada. */

/** Categoría de lo que te devuelven. */
const PAYMENT_CATEGORY = "reembolsos";

export interface SplitPeople {
  totalCents: number;
  mode: SplitExpense["mode"];
  /** ¿Entras tú en el reparto? (si pagaste por otros sin consumir, no). */
  includeMe: boolean;
  people: { id?: string; name: string; shareCents?: number }[];
  myShareCents?: number;
}

/** Construye los participantes con sus partes y conserva quién había pagado ya (si se edita). null si las partes no suman el total. */
export function buildParticipants(data: SplitPeople, previous: readonly SplitParticipant[], t: Translate, newId: () => string): SplitParticipant[] | null {
  const prevById = new Map(previous.map((p) => [p.id, p]));
  const names = data.includeMe ? [{ id: "me", name: t("Yo", "Me") }, ...data.people] : data.people;
  let shares: number[];
  if (data.mode === "equal") {
    shares = equalShares(data.totalCents, names.length);
  } else {
    shares = [...(data.includeMe ? [data.myShareCents ?? 0] : []), ...data.people.map((p) => p.shareCents ?? 0)];
    if (sumShares(shares.map((shareCents) => ({ shareCents }))) !== data.totalCents) return null;
  }
  return names.map((person, i) => {
    const isMe = data.includeMe && i === 0;
    const id = isMe ? "me" : person.id && prevById.has(person.id) ? person.id : newId();
    const prev = prevById.get(id);
    // Un cambio de importe quita la marca de pagado (y con ella el ingreso apuntado) y el aviso de que pagó: era otra cantidad.
    const same = !isMe && prev?.shareCents === shares[i] ? prev : null;
    return {
      id,
      name: isMe ? t("Yo", "Me") : person.name,
      shareCents: shares[i],
      isMe,
      // Tu parte cuenta como pagada.
      paid: isMe || Boolean(same?.paid),
      paidAt: same?.paid ? same.paidAt : null,
      paymentTxId: same?.paid ? (same.paymentTxId ?? null) : null,
      claim: same?.claim ?? null,
    };
  });
}

/** El gasto que deja un reparto en Movimientos. */
export const expenseMovement = (split: SplitExpense, t: Translate) =>
  ({
    kind: "expense",
    amountCents: split.totalCents,
    currency: split.currency,
    date: split.date,
    categoryId: split.categoryId ?? FALLBACK_CATEGORY.expense,
    merchant: split.title,
    note: t("Gasto dividido", "Split bill"),
    accountId: split.accountId ?? null,
  }) satisfies Partial<Transaction>;

/** El ingreso que deja quien paga su parte. */
export const paymentMovement = (split: SplitExpense, person: SplitParticipant, t: Translate) =>
  ({
    kind: "income",
    amountCents: person.shareCents,
    currency: split.currency,
    date: person.paidAt ? dateInTimeZone(new Date(person.paidAt)) : todayISO(),
    categoryId: PAYMENT_CATEGORY,
    merchant: person.name,
    note: t(`Su parte de ${split.title}`, `Their share of ${split.title}`),
    accountId: split.accountId ?? null,
  }) satisfies Partial<Transaction>;

/** Lo que cambia en un movimiento al cambiar el reparto: lo que se retocó a mano en Movimientos se respeta. null si nada. */
export function movementChanges<T extends object>(before: T, after: T): Partial<T> | null {
  const keys = (Object.keys(after) as (keyof T)[]).filter((key) => after[key] !== before[key]);
  return keys.length === 0 ? null : (Object.fromEntries(keys.map((key) => [key, after[key]])) as Partial<T>);
}
