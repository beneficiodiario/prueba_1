import "server-only";
import { createHash } from "node:crypto";
import { kv, tables, type KVOp } from "@/lib/db";
import type { AccountInvite, AccountMember } from "@/lib/db/schema";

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

/** Escrituras que dejan de compartir una cuenta: accesos e invitación pendiente. Bajo el cerrojo del titular. */
export async function revokeAccountOps(ownerId: string, accountId: string): Promise<KVOp[]> {
  const [members, invites] = await Promise.all([tables.accountMembers.all(ownerId), tables.accountInvites.all(ownerId)]);
  return [
    ...members.filter((m) => m.accountId === accountId).flatMap(revokeMemberOps),
    ...invites.filter((i) => i.accountId === accountId).flatMap(revokeInviteOps),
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
  const ops = [
    ...members.flatMap(revokeMemberOps),
    ...invites.flatMap(revokeInviteOps),
    ...joined.map((link) => tables.accountMembers.deleteOp(link.ownerId, link.id)),
  ];
  if (ops.length > 0) await kv.atomic(ops);
}
