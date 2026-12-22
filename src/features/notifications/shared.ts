import "server-only";
import { tables } from "@/lib/db";
import type { TransactionKind } from "@/lib/db/schema";
import { routes } from "@/lib/site";
import { joinedMessage, movementMessage } from "./messages";
import { notifyLater, notifyUser } from "./send";

/** Avisos de las cuentas compartidas: a todas las personas de la cuenta menos a quien ha hecho el cambio. */

type Movement = { kind: TransactionKind; merchant: string | null };

const ownerUrl = (accountId: string) => `${routes.accounts}/${accountId}`;
const memberUrl = (shareId: string) => `${routes.sharedAccounts}/${shareId}`;

async function notifyMovement(ownerId: string, accountId: string, actorId: string, movement: Movement): Promise<void> {
  const members = (await tables.accountMembers.all(ownerId)).filter((m) => m.accountId === accountId);
  if (members.length === 0) return;
  const actor = members.find((m) => m.memberId === actorId);
  const [account, link] = await Promise.all([
    tables.accounts.get(ownerId, accountId),
    // El nombre del titular es el que ya ven las personas invitadas.
    actor ? null : tables.sharedWithMe.get(members[0].memberId, members[0].id),
  ]);
  const who = actor?.name ?? link?.ownerName;
  if (!account || !who) return;
  const people = [
    { userId: ownerId, url: ownerUrl(accountId) },
    ...members.map((m) => ({ userId: m.memberId, url: memberUrl(m.id) })),
  ].filter((p) => p.userId !== actorId);
  await Promise.all(people.map((p) => notifyUser(p.userId, "shared", (lang) => movementMessage(who, movement, { name: account.name, url: p.url }, lang))));
}

/** El titular ha apuntado algo en una cuenta suya, que puede estar compartida o no. */
export function notifyOwnMovement(userId: string, tx: Movement & { accountId?: string | null }): void {
  const { accountId } = tx;
  if (accountId) notifyLater(() => notifyMovement(userId, accountId, userId, tx));
}

/** Una persona invitada ha apuntado algo. */
export function notifyMemberMovement(userId: string, shareId: string, tx: Movement): void {
  notifyLater(async () => {
    const link = await tables.sharedWithMe.get(userId, shareId);
    if (link) await notifyMovement(link.ownerId, link.accountId, userId, tx);
  });
}

/** Alguien ha usado el enlace de invitación. `since`: si ya estaba dentro de antes, no es noticia. */
export function notifyJoined(userId: string, shareId: string, since: number): void {
  notifyLater(async () => {
    const link = await tables.sharedWithMe.get(userId, shareId);
    if (!link || link.createdAt < since) return;
    const [member, account] = await Promise.all([tables.accountMembers.get(link.ownerId, shareId), tables.accounts.get(link.ownerId, link.accountId)]);
    if (!member || !account) return;
    await notifyUser(link.ownerId, "shared", (lang) => joinedMessage(member.name, { name: account.name, url: ownerUrl(account.id) }, lang));
  });
}
