import "server-only";
import { z } from "zod";
import { isISODate, todayISO } from "@/lib/dates";
import { newId, tables, withUserLock } from "@/lib/db";
import type { AccountMember, AccountPermission, AccountSplit, Transaction } from "@/lib/db/schema";
import { ApiError, parseOrThrow } from "@/server/api";
import { tr } from "@/server/i18n";
import { MOVEMENTS_LOCK_SCOPE, loadTransactions } from "@/server/transactions";
import { loadMembers, membersOf, writeShared } from "./access";
import { OWNER, groupBalance, takenBps, type Debt, type PersonBalance } from "./shares";

/**
 * Balance entre las personas de una cuenta con porcentajes. Marcar un pago como hecho solo lo apunta
 * aquí: no crea ningún movimiento, así que no cambia el saldo, los gastos ni los ingresos de nadie.
 *
 * Cada petición vuelve a calcular el balance con el cerrojo del titular y solo admite un pago que esté
 * en él: ni importes inventados, ni dos veces el mismo.
 */

/** Quién mira o cambia el balance. `member` null = la persona titular. */
interface Viewer {
  member: Pick<AccountMember, "id"> | null;
  permission: AccountPermission;
}

const TITULAR: Viewer = { member: null, permission: "manage" };

export interface BalanceView {
  /** Día desde el que cuentan los gastos. */
  since: string;
  totalCents: number;
  /** Por `OWNER` o el id de su acceso. Quien ya no está en la cuenta aparece solo si queda algo pendiente. */
  people: PersonBalance[];
  /** `canSettle`: quien mira puede marcarlo como pagado. */
  debts: (Debt & { canSettle: boolean })[];
  /** Pagos ya marcados, del más reciente al más antiguo. */
  settlements: (Debt & { id: string; date: string; canUndo: boolean })[];
}

const viewerId = ({ member }: Viewer) => member?.id ?? OWNER;

/** Quien solo apunta marca los pagos en los que participa; quien gestiona y el titular, cualquiera. */
const canSettle = (viewer: Viewer, { fromId, toId }: Pick<Debt, "fromId" | "toId">) =>
  viewer.permission === "manage" || (viewer.permission === "add" && [fromId, toId].includes(viewerId(viewer)));

const canUndo = (viewer: Viewer, createdBy: string | null) =>
  viewer.permission === "manage" || (viewer.permission === "add" && createdBy === viewerId(viewer));

const calculate = (split: AccountSplit, transactions: readonly Transaction[], members: readonly AccountMember[]) =>
  groupBalance(
    split,
    transactions.filter((tx) => tx.accountId === split.id),
    [OWNER, ...members.map((m) => m.id)],
    todayISO(),
  );

/** El balance tal y como lo ve cada uno. null si no hay porcentajes ni queda nada de cuando los hubo. */
export function balanceView(
  split: AccountSplit | null,
  transactions: readonly Transaction[],
  members: readonly AccountMember[],
  viewer: Viewer = TITULAR,
): BalanceView | null {
  if (!split) return null;
  const { people, debts, totalCents } = calculate(split, transactions, members);
  if (takenBps(members) === 0 && debts.length === 0 && split.settlements.length === 0) return null;
  return {
    since: split.since,
    totalCents,
    people,
    debts: debts.map((d) => ({ ...d, canSettle: canSettle(viewer, d) })),
    settlements: split.settlements
      .map((s) => ({
        id: s.id,
        fromId: s.fromId ?? OWNER,
        toId: s.toId ?? OWNER,
        amountCents: s.amountCents,
        date: s.date,
        canUndo: canUndo(viewer, s.createdBy ?? OWNER),
      }))
      .reverse(),
  };
}

/** Balance de una cuenta propia, para su titular. */
export async function getOwnBalance(ownerId: string, accountId: string, transactions: readonly Transaction[]): Promise<BalanceView | null> {
  const [split, members] = await Promise.all([tables.accountSplits.get(ownerId, accountId), loadMembers(ownerId)]);
  return balanceView(split, transactions, membersOf(members, accountId));
}

const nothingShared = () => new ApiError(404, tr("Esta cuenta no tiene ningún reparto.", "This account isn't being split."));

/**
 * Cambia el reparto de una cuenta con el cerrojo de su titular. `id` es el de la cuenta para su titular
 * y el de su acceso para quien se ha unido; el permiso sale siempre de la fila del titular.
 */
