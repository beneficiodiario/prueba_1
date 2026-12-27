import "server-only";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { assertCanShareAccount } from "@/features/plans/limits";
import { blockedBetween } from "@/features/profile/server/blocks";
import { deleteReceiptsForTransaction } from "@/features/receipts/server/service";
import { ruleTagIds } from "@/features/rules/server/labels";
import { mergeUserCategories } from "@/features/transactions/queries";
import { toTransactionDTO, type TransactionDTO } from "@/features/transactions/types";
import { isDefaultCategoryId, type Category } from "@/lib/categories";
import { kv, newId, tables, withUserLock } from "@/lib/db";
import type { AccountInvite, AccountPermission, CustomCategory, MoneyAccount, MoneyTransfer, Transaction } from "@/lib/db/schema";
import { todayISO } from "@/lib/dates";
import { ApiError, parseOrThrow } from "@/server/api";
import { tr } from "@/server/i18n";
import {
  MOVEMENTS_LOCK_SCOPE,
  createTransaction,
  deleteTransaction,
  loadTransactions,
  transactionInputSchema,
  updateTransaction,
} from "@/server/transactions";
import { accountGone, findAccess, listAccess, loadMembers, loadOwnerData, membersOf, partOf, writeShared, type OwnerData, type SharedAccess } from "./access";
import { buildLedger, computeBalances, type AccountBalance, type LedgerItem } from "./calc";
import { DEFAULT_PERMISSION, PERMISSIONS, canAdd, canChange, permissionOf } from "./permissions";
import { FULL_SHARE, formatShare, sharesOf, takenBps } from "./shares";
import { balanceView, type BalanceView } from "./sharing-balance";
import { hashToken, inviteKey, leaveAccount, removeMemberOps, revokeInviteOps, shareOps, type InvitePointer } from "./sharing-store";

/**
 * Cuentas compartidas: la única puerta por la que una persona lee o escribe en los datos de otra.
 *
 *  - Todo lo que hace quien se ha unido empieza en `findAccess`, que exige la membresía en los
 *    datos del titular, y se limita a ESA cuenta: un movimiento de otra cuenta del titular se
 *    trata como si no existiera.
 *  - Al escribir, el acceso y el permiso se comprueban dentro del cerrojo del titular: quitar a
 *    alguien, cambiarle el permiso o borrar la cuenta usa el mismo, así que el cambio vale para la
 *    siguiente escritura aunque la otra persona tenga la pantalla abierta de antes.
 *  - Lo que es solo del titular (invitar, quitar, permisos y porcentajes) recibe su id de usuario y
 *    busca en SUS tablas: con el id de una cuenta ajena no encuentra nada.
 *  - Nunca salen de aquí los nombres de las otras cuentas, las categorías propias que la cuenta no
 *    usa, los tickets ni los ids de usuario.
 */

export const MAX_MEMBERS = 5;
export const MAX_JOINED_ACCOUNTS = 20;
export const INVITE_DAYS = 7;
const INVITE_SECONDS = INVITE_DAYS * 24 * 60 * 60;
/** 24 bytes al azar en base64url. */
const TOKEN_RE = /^[A-Za-z0-9_-]{32}$/;

const nameSchema = z
  .string()
  .trim()
  .min(1, { error: () => tr("Escribe tu nombre.", "Enter your name.") })
  .max(40, { error: () => tr("Máximo 40 caracteres.", "40 characters maximum.") });

/** Lo que puede decidir quien se ha unido: ni la cuenta, ni la moneda, ni el ticket. */
const sharedInputSchema = transactionInputSchema.pick({
  kind: true,
  amountCents: true,
  date: true,
  time: true,
  categoryId: true,
  merchant: true,
  note: true,
  paymentMethod: true,
  taxCents: true,
});

const badShare = () => tr("Escribe un porcentaje entre 0,01 y 100.", "Enter a percentage between 0.01 and 100.");

/** Condiciones que pone el titular. Los porcentajes llegan en centésimas de punto; null = sin porcentaje. */
const termsSchema = z.object({
  permission: z.enum(
    PERMISSIONS.map((p) => p.id),
    { error: () => tr("Elige un permiso.", "Choose a permission.") },
  ),
  shareBps: z.number({ error: badShare }).int({ error: badShare }).min(1, { error: badShare }).max(FULL_SHARE, { error: badShare }).nullable(),
});

