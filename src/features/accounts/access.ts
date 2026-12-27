import "server-only";
import { cache } from "react";
import { tables, withUserLock } from "@/lib/db";
import type { AccountMember, AccountPermission, MoneyAccount, MoneyTransfer, Transaction } from "@/lib/db/schema";
import { ApiError } from "@/server/api";
import { tr } from "@/server/i18n";
import { MOVEMENTS_LOCK_SCOPE, loadTransactions } from "@/server/transactions";
import { computeBalances } from "./calc";
import { permissionOf } from "./permissions";
import { sharesOf, splitCents, type Share } from "./shares";

/**
 * Acceso a una cuenta de otra persona. `findAccess` es la comprobación que hacen todas las lecturas y
 * escrituras de quien se ha unido: exige la fila del titular y de ella salen el permiso y el porcentaje.
 * Lo que devuelve este módulo lleva datos del titular: nunca se envía tal cual al navegador.
 */

export interface SharedAccess {
  ownerId: string;
  ownerName: string;
  member: AccountMember;
  account: MoneyAccount;
  permission: AccountPermission;
  /** Suma su parte en su total. */
  inTotal: boolean;
}

/** Acceso de `userId` a la cuenta compartida `shareId`, o null. Manda la fila del titular. */
export async function findAccess(userId: string, shareId: string): Promise<SharedAccess | null> {
  const link = await tables.sharedWithMe.get(userId, shareId);
  if (!link) return null;
  const member = await tables.accountMembers.get(link.ownerId, link.id);
  if (!member || member.memberId !== userId) return null;
  const account = await tables.accounts.get(link.ownerId, member.accountId);
  if (!account) return null;
  return { ownerId: link.ownerId, ownerName: link.ownerName, member, account, permission: permissionOf(member), inTotal: link.inTotal === true };
}

export const accountGone = () => new ApiError(404, tr("Ya no tienes acceso a esta cuenta.", "You no longer have access to this account."));

/** Escribe en la cuenta con el cerrojo del titular, que es donde se comprueba el acceso. */
export async function writeShared<T>(userId: string, shareId: string, fn: (access: SharedAccess) => Promise<T>): Promise<T> {
  const link = await tables.sharedWithMe.get(userId, shareId);
  if (!link) throw accountGone();
  return withUserLock(link.ownerId, MOVEMENTS_LOCK_SCOPE, async () => {
    const access = await findAccess(userId, shareId);
    if (!access) throw accountGone();
    return fn(access);
  });
}

export interface OwnerData {
  transactions: Transaction[];
  transfers: MoneyTransfer[];
  members: AccountMember[];
}

// ───────────────────────── Lecturas de una página ─────────────────────────
// Con `cache` para que varios bloques de la misma página no repitan órdenes a Redis. Solo para pintar: lo
// que escribe comprueba el acceso con `findAccess` y lee las tablas directamente.

/** Personas con acceso a las cuentas de un titular. */
export const loadMembers = cache((ownerId: string) => tables.accountMembers.all(ownerId));

const readLinks = cache((userId: string) => tables.sharedWithMe.all(userId));
const readAccess = cache(findAccess);

/** Lo que hace falta de un titular para calcular una de sus cuentas. */
export const loadOwnerData = cache(async (ownerId: string): Promise<OwnerData> => {
  const [transactions, transfers, members] = await Promise.all([
    loadTransactions(ownerId),
    tables.transfers.all(ownerId),
    loadMembers(ownerId),
  ]);
  return { transactions, transfers, members };
});

/** Personas de una cuenta por orden de llegada: el mismo para todos, así el reparto sale igual lo mire quien lo mire. */
export const membersOf = (members: readonly AccountMember[], accountId: string): AccountMember[] =>
  members.filter((m) => m.accountId === accountId).sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));

/** Accesos de la persona que siguen valiendo, por orden de llegada. Sin ninguno cuesta una orden. */
export async function listAccess(userId: string, wanted: (link: { inTotal?: boolean }) => boolean = () => true): Promise<SharedAccess[]> {
  const links = (await readLinks(userId)).filter(wanted);
  const access = await Promise.all(links.map((link) => readAccess(userId, link.id)));
  return access.filter((a) => a !== null).sort((a, b) => a.member.createdAt - b.member.createdAt);
}

/** Su parte de una cuenta ajena que ha decidido sumar en su total. `partOn` es una función a propósito: no se puede enviar al navegador. */
export interface JoinedPart {
  /** Id de su acceso. */
  id: string;
  currency: string;
  /** Primer apunte de la cuenta. */
  firstDate: string | null;
  /** Lo que le corresponde del saldo a esa fecha, con el porcentaje de hoy. */
  partOn: (date: string) => number;
}

/** Partes de cuentas ajenas que suman en el total de la persona: las que ha activado y aún tienen porcentaje. */
export async function loadJoinedParts(userId: string): Promise<JoinedPart[]> {
  const access = (await listAccess(userId, (link) => link.inTotal === true)).filter((a) => a.member.shareBps);
  return Promise.all(
    access.map(async ({ ownerId, account, member }): Promise<JoinedPart> => {
      const { transactions, transfers, members } = await loadOwnerData(ownerId);
      const shares = sharesOf(membersOf(members, account.id));
      const linked = transactions.filter((tx) => tx.accountId === account.id);
      const moved = transfers.filter((t) => t.fromAccountId === account.id || t.toAccountId === account.id);
      return {
        id: member.id,
        currency: account.currency,
        firstDate: [...linked, ...moved].reduce<string | null>((first, { date }) => (first === null || date < first ? date : first), null),
        partOn: (date) => partOf(computeBalances([account], linked, moved, date).get(account.id)?.balanceCents ?? 0, shares, member.id),
      };
    }),
  );
}

/** Lo que le toca a alguien de un saldo. Sin porcentajes es todo del titular. */
export function partOf(balanceCents: number, shares: readonly Share[] | null, id: string): number {
  return shares ? (splitCents(balanceCents, shares).get(id) ?? 0) : balanceCents;
}
