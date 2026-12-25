import "server-only";
import { createHash } from "node:crypto";
import { cache } from "react";
import { kv, type KVOp } from "@/lib/db";
import { ApiError } from "@/server/api";
import { tr } from "@/server/i18n";
import type { BlockedProfile } from "../types";
import { blockedByKey, blocksKey } from "./keys";
import { getPublicShare } from "./service";
import { readProfile, withProfileLock } from "./store";

/**
 * Bloqueos entre personas. Con un bloqueo, en cualquiera de los dos sentidos, ninguna ve los datos
 * de la otra con su cuenta ni puede unirse a sus cuentas compartidas. No cambia las que ya compartan.
 *
 * Manda la lista de quien bloquea (`blocks`). La inversa (`blockedBy`) solo sirve para borrar el
 * rastro cuando la persona bloqueada elimina su cuenta.
 */

export const MAX_BLOCKS = 200;

/** Lo que guarda cada persona en `u:<id>:blocks`. La dirección es la que tenía al bloquearla. */
interface StoredBlock {
  handle: string;
  at: number;
}

export interface BlockState {
  /** La ha bloqueado quien mira: clave para desbloquearla. */
  key: string | null;
  /** Ha bloqueado a quien mira. */
  blocksViewer: boolean;
}

/** Identifica un bloqueo en el navegador: el id de la otra persona no sale del servidor. */
const publicKey = (viewerId: string, otherId: string) => createHash("sha256").update(`${viewerId}:${otherId}`).digest("hex").slice(0, 16);

/** Dos órdenes, una sola vez por petición. */
export const blockState = cache(async (viewerId: string, otherId: string): Promise<BlockState> => {
  if (viewerId === otherId) return { key: null, blocksViewer: false };
  const [mine, theirs] = await Promise.all([kv.hget(blocksKey(viewerId), otherId), kv.hget(blocksKey(otherId), viewerId)]);
  return { key: mine ? publicKey(viewerId, otherId) : null, blocksViewer: Boolean(theirs) };
});

/** ¿Hay un bloqueo entre las dos, en cualquier sentido? */
export async function blockedBetween(a: string, b: string): Promise<boolean> {
  const state = await blockState(a, b);
  return state.key !== null || state.blocksViewer;
}

/** Bloquea al titular de un perfil público. */
export async function blockProfile(viewerId: string, handle: string): Promise<void> {
  const gone = () => new ApiError(404, tr("Ese perfil ya no es público.", "That profile is no longer public."));
  const ownerId = (await getPublicShare(handle))?.ownerId;
  if (!ownerId) throw gone();
  if (ownerId === viewerId) throw new ApiError(400, tr("No puedes bloquearte.", "You can’t block yourself."));
  // Con su cerrojo: si está eliminando la cuenta, no se le escribe nada después de borrarla.
  await withProfileLock(ownerId, async () => {
    const current = await readProfile(ownerId);
    if (!current?.handle) throw gone();
    if ((await kv.hlen(blocksKey(viewerId))) >= MAX_BLOCKS) {
      throw new ApiError(409, tr(`Puedes bloquear a ${MAX_BLOCKS} personas como mucho.`, `You can block up to ${MAX_BLOCKS} people.`));
    }
    await kv.atomic([
      { op: "hset", key: blocksKey(viewerId), field: ownerId, value: { handle: current.handle, at: Date.now() } satisfies StoredBlock },
      { op: "hset", key: blockedByKey(ownerId), field: viewerId, value: 1 },
    ]);
  });
}

/** Deshace un bloqueo. Si ya no existe, no hace nada. */
export async function unblockProfile(viewerId: string, key: string): Promise<void> {
  const otherId = (await kv.hkeys(blocksKey(viewerId))).find((id) => publicKey(viewerId, id) === key);
  if (!otherId) return;
  await kv.atomic([
    { op: "hdel", key: blocksKey(viewerId), field: otherId },
    { op: "hdel", key: blockedByKey(otherId), field: viewerId },
  ]);
}

/** A quién ha bloqueado, empezando por lo último. Una orden. */
export async function listBlocks(viewerId: string): Promise<BlockedProfile[]> {
  const stored = await kv.hgetall<StoredBlock>(blocksKey(viewerId));
  return Object.entries(stored)
    .map(([otherId, block]) => ({ key: publicKey(viewerId, otherId), handle: block.handle, at: block.at }))
    .sort((a, b) => b.at - a.at);
}

/** Baja de la cuenta: su rastro en las listas de las demás personas. */
export async function purgeBlockOps(userId: string): Promise<KVOp[]> {
  const [blocked, blockedBy] = await Promise.all([kv.hkeys(blocksKey(userId)), kv.hkeys(blockedByKey(userId))]);
  return [
    ...blocked.map((id): KVOp => ({ op: "hdel", key: blockedByKey(id), field: userId })),
    ...blockedBy.map((id): KVOp => ({ op: "hdel", key: blocksKey(id), field: userId })),
  ];
}