export interface Terms {
  permission: AccountPermission;
  shareBps: number | null;
}

/** Condiciones guardadas en una persona o en una invitación. */
const termsOf = (row: { permission?: AccountPermission; shareBps?: number | null }): Terms => ({
  permission: permissionOf(row),
  shareBps: row.shareBps ?? null,
});

/** Entre todas las personas no se pasa del 100 %. `others`: las demás, incluida la invitación pendiente. */
function assertShareFits(shareBps: number | null, others: readonly { shareBps?: number | null }[]): void {
  const free = FULL_SHARE - takenBps(others);
  if (shareBps === null || shareBps <= free) return;
  const [es, en] = [formatShare(free, "es-ES"), formatShare(free, "en-GB")];
  const message =
    free > 0
      ? tr(`Entre todos pasáis del 100 %. Queda libre un ${es}.`, `That goes over 100% in total. You have ${en} left.`)
      : tr("Ya está repartido el 100 %. Baja antes el de otra persona.", "100% is already shared out. Lower someone else's first.");
  throw new ApiError(400, message, { shareBps: message });
}

const notAllowed = (es: string, en: string) => new ApiError(403, tr(es, en));
const txGone = () => new ApiError(404, tr("No encontramos ese movimiento.", "We couldn't find that transaction."));
const inviteGone = () =>
  new ApiError(404, tr("Este enlace ya no vale. Pide uno nuevo a quien te invitó.", "This link is no longer valid. Ask the person who invited you for a new one."));

// ───────────────────────── Titular: invitar y gestionar ─────────────────────────

export interface AccountSharing {
  members: ({ id: string; name: string; createdAt: number } & Terms)[];
  /** Enlace pendiente de usar, si lo hay, con lo que ofrece. */
  invite: ({ expiresAt: number } & Terms) | null;
}

const isLive = (invite: AccountInvite) => invite.expiresAt > Date.now();

/** Con quién está compartida cada cuenta de la persona (las que no, no aparecen). */
export async function loadSharing(ownerId: string): Promise<Map<string, AccountSharing>> {
  const [members, invites] = await Promise.all([loadMembers(ownerId), tables.accountInvites.all(ownerId)]);
  const out = new Map<string, AccountSharing>();
  const entry = (accountId: string) => {
    const found = out.get(accountId) ?? { members: [], invite: null };
    out.set(accountId, found);
    return found;
  };
  for (const accountId of new Set(members.map((m) => m.accountId))) {
    entry(accountId).members = membersOf(members, accountId).map((m) => ({ id: m.id, name: m.name, createdAt: m.createdAt, ...termsOf(m) }));
  }
  for (const invite of invites.filter(isLive)) entry(invite.accountId).invite = { expiresAt: invite.expiresAt, ...termsOf(invite) };
  return out;
}

/** Crea el enlace de una cuenta propia con lo que ofrece. Solo hay uno a la vez: el anterior deja de valer. */
export async function createInvite(
  ownerId: string,
  ownerName: string,
  accountId: string,
  termsInput: unknown = { permission: DEFAULT_PERMISSION, shareBps: null },
): Promise<{ token: string; expiresAt: number }> {
  const terms = parseOrThrow(termsSchema, termsInput);
  return withUserLock(ownerId, MOVEMENTS_LOCK_SCOPE, async () => {
    const [account, members, invites] = await Promise.all([
      tables.accounts.get(ownerId, accountId),
      tables.accountMembers.all(ownerId),
      tables.accountInvites.all(ownerId),
    ]);
    if (!account) throw new ApiError(404, tr("Esa cuenta ya no existe.", "That account no longer exists."));
    const people = members.filter((m) => m.accountId === accountId);
    if (people.length >= MAX_MEMBERS) {
      throw new ApiError(409, tr(`Puedes compartir una cuenta con ${MAX_MEMBERS} personas como mucho.`, `You can share an account with up to ${MAX_MEMBERS} people.`));
    }
    await assertCanShareAccount(ownerId, accountId, new Set([...members, ...invites.filter(isLive)].map((x) => x.accountId)));
    assertShareFits(terms.shareBps, people);
    const token = randomBytes(24).toString("base64url");
    const now = Date.now();
    const invite: AccountInvite = {
      id: newId(),
      userId: ownerId,
      accountId,
      tokenHash: hashToken(token),
      ownerName: ownerName.trim().slice(0, 40),
      ...terms,
      createdAt: now,
      expiresAt: now + INVITE_SECONDS * 1000,
    };
    const pointer: InvitePointer = { ownerId, inviteId: invite.id };
    await kv.atomic([
      ...invites.filter((i) => i.accountId === accountId || !isLive(i)).flatMap(revokeInviteOps),
      tables.accountInvites.putOp(ownerId, invite),
      { op: "set", key: inviteKey(invite.tokenHash), value: pointer, ex: INVITE_SECONDS },
    ]);
    return { token, expiresAt: invite.expiresAt };
  });
}

