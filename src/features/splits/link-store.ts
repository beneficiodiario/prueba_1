import "server-only";
import { hashToken } from "@/features/accounts/sharing-store";
import { kv, tables, type KVOp } from "@/lib/db";
import type { SplitExpense, SplitLink } from "@/lib/db/schema";

/**
 * Clave de los enlaces públicos de los repartos y su limpieza. Solo depende del almacén: lo usan el
 * servicio (borrar un reparto), `share.ts` y la baja de la persona (`purgeUserData`).
 */

/** Lo que guarda `splitlink:<hash>`: de qué reparto es. */
interface SplitLinkPointer {
  ownerId: string;
  splitId: string;
}

/** 24 bytes al azar en base64url. */
const TOKEN_RE = /^[A-Za-z0-9_-]{32}$/;

const linkKey = (tokenHash: string) => `splitlink:${tokenHash}`;

export const putLinkOp = (split: SplitExpense & { link: SplitLink }): KVOp => ({
  op: "set",
  key: linkKey(split.link.tokenHash),
  value: { ownerId: split.userId, splitId: split.id } satisfies SplitLinkPointer,
  ex: Math.max(1, Math.ceil((split.link.expiresAt - Date.now()) / 1000)),
});

/** Escrituras que dejan sin valor el enlace de un reparto, si lo tiene. */
export const revokeLinkOps = (split: SplitExpense): KVOp[] => (split.link ? [{ op: "del", key: linkKey(split.link.tokenHash) }] : []);

export type LinkedSplit = SplitExpense & { link: SplitLink };

/** El reparto de un enlace, o null si no vale: no existe, ha caducado, se ha anulado o se ha borrado el reparto o la cuenta. */
export async function findLinkedSplit(token: unknown): Promise<LinkedSplit | null> {
  if (typeof token !== "string" || !TOKEN_RE.test(token)) return null;
  const tokenHash = hashToken(token);
  const pointer = await kv.get<SplitLinkPointer>(linkKey(tokenHash));
  if (!pointer) return null;
  const split = await tables.splits.get(pointer.ownerId, pointer.splitId);
  // Manda la fila del reparto: un puntero que se quedara suelto no abre nada.
  const link = split?.link;
  return split && link?.tokenHash === tokenHash && link.expiresAt > Date.now() ? { ...split, link } : null;
}

/** Baja de la persona: suelta los enlaces, que están FUERA de sus claves. */
export async function purgeSplitLinks(userId: string): Promise<void> {
  const ops = (await tables.splits.all(userId)).flatMap(revokeLinkOps);
  if (ops.length > 0) await kv.atomic(ops);
}
