import "server-only";
import { createHash } from "node:crypto";
import { addDays, todayISO } from "@/lib/dates";
import { LockTimeoutError, kv, tables, withUserLock, type KVOp } from "@/lib/db";
import type { AccountInvite, AccountMember, AccountSplit, SharedAccountLink } from "@/lib/db/schema";
import { withShares } from "./shares";

/**
 * Claves y limpieza de las cuentas compartidas. Solo depende del almacén: lo usan `service.ts`
 * (borrar una cuenta), `sharing.ts` y la baja de la persona (`purgeUserData`).
 */

/** Lo que guarda `share:<hash>`: dónde está la invitación. */
export interface InvitePointer {
  ownerId: string;
  inviteId: string;
}

export const hashToken = (token: string): string => createHash("sha256").update(token).digest("hex");
export const inviteKey = (tokenHash: string) => `share:${tokenHash}`;

export const revokeInviteOps = (invite: AccountInvite): KVOp[] => [
  { op: "del", key: inviteKey(invite.tokenHash) },
  tables.accountInvites.deleteOp(invite.userId, invite.id),
];

export const revokeMemberOps = (member: AccountMember): KVOp[] => [
  tables.accountMembers.deleteOp(member.userId, member.id),
  tables.sharedWithMe.deleteOp(member.memberId, member.id),
];

/**
 * Escrituras que apuntan en el reparto de la cuenta los porcentajes de `members` a partir de `from`.
 * Van con las que cambian las filas de las personas, bajo el cerrojo del titular.
 */
export async function shareOps(ownerId: string, accountId: string, members: readonly AccountMember[], from: string): Promise<KVOp[]> {
  const split = await tables.accountSplits.get(ownerId, accountId);
  const shares = Object.fromEntries(members.flatMap((m) => (m.shareBps ? [[m.id, m.shareBps] as const] : [])));
  const periods = withShares(split?.periods ?? [], from, shares);
  // Quitar los porcentajes el mismo día que se pusieron lo deja como si nunca los hubiera habido.
  if (periods.length === 0 && !split?.settlements.length) return split ? [tables.accountSplits.deleteOp(ownerId, accountId)] : [];
  const now = Date.now();
  const row: AccountSplit = {
    id: accountId,
    userId: ownerId,
    since: split?.since ?? from,
    periods,
    settlements: split?.settlements ?? [],
    createdAt: split?.createdAt ?? now,
    updatedAt: now,
  };
  return [tables.accountSplits.putOp(ownerId, row)];
}

/**
 * Escrituras que sacan a una persona de la cuenta. Su porcentaje pasa al titular desde mañana: los
 * gastos de hoy, que ya se habían hecho entre todos, se reparten como estaban.
 */
export async function removeMemberOps(member: AccountMember): Promise<KVOp[]> {
  if (!member.shareBps) return revokeMemberOps(member);
  const rest = (await tables.accountMembers.all(member.userId)).filter((m) => m.accountId === member.accountId && m.id !== member.id);
  return [...revokeMemberOps(member), ...(await shareOps(member.userId, member.accountId, rest, addDays(todayISO(), 1)))];
}

/** La persona sale de una cuenta ajena. Funciona también si el titular ya la borró y solo quedaba el puntero. */
export async function leaveAccount({ id, userId, ownerId }: SharedAccountLink): Promise<void> {
  const member = await tables.accountMembers.get(ownerId, id);
  await kv.atomic([...(member?.memberId === userId ? await removeMemberOps(member) : []), tables.sharedWithMe.deleteOp(userId, id)]);
}

/** Escrituras que dejan de compartir una cuenta: accesos, invitación pendiente y reparto. Bajo el cerrojo del titular. */
export async function revokeAccountOps(ownerId: string, accountId: string): Promise<KVOp[]> {
  const [members, invites] = await Promise.all([tables.accountMembers.all(ownerId), tables.accountInvites.all(ownerId)]);
  return [
    ...members.filter((m) => m.accountId === accountId).flatMap(revokeMemberOps),
    ...invites.filter((i) => i.accountId === accountId).flatMap(revokeInviteOps),
    tables.accountSplits.deleteOp(ownerId, accountId),
  ];
}

/**
 * Baja de la persona: suelta lo que las cuentas compartidas tienen FUERA de sus claves. Los
 * movimientos que apuntó en cuentas ajenas se quedan (son de esas cuentas), sin su nombre.
 */
export async function purgeSharingTraces(userId: string): Promise<void> {
  const [members, invites, joined] = await Promise.all([
    tables.accountMembers.all(userId),
    tables.accountInvites.all(userId),
    tables.sharedWithMe.all(userId),
  ]);
  const ops = [...members.flatMap(revokeMemberOps), ...invites.flatMap(revokeInviteOps)];
  if (ops.length > 0) await kv.atomic(ops);
  for (const link of joined) {
    // Si el titular tiene algo a medias se sale igual: la baja no puede depender de otra persona.
    if (await leaveLocked(link, 2_000)) continue;
    await leaveAccount(link);
    // Eso que estaba a medias podía haber leído ya su fila y volver a escribirla. Se repasa al soltarse el cerrojo.
    await leaveLocked(link, 8_000);
  }
}

/** Sale de la cuenta con el cerrojo del titular. false si sigue ocupado pasado `waitMs`. */
async function leaveLocked(link: SharedAccountLink, waitMs: number): Promise<boolean> {
  try {
    await withUserLock(link.ownerId, "movimientos", () => leaveAccount(link), { waitMs });
    return true;
  } catch (error) {
    if (error instanceof LockTimeoutError) return false;
    throw error;
  }
}