export async function revokeInvite(ownerId: string, accountId: string): Promise<void> {
  await withUserLock(ownerId, MOVEMENTS_LOCK_SCOPE, async () => {
    const ops = (await tables.accountInvites.all(ownerId)).filter((i) => i.accountId === accountId).flatMap(revokeInviteOps);
    if (ops.length > 0) await kv.atomic(ops);
  });
}

/** Quita el acceso a una persona. Lo que apuntó se queda en la cuenta. */
export async function removeMember(ownerId: string, memberId: string): Promise<void> {
  await withUserLock(ownerId, MOVEMENTS_LOCK_SCOPE, async () => {
    const member = await tables.accountMembers.get(ownerId, memberId);
    if (!member) throw new ApiError(404, tr("Esa persona ya no está en la cuenta.", "That person is no longer on the account."));
    await kv.atomic(await removeMemberOps(member));
  });
}

/** Cambia el permiso y el porcentaje de una persona. Vale desde ya, también para lo que tenga abierto. */
export async function updateMember(ownerId: string, memberId: string, termsInput: unknown): Promise<void> {
  const terms = parseOrThrow(termsSchema, termsInput);
  await withUserLock(ownerId, MOVEMENTS_LOCK_SCOPE, async () => {
    const [members, invites] = await Promise.all([tables.accountMembers.all(ownerId), tables.accountInvites.all(ownerId)]);
    const member = members.find((m) => m.id === memberId);
    if (!member) throw new ApiError(404, tr("Esa persona ya no está en la cuenta.", "That person is no longer on the account."));
    const { accountId } = member;
    const others = members.filter((m) => m.accountId === accountId && m.id !== memberId);
    // La invitación pendiente ya ha ofrecido su parte: no se le puede quitar por debajo.
    assertShareFits(terms.shareBps, [...others, ...invites.filter((i) => i.accountId === accountId && isLive(i))]);
    const next = { ...member, ...terms };
    const changed = terms.shareBps !== (member.shareBps ?? null);
    await kv.atomic([
      tables.accountMembers.putOp(ownerId, next),
      ...(changed ? await shareOps(ownerId, accountId, membersOf([...others, next], accountId), todayISO()) : []),
    ]);
  });
}

// ───────────────────────── Invitación: ver y aceptar ─────────────────────────

async function findInvite(token: unknown): Promise<{ invite: AccountInvite; account: MoneyAccount } | null> {
  if (typeof token !== "string" || !TOKEN_RE.test(token)) return null;
  const tokenHash = hashToken(token);
  const pointer = await kv.get<InvitePointer>(inviteKey(tokenHash));
  if (!pointer) return null;
  const invite = await tables.accountInvites.get(pointer.ownerId, pointer.inviteId);
  if (!invite || invite.tokenHash !== tokenHash || !isLive(invite)) return null;
  const account = await tables.accounts.get(pointer.ownerId, invite.accountId);
  return account ? { invite, account } : null;
}

const findMembership = async (ownerId: string, accountId: string, userId: string) =>
  (await tables.accountMembers.all(ownerId)).find((m) => m.accountId === accountId && m.memberId === userId);

export interface InvitePreview extends Terms {
  ownerName: string;
  account: Pick<MoneyAccount, "name" | "kind" | "color">;
  /** La ha abierto quien la creó. */
  isOwner: boolean;
  /** Ya está dentro: id con el que se abre la cuenta. */
  joinedId: string | null;
}

