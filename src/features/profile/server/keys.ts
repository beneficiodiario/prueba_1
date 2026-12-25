import "server-only";
import { AVATAR_KEY, BLOCKED_BY_KEY, BLOCKS_KEY, INVITED_BY_KEY, PROFILE_KEY, REFERRALS_KEY, userKey } from "@/lib/db";

/**
 * Claves del perfil. Por usuario (se borran solas con la cuenta, ver `USER_KEY_NAMES`):
 *   u:<id>:profile    perfil (`StoredProfile`)
 *   u:<id>:avatar     foto de perfil, WebP en base64
 *   u:<id>:refs       hash persona invitada → 0 (aún sin movimientos) | 1 (ya cuenta)
 *   u:<id>:invitedBy  `{ by, at }`: quién le invitó (se escribe una sola vez, con SET NX)
 *   u:<id>:blocks     hash persona bloqueada → `{ handle, at }`
 *   u:<id>:blockedBy  hash persona que le ha bloqueado → 1
 * Globales (las suelta la baja, ver `purgeProfileTraces`):
 *   profile:handle:<dirección>  → id (la dirección pública /u/<dirección>)
 *   profile:ref:<código>        → id (el código de invitación)
 *   stats:avatar:bytes          bytes (base64) de todas las fotos de perfil
 */
export const profileKey = (userId: string) => userKey(userId, PROFILE_KEY);
export const avatarKey = (userId: string) => userKey(userId, AVATAR_KEY);
export const referralsKey = (userId: string) => userKey(userId, REFERRALS_KEY);
export const invitedByKey = (userId: string) => userKey(userId, INVITED_BY_KEY);
export const blocksKey = (userId: string) => userKey(userId, BLOCKS_KEY);
export const blockedByKey = (userId: string) => userKey(userId, BLOCKED_BY_KEY);
export const handleKey = (handle: string) => `profile:handle:${handle}`;
export const referralCodeKey = (code: string) => `profile:ref:${code}`;
export const GLOBAL_AVATAR_BYTES_KEY = "stats:avatar:bytes";

/** Lo que guarda `u:<id>:invitedBy`. */
export interface InvitedBy {
  by: string;
  at: number;
}

/** Valor de cada persona en `u:<id>:refs`. */
export const REFERRAL_PENDING = 0;
export const REFERRAL_ACTIVE = 1;
