import { todayISO, type ISODate } from "@/lib/dates";
import type { AccountMember, AccountPermission, AccountSplit, Transaction } from "@/lib/db/schema";
import { OWNER, groupBalance, takenBps, type Debt, type PersonBalance } from "./shares";

/** El balance de una cuenta con porcentajes, tal y como lo ve cada persona. Puro: sin servidor. */

/** Quién mira o cambia el balance. `member` null = la persona titular. */
export interface Viewer {
  member: Pick<AccountMember, "id"> | null;
  permission: AccountPermission;
}

export const TITULAR: Viewer = { member: null, permission: "manage" };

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
export const canSettle = (viewer: Viewer, { fromId, toId }: Pick<Debt, "fromId" | "toId">) =>
  viewer.permission === "manage" || (viewer.permission === "add" && [fromId, toId].includes(viewerId(viewer)));

export const canUndo = (viewer: Viewer, createdBy: string | null) =>
  viewer.permission === "manage" || (viewer.permission === "add" && createdBy === viewerId(viewer));

export const calculateBalance = (split: AccountSplit, transactions: readonly Transaction[], members: readonly AccountMember[], today: ISODate = todayISO()) =>
  groupBalance(
    split,
    transactions.filter((tx) => tx.accountId === split.id),
    [OWNER, ...members.map((m) => m.id)],
    today,
  );

/** El balance tal y como lo ve cada uno. null si no hay porcentajes ni queda nada de cuando los hubo. */
export function balanceView(
  split: AccountSplit | null,
  transactions: readonly Transaction[],
  members: readonly AccountMember[],
  viewer: Viewer = TITULAR,
  today: ISODate = todayISO(),
): BalanceView | null {
  if (!split) return null;
  const { people, debts, totalCents } = calculateBalance(split, transactions, members, today);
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