/** Qué hay detrás de un enlace, sin gastarlo. null si no vale. */
export async function previewInvite(token: unknown, userId: string | null): Promise<InvitePreview | null> {
  const found = await findInvite(token);
  if (!found) return null;
  const { invite, account } = found;
  if (userId && (await blockedBetween(userId, invite.userId))) return null;
  const membership = userId ? await findMembership(invite.userId, account.id, userId) : undefined;
  return {
    ownerName: invite.ownerName,
    account: { name: account.name, kind: account.kind, color: account.color },
    isOwner: invite.userId === userId,
    joinedId: membership?.id ?? null,
    ...termsOf(invite),
  };
}

/** Gasta el enlace y da acceso. Devuelve el id con el que la persona abre la cuenta. */
export async function acceptInvite(userId: string, token: unknown, nameInput: unknown): Promise<string> {
  const { name } = parseOrThrow(z.object({ name: nameSchema }), { name: nameInput });
  const pending = await findInvite(token);
  if (!pending) throw inviteGone();
  const ownerId = pending.invite.userId;
  if (ownerId === userId) throw new ApiError(400, tr("Esta cuenta ya es tuya: envía el enlace a la otra persona.", "This account is already yours: send the link to the other person."));
  // El mismo mensaje que un enlace gastado: no se dice que hay un bloqueo.
  if (await blockedBetween(userId, ownerId)) throw inviteGone();
  if ((await tables.sharedWithMe.count(userId)) >= MAX_JOINED_ACCOUNTS) {
    throw new ApiError(409, tr(`Puedes unirte a ${MAX_JOINED_ACCOUNTS} cuentas como mucho.`, `You can join up to ${MAX_JOINED_ACCOUNTS} accounts.`));
  }
  return withUserLock(ownerId, MOVEMENTS_LOCK_SCOPE, async () => {
    // Otra vez, ya con el cerrojo: puede haberse usado, anulado o borrado la cuenta entretanto.
    const found = await findInvite(token);
    if (!found) throw inviteGone();
    const { invite, account } = found;
    const members = membersOf(await tables.accountMembers.all(ownerId), account.id);
    const already = members.find((m) => m.memberId === userId);
    if (already) return already.id;
    if (members.length >= MAX_MEMBERS) throw new ApiError(409, tr("Esta cuenta ya no admite a más personas.", "This account can't take any more people."));
    // El porcentaje quedó reservado al crear el enlace; si aun así no cabe, no se da de menos en silencio.
    assertShareFits(invite.shareBps ?? null, members);
    const id = newId();
    const createdAt = Date.now();
    const member = { id, userId: ownerId, accountId: account.id, memberId: userId, name, ...termsOf(invite), createdAt };
    await kv.atomic([
      ...revokeInviteOps(invite),
      tables.accountMembers.putOp(ownerId, member),
      tables.sharedWithMe.putOp(userId, { id, userId, ownerId, accountId: account.id, ownerName: invite.ownerName, createdAt }),
      ...(member.shareBps ? await shareOps(ownerId, account.id, [...members, member], todayISO()) : []),
    ]);
    return id;
  });
}

// ───────────────────────── Persona invitada ─────────────────────────

export interface SharedAccountSummary extends AccountBalance {
  id: string;
  name: string;
  kind: MoneyAccount["kind"];
  color: string;
  currency: string;
  ownerName: string;
  permission: AccountPermission;
  /** Su porcentaje; null si no tiene. */
  shareBps: number | null;
  /** Lo que le toca del saldo de hoy; null si no tiene porcentaje. */
  partCents: number | null;
  /** Suma esa parte en su total. */
  inTotal: boolean;
}

function summaryOf(
  { member, account, ownerName, permission, inTotal }: SharedAccess,
  { transactions, transfers, members }: OwnerData,
): SharedAccountSummary {
  const balance = computeBalances([account], transactions, transfers, todayISO()).get(account.id) ?? { balanceCents: account.openingCents, upcomingCents: 0 };
  const shareBps = member.shareBps || null;
  return {
    id: member.id,
    name: account.name,
    kind: account.kind,
    color: account.color,
    currency: account.currency,
    ownerName,
    ...balance,
    permission,
    shareBps,
    partCents: shareBps && partOf(balance.balanceCents, sharesOf(membersOf(members, account.id)), member.id),
    inTotal: inTotal && shareBps !== null,
  };
}

