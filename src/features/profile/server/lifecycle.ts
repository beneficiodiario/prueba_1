import "server-only";
import { kv, type KVOp } from "@/lib/db";
import { DEFAULT_FRAME } from "../catalog";
import { parseShareSettings, type ShareSettings } from "../share";
import { listBlocks, purgeBlockOps } from "./blocks";
import {
  avatarKey,
  GLOBAL_AVATAR_BYTES_KEY,
  handleKey,
  invitedByKey,
  profileKey,
  referralCodeKey,
  referralsKey,
  REFERRAL_ACTIVE,
  type InvitedBy,
} from "./keys";
import { forgetPublic } from "./public-cache";
import { parseStoredProfile } from "./store";

/**
 * Baja de la cuenta: suelta lo que el perfil tiene FUERA de `u:<id>:*` (las claves propias
 * las borra `purgeUserData` con el resto). La llama `purgeUserData` con todos los cerrojos
 * del usuario ya ocupados, así que nadie puede cambiar el perfil a la vez.
 *  - dirección pública y código de invitación (solo si siguen siendo suyos);
 *  - su entrada en el hash de quien le invitó (deja de contar);
 *  - la marca "invitado por" de las personas a las que invitó;
 *  - sus bloqueos, en los dos sentidos;
 *  - los bytes de su foto en el contador global.
 * Coste: 4 lecturas + 2 borrados condicionados + 1 operación atómica. Repetirla es inofensivo:
 * la foto se borra, su tamaño guardado se pone a 0 y el contador se descuenta en la MISMA
 * operación atómica, así que si la baja falla después y se repite, no se descuenta dos veces.
 *
 * El orden importa: el código de invitación se suelta ANTES de leer a quién invitó. Una
 * invitación que se aplica a la vez comprueba después de escribir que el código sigue siendo
 * de esta cuenta (`applyReferral`): o la lectura de aquí ya la ve, o allí se deshace.
 */
export async function purgeProfileTraces(userId: string): Promise<void> {
  const [rawProfile, invited] = await kv.mget<unknown>([profileKey(userId), invitedByKey(userId)]);
  const profile = parseStoredProfile(rawProfile);
  const invitedBy = invited as InvitedBy | null;
  forgetPublic(profile);
  if (profile?.handle) await kv.compareAndDelete(handleKey(profile.handle), userId);
  if (profile?.referralCode) await kv.compareAndDelete(referralCodeKey(profile.referralCode), userId);
  // Otra vez: una visita entre medias ha podido volver a guardar el perfil en memoria.
  forgetPublic(profile);
  const invitees = await kv.hkeys(referralsKey(userId));
  const ops: KVOp[] = await purgeBlockOps(userId);
  if (invitedBy && typeof invitedBy.by === "string" && invitedBy.by !== userId) {
    ops.push({ op: "hdel", key: referralsKey(invitedBy.by), field: userId });
  }
  for (const invitee of invitees) {
    if (invitee !== userId) ops.push({ op: "del", key: invitedByKey(invitee) });
  }
  if (profile && profile.avatarBytes > 0) {
    // Todo junto: si esto se aplica, un reintento ya ve avatarBytes = 0 y no vuelve a descontar.
    ops.push(
      { op: "del", key: avatarKey(userId) },
      { op: "set", key: profileKey(userId), value: { ...profile, avatarVersion: null, avatarBytes: 0, updatedAt: Date.now() } },
      { op: "incrby", key: GLOBAL_AVATAR_BYTES_KEY, by: -profile.avatarBytes },
    );
  }
  if (ops.length > 0) await kv.atomic(ops);
  if (profile && profile.avatarBytes > 0) await kv.incrby(GLOBAL_AVATAR_BYTES_KEY, 0, { min: 0 });
}

/** Perfil para la exportación de datos (RGPD). De otras personas, solo cuántas y la dirección pública de las que ha bloqueado. */
export interface ProfileExport {
  displayName: string | null;
  handle: string | null;
  isPublic: boolean;
  frameId: string;
  unlockedFrames: string[];
  hasAvatar: boolean;
  avatarVersion: number | null;
  referralCode: string | null;
  memberSince: string | null;
  /** Entró con el código de invitación de otra persona (no se dice de quién). */
  joinedWithInvitation: boolean;
  /** Personas que entraron con tu código: cuántas ya cuentan y cuántas en total. */
  referrals: { counted: number; total: number };
  /** A quién ha bloqueado. */
  blocked: { handle: string; at: number }[];
  createdAt: number | null;
  updatedAt: number | null;
  /** Qué datos enseña en su perfil público (mientras lo sea). */
  share: ShareSettings;
}

/** Tres órdenes (MGET perfil + invitación, HVALS invitaciones, HGETALL bloqueos). null si no hay nada de eso. */
export async function exportProfile(userId: string): Promise<ProfileExport | null> {
  const [[rawProfile, invited], referrals, blocks] = await Promise.all([
    kv.mget<unknown>([profileKey(userId), invitedByKey(userId)]),
    kv.hvals<number>(referralsKey(userId)),
    listBlocks(userId),
  ]);
  const profile = parseStoredProfile(rawProfile);
  if (!profile && !invited && referrals.length === 0 && blocks.length === 0) return null;
  return {
    displayName: profile?.displayName ?? null,
    handle: profile?.handle ?? null,
    isPublic: profile?.isPublic ?? false,
    frameId: profile?.frameId ?? DEFAULT_FRAME,
    unlockedFrames: profile?.unlocked ?? [],
    hasAvatar: profile?.avatarVersion != null,
    avatarVersion: profile?.avatarVersion ?? null,
    referralCode: profile?.referralCode ?? null,
    memberSince: profile?.memberSince ?? null,
    joinedWithInvitation: Boolean(invited),
    referrals: { counted: referrals.filter((v) => Number(v) === REFERRAL_ACTIVE).length, total: referrals.length },
    blocked: blocks.map(({ handle, at }) => ({ handle, at })),
    createdAt: profile?.createdAt || null,
    updatedAt: profile?.updatedAt || null,
    share: profile?.share ?? parseShareSettings(null),
  };
}
