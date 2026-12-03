import "server-only";
import { kv, tables } from "@/lib/db";
import { REFERRAL_CODE_RE } from "../types";
import { activateReferral } from "./activation";
import { invitedByKey, referralCodeKey, referralsKey, REFERRAL_ACTIVE, REFERRAL_PENDING, type InvitedBy } from "./keys";
import { referrerCache } from "./public-cache";
import { readAccountCreatedAt, readProfile } from "./store";

/** Una invitación solo vale para cuentas creadas hace menos de esto. */
export const REFERRAL_MAX_ACCOUNT_AGE_MS = 24 * 60 * 60 * 1000;

export function normalizeReferralCode(code: unknown): string | null {
  if (typeof code !== "string") return null;
  const value = code.trim().toLowerCase();
  return REFERRAL_CODE_RE.test(value) ? value : null;
}

/** Dueño de un código (una orden; ninguna si el código no tiene el formato). */
export async function referralCodeOwner(code: unknown): Promise<string | null> {
  const normalized = normalizeReferralCode(code);
  if (!normalized) return null;
  const owner = await kv.get<string>(referralCodeKey(normalized));
  return typeof owner === "string" && owner ? owner : null;
}

/**
 * Para la página de invitación (sin sesión). Da el nombre SOLO si quien invita tiene ahora mismo
 * su perfil público (y no retirado por moderación); si no, null y la página habla de forma
 * genérica. null del todo si el código no existe. Dos órdenes como mucho, con caché en memoria
 * de 45 s (también para códigos que no existen).
 */
export async function findReferrer(code: string): Promise<{ displayName: string | null } | null> {
  const normalized = normalizeReferralCode(code);
  if (!normalized) return null;
  const cached = referrerCache.get(normalized);
  if (cached !== undefined) return cached;
  const owner = await referralCodeOwner(normalized);
  let value: { displayName: string | null } | null = null;
  if (owner) {
    const profile = await readProfile(owner);
    if (profile) value = { displayName: profile.isPublic && !profile.moderated ? profile.displayName : null };
  }
  referrerCache.set(normalized, value);
  return value;
}

/**
 * Aplica una invitación justo después de entrar o crear la cuenta. Reglas:
 *  - el código existe y no es el propio;
 *  - la cuenta se creó hace menos de 24 h;
 *  - una sola vez por cuenta (SET NX de `u:<id>:invitedBy`);
 *  - quien invita solo guarda QUE alguien entró con su código (para contarlo y para limpiarlo
 *    al borrar cualquiera de las dos cuentas); nunca ve quién.
 * Cuenta para quien invita cuando la persona invitada apunta su primer movimiento; si ya tenía
 * alguno al aplicarla, cuenta en el momento. Cualquier regla incumplida → `{ applied: false }`.
 * El orden importa: `invitedBy` y la entrada de quien invita se escriben ANTES de mirar si hay
 * movimientos; así, si el primer movimiento llega a la vez, uno de los dos la marca.
 *
 * Carrera con la baja de quien invita: después de escribir su entrada se comprueba que el código
 * SIGUE siendo suyo. La baja suelta el código ANTES de leer a quién invitó (`purgeProfileTraces`),
 * así que: o el código sigue siendo suyo y la baja verá la entrada y limpiará el `invitedBy` de
 * esta persona, o ya no lo es y aquí se deshace todo (sin dejar claves de la cuenta borrada y
 * sin impedir que use otro código).
 */
export async function applyReferral(userId: string, code: string): Promise<{ applied: boolean }> {
  const referrerId = await referralCodeOwner(code);
  if (!referrerId || referrerId === userId) return { applied: false };
  const createdAt = await readAccountCreatedAt(userId);
  if (!createdAt || Date.now() - createdAt > REFERRAL_MAX_ACCOUNT_AGE_MS) return { applied: false };
  const invited: InvitedBy = { by: referrerId, at: Date.now() };
  if (!(await kv.set(invitedByKey(userId), invited, { nx: true }))) return { applied: false };
  let stillOwner = false;
  try {
    await kv.hset(referralsKey(referrerId), { [userId]: REFERRAL_PENDING });
    stillOwner = (await referralCodeOwner(code)) === referrerId;
  } catch (error) {
    await undoReferral(userId, referrerId);
    throw error;
  }
  if (!stillOwner) {
    await undoReferral(userId, referrerId);
    return { applied: false };
  }
  if ((await tables.transactions.count(userId)) > 0) await activateReferral(userId);
  return { applied: true };
}

/** Deshace una invitación a medio aplicar (si el HSET recreó el hash, al quedar vacío desaparece). */
async function undoReferral(userId: string, referrerId: string): Promise<void> {
  await kv.hdel(referralsKey(referrerId), userId).catch(() => 0);
  await kv.del(invitedByKey(userId)).catch(() => 0);
}

/** Personas invitadas que ya cuentan (una orden). */
export async function countActiveReferrals(userId: string): Promise<number> {
  const values = await kv.hvals<number>(referralsKey(userId));
  return values.filter((v) => Number(v) === REFERRAL_ACTIVE).length;
}