/** Cuentas ajenas a las que la persona se ha unido, con su saldo. Sin ninguna cuesta una orden. */
export async function listSharedAccounts(userId: string): Promise<SharedAccountSummary[]> {
  const access = await listAccess(userId);
  // Varias cuentas del mismo titular: sus movimientos se leen una sola vez.
  const owners = [...new Set(access.map((a) => a.ownerId))];
  const data = new Map(await Promise.all(owners.map(async (id) => [id, await loadOwnerData(id)] as const)));
  return access.flatMap((a) => {
    const owner = data.get(a.ownerId);
    return owner ? [summaryOf(a, owner)] : [];
  });
}

/** Predefinidas y, de las propias del titular, solo las que ya usa la cuenta: las demás son cosa suya. */
function visibleCategories(custom: readonly CustomCategory[], transactions: readonly Transaction[], accountId: string): Category[] {
  const used = new Set(transactions.filter((tx) => tx.accountId === accountId).map((tx) => tx.categoryId));
  return mergeUserCategories(custom.filter((c) => used.has(c.id)));
}

/** Movimiento tal y como lo ve quien se ha unido: sin ticket, sin ids internos de la cuenta y sin las etiquetas del titular. */
const toSharedDTO = (tx: Transaction): TransactionDTO => ({ ...toTransactionDTO(tx), receiptId: null, accountId: null, tagIds: [] });

export interface SharedAccountDetail {
  account: SharedAccountSummary;
  ledger: LedgerItem<TransactionDTO, Pick<MoneyTransfer, "id">>[];
  categories: Category[];
  /** Personas unidas, incluida quien mira (`account.id`). El titular va aparte (`account.ownerName`). */
  members: { id: string; name: string; shareBps: number | null }[];
  /** Quién ha pagado de más y de menos; null si la cuenta no se ha repartido nunca. */
  balance: BalanceView | null;
}

export async function getSharedAccount(userId: string, shareId: string): Promise<SharedAccountDetail | null> {
  const access = await findAccess(userId, shareId);
  if (!access) return null;
  const { ownerId, account } = access;
  const [data, custom, split] = await Promise.all([
    loadOwnerData(ownerId),
    tables.categories.all(ownerId),
    tables.accountSplits.get(ownerId, account.id),
  ]);
  const { transactions, transfers } = data;
  const members = membersOf(data.members, account.id);
  return {
    account: summaryOf(access, data),
    ledger: buildLedger(account, transactions, transfers).map((item) =>
      item.type === "transaction"
        ? { ...item, transaction: toSharedDTO(item.transaction) }
        : // Ni la otra cuenta ni la nota: de un traspaso solo se ve lo que entra o sale de esta.
          { ...item, transfer: { id: item.transfer.id } },
    ),
    categories: visibleCategories(custom, transactions, account.id),
    members: members.map(({ id, name, shareBps }) => ({ id, name, shareBps: shareBps ?? null })),
    balance: balanceView(split, transactions, members, access),
  };
}

type SharedInput = z.output<typeof sharedInputSchema>;

async function assertVisibleCategory({ ownerId, account }: SharedAccess, { categoryId, kind }: SharedInput): Promise<void> {
  // Con una predefinida no hace falta leer nada del titular.
  const [custom, transactions] = isDefaultCategoryId(categoryId)
    ? [[], []]
    : await Promise.all([tables.categories.all(ownerId), loadTransactions(ownerId)]);
  if (visibleCategories(custom, transactions, account.id).some((c) => c.id === categoryId && c.kind === kind)) return;
  const message = tr("Esa categoría no existe. Elige otra.", "That category doesn't exist. Choose another one.");
  throw new ApiError(400, message, { categoryId: message });
}

/**
 * El movimiento, solo si es de esta cuenta y su permiso le deja cambiarlo. Cualquier otro del titular no
 * existe para quien pregunta: el permiso se mira después, para no decir cuáles hay.
 */