async function withSplit(userId: string, id: string, change: (split: AccountSplit, viewer: Viewer) => Promise<AccountSplit>): Promise<void> {
  const write = async (ownerId: string, accountId: string, viewer: Viewer) => {
    const split = await tables.accountSplits.get(ownerId, accountId);
    if (!split) throw nothingShared();
    await tables.accountSplits.put(ownerId, { ...(await change(split, viewer)), updatedAt: Date.now() });
  };
  if (await tables.accounts.get(userId, id)) {
    return withUserLock(userId, MOVEMENTS_LOCK_SCOPE, () => write(userId, id, TITULAR));
  }
  return writeShared(userId, id, (access) => write(access.ownerId, access.account.id, access));
}

/** Pagos marcados que cuentan a la vez. Van todos en una sola fila, que se lee al abrir la cuenta. */
export const MAX_SETTLEMENTS = 500;

const debtSchema = z.object({ fromId: z.string().max(64), toId: z.string().max(64), amountCents: z.number().int().positive() });

const storedId = (id: string) => (id === OWNER ? null : id);

/** Marca como pagada una deuda del balance. Tiene que seguir estando en él, con el mismo importe. */
export async function settleDebt(userId: string, id: string, input: unknown): Promise<void> {
  const debt = parseOrThrow(debtSchema, input);
  await withSplit(userId, id, async (split, viewer) => {
    if (!canSettle(viewer, debt)) {
      throw new ApiError(403, tr("No puedes marcar pagos de otras personas en esta cuenta.", "You can't mark other people's payments on this account."));
    }
    const [transactions, members] = await Promise.all([loadTransactions(split.userId), tables.accountMembers.all(split.userId)]);
    const { debts } = calculate(split, transactions, membersOf(members, split.id));
    if (!debts.some((d) => d.fromId === debt.fromId && d.toId === debt.toId && d.amountCents === debt.amountCents)) {
      throw new ApiError(409, tr("El balance ha cambiado. Míralo otra vez antes de marcarlo.", "The balance has changed. Check it again before marking it."));
    }
    if (split.settlements.filter((s) => s.date >= split.since).length >= MAX_SETTLEMENTS) {
      throw new ApiError(409, tr("Esta cuenta ya tiene demasiados pagos marcados. Quien la creó puede empezar a contar desde otro día.", "This account already has too many payments marked. Its owner can start counting from another day."));
    }
    const settlement = {
      id: newId(),
      fromId: storedId(debt.fromId),
      toId: storedId(debt.toId),
      amountCents: debt.amountCents,
      date: todayISO(),
      since: split.since,
      createdBy: viewer.member?.id ?? null,
      createdAt: Date.now(),
    };
    return { ...split, settlements: [...split.settlements, settlement] };
  });
}

/** Quita un pago marcado por error: la deuda vuelve al balance. */
export async function undoSettlement(userId: string, id: string, settlementId: string): Promise<void> {
  await withSplit(userId, id, async (split, viewer) => {
    const found = split.settlements.find((s) => s.id === settlementId);
    if (!found) throw new ApiError(404, tr("Ese pago ya no está marcado.", "That payment is no longer marked."));
    if (!canUndo(viewer, found.createdBy ?? OWNER)) {
      throw new ApiError(403, tr("Solo puedes deshacer los pagos que has marcado tú.", "You can only undo payments you marked yourself."));
    }
    return { ...split, settlements: split.settlements.filter((s) => s !== found) };
  });
}

const sinceSchema = z
  .string()
  .refine(isISODate, { error: () => tr("La fecha no es válida.", "That date isn't valid.") })
  .refine((date) => date <= todayISO(), { error: () => tr("Elige hoy o un día anterior.", "Choose today or an earlier day.") });

/**
 * Cambia el día desde el que cuentan los gastos. Solo el titular: cambia lo que debe cada persona. Un pago
 * marcado no puede quedarse contando sin los gastos que saldó: parecería que se ha pagado de más.
 */
export async function setBalanceSince(ownerId: string, accountId: string, input: unknown): Promise<void> {
  const { since } = parseOrThrow(z.object({ since: sinceSchema }), { since: input });
  await withUserLock(ownerId, MOVEMENTS_LOCK_SCOPE, async () => {
    const split = await tables.accountSplits.get(ownerId, accountId);
    if (!split) throw nothingShared();
    if (split.settlements.some((s) => s.date >= since && s.since < since)) {
      const message = tr(
        "Hay pagos marcados que saldan gastos de antes de ese día. Elige un día posterior a esos pagos o deshazlos primero.",
        "Some marked payments cover expenses from before that day. Choose a day after those payments, or undo them first.",
      );
      throw new ApiError(409, message, { since: message });
    }
    await tables.accountSplits.put(ownerId, { ...split, since, updatedAt: Date.now() });
  });
}