async function assertCanChange({ ownerId, account, member, permission }: SharedAccess, id: string): Promise<void> {
  const tx = await tables.transactions.get(ownerId, id);
  if (!tx || tx.accountId !== account.id) throw txGone();
  if (canChange(permission, member.id, tx.createdBy)) return;
  throw canAdd(permission)
    ? notAllowed("Solo puedes cambiar lo que has apuntado tú.", "You can only change what you added yourself.")
    : notAllowed("En esta cuenta solo puedes ver.", "You can only view this account.");
}

export async function createSharedTransaction(userId: string, shareId: string, input: unknown): Promise<TransactionDTO> {
  const data = parseOrThrow(sharedInputSchema, input);
  return writeShared(userId, shareId, async (access) => {
    const { ownerId, account, member, permission } = access;
    if (!canAdd(permission)) throw notAllowed("En esta cuenta solo puedes ver.", "You can only view this account.");
    await assertVisibleCategory(access, data);
    const draft = { ...data, currency: account.currency, accountId: account.id };
    // Las reglas del titular solo le ponen sus etiquetas: categoría y comercio son los que ha escrito quien lo apunta.
    const tagIds = await ruleTagIds(ownerId, draft);
    return toSharedDTO(await createTransaction(ownerId, { ...draft, tagIds }, { createdBy: member.id }));
  });
}

export async function updateSharedTransaction(userId: string, shareId: string, id: string, input: unknown): Promise<TransactionDTO> {
  const data = parseOrThrow(sharedInputSchema, input);
  return writeShared(userId, shareId, async (access) => {
    await assertCanChange(access, id);
    await assertVisibleCategory(access, data);
    return toSharedDTO(await updateTransaction(access.ownerId, id, data));
  });
}

export async function deleteSharedTransaction(userId: string, shareId: string, id: string): Promise<void> {
  const ownerId = await writeShared(userId, shareId, async (access) => {
    await assertCanChange(access, id);
    await deleteTransaction(access.ownerId, id);
    return access.ownerId;
  });
  // Ya sin el cerrojo: las fotos tienen el suyo. El ticket se va con su gasto, como cuando lo borra el titular.
  await deleteReceiptsForTransaction(ownerId, id);
}

export interface AccountPeople {
  accountName: string;
  ownerId: string;
  members: { name: string; userId: string }[];
}

/**
 * Quién está en una cuenta compartida, para denunciar a alguien de ella. `id` es el de la cuenta para
 * su titular y el de su acceso para quien se ha unido. null si no la comparte. Lleva ids de usuario:
 * solo para quien modera, nunca para el navegador.
 */
export async function peopleInAccount(userId: string, id: string): Promise<AccountPeople | null> {
  const own = await tables.accounts.get(userId, id);
  const access = own ? null : await findAccess(userId, id);
  const account = own ?? access?.account;
  if (!account) return null;
  const ownerId = access?.ownerId ?? userId;
  const members = (await tables.accountMembers.all(ownerId)).filter((m) => m.accountId === account.id);
  if (members.length === 0) return null;
  return { accountName: account.name, ownerId, members: members.map((m) => ({ name: m.name, userId: m.memberId })) };
}

/** Sale de la cuenta. Con el cerrojo del titular: su porcentaje deja de contar en el reparto. */
export async function leaveSharedAccount(userId: string, shareId: string): Promise<void> {
  const link = await tables.sharedWithMe.get(userId, shareId);
  if (!link) throw accountGone();
  await withUserLock(link.ownerId, MOVEMENTS_LOCK_SCOPE, () => leaveAccount(link));
}

/** Suma, o deja de sumar, su parte de una cuenta ajena en su total. Solo cambia algo suyo. */
export async function setInTotal(userId: string, shareId: string, inTotal: boolean): Promise<void> {
  const access = await findAccess(userId, shareId);
  if (!access) throw accountGone();
  if (inTotal && !access.member.shareBps) {
    throw new ApiError(409, tr("No tienes un porcentaje en esta cuenta: no hay nada que sumar.", "You don't have a percentage of this account, so there's nothing to add."));
  }
  if (!(await tables.sharedWithMe.update(userId, shareId, { inTotal }))) throw accountGone();
}
