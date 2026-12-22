import "server-only";
import { kv, tables } from "@/lib/db";
import { ApiError } from "@/server/api";
import { tr } from "@/server/i18n";
import { FRAME_UNLOCKS_OPEN, shownFrame } from "../catalog";
import { REFERRAL_CODE_RE, type PublicProfile } from "../types";
import { normalizeInviteKey } from "../ui-logic";
import { activateReferral } from "./activation";
import { handleKey, invitedByKey, referralCodeKey, referralsKey, REFERRAL_ACTIVE, REFERRAL_PENDING, type InvitedBy } from "./keys";
import { referrerCache } from "./public-cache";
import { readAccountCreatedAt, readProfile, type StoredProfile } from "./store";

/**
 * Una invitación solo vale para cuentas creadas hace menos de esto. Una semana, y no un día, porque
 * quien se instala la app o vuelve más tarde llega sin el enlace y lo escribe después en su perfil.
 */
export const REFERRAL_MAX_ACCOUNT_AGE_MS = 7 * 24 * 60 * 60 * 1000;

const ownerOf = async (key: string): Promise<string | null> => {
  const owner = await kv.get<string>(key);
  return typeof owner === "string" && owner ? owner : null;
};

/**
 * De quién es un enlace de invitación. Vale el código (`/r/2x7fduv5`) y la dirección pública
 * (`/r/fiveat`, sea o no público su perfil). Los dos pueden tener la misma forma: manda el código, y
 * por eso nadie puede elegir como dirección el código de otra persona (`claimHandle`).
 * Se comprueba que su perfil lo siga usando: una dirección que se quedó sin soltar no es de nadie.
 */
async function resolveInvite(input: unknown): Promise<{ ownerId: string; profile: StoredProfile } | null> {
  const key = normalizeInviteKey(input);
  if (!key) return null;
  if (REFERRAL_CODE_RE.test(key)) {
    const ownerId = await ownerOf(referralCodeKey(key));
    const profile = ownerId ? await readProfile(ownerId) : null;
    if (ownerId && profile?.referralCode === key) return { ownerId, profile };
  }
  const ownerId = await ownerOf(handleKey(key));
  const profile = ownerId ? await readProfile(ownerId) : null;
  return ownerId && profile?.handle === key ? { ownerId, profile } : null;
}

/** Quién invita, para la página del enlace (sin sesión). */
export interface Referrer {
  ownerId: string;
  /** Su código: con él viaja la invitación hasta el registro. */
  code: string;
  /** El nombre que ha elegido o su @dirección, sea o no público su perfil. null: ninguno o moderado. */
  name: string | null;
  /** Solo si su perfil es público ahora mismo. */
  profile: Pick<PublicProfile, "handle" | "frameId" | "avatarVersion"> | null;
}

/**
 * El nombre con el que alguien invita: el de su perfil si es público, el que haya elegido si es
 * privado, o su @dirección. El nombre de la cuenta, que puede ser el real, no se enseña en privado.
 */
export function inviteNameOf({ displayName, nameChosen, isPublic, handle, moderated }: StoredProfile): string | null {
  if (moderated) return null;
  return (isPublic || nameChosen ? displayName : null) ?? (handle && `@${handle}`);
}

function toReferrer(ownerId: string, stored: StoredProfile): Referrer | null {
  const { referralCode, isPublic, handle, frameId, avatarVersion } = stored;
  if (!referralCode) return null;
  return { ownerId, code: referralCode, name: inviteNameOf(stored), profile: isPublic && handle ? { handle, frameId: shownFrame(frameId, FRAME_UNLOCKS_OPEN), avatarVersion } : null };
}

/** Quién invita con ese enlace, o null si no es de nadie. Con caché en memoria de 45 s, también de los que no existen. */
export async function findReferrer(input: string): Promise<Referrer | null> {
  const key = normalizeInviteKey(input);
  if (!key) return null;
  const cached = referrerCache.get(key);
  if (cached !== undefined) return cached;
  const found = await resolveInvite(key);
  const value = found && toReferrer(found.ownerId, found.profile);
  referrerCache.set(key, value);
  return value;
}

/**
 * Aplica una invitación justo después de entrar o crear la cuenta. Reglas:
 *  - el código (o la dirección pública) existe y no es el propio;
 *  - la cuenta se creó hace menos de una semana;
 *  - una sola vez por cuenta (SET NX de `u:<id>:invitedBy`);
 *  - quien invita solo guarda QUE alguien entró con su código (para contarlo y para limpiarlo
 *    al borrar cualquiera de las dos cuentas); nunca ve quién.
 * Cuenta para quien invita cuando la persona invitada apunta su primer movimiento; si ya tenía
 * alguno al aplicarla, cuenta en el momento. Cualquier regla incumplida → `{ applied: false }`.
 * El orden importa: `invitedBy` y la entrada de quien invita se escriben ANTES de mirar si hay
 * movimientos; así, si el primer movimiento llega a la vez, uno de los dos la marca.
 *
 * Carrera con la baja de quien invita: después de escribir su entrada se comprueba que el código
 * (o la dirección) SIGUE siendo suyo. La baja suelta los dos ANTES de leer a quién invitó
 * (`purgeProfileTraces`), así que: o el código sigue siendo suyo y la baja verá la entrada y limpiará el `invitedBy` de
 * esta persona, o ya no lo es y aquí se deshace todo (sin dejar claves de la cuenta borrada y
 * sin impedir que use otro código).
 */
export async function applyReferral(userId: string, input: string): Promise<{ applied: boolean }> {
  return { applied: (await tryReferral(userId, input)) === "applied" };
}

type ReferralOutcome = "applied" | "unknown" | "own" | "old" | "used";

async function tryReferral(userId: string, input: string): Promise<ReferralOutcome> {
  const referrerId = (await resolveInvite(input))?.ownerId;
  if (!referrerId) return "unknown";
  if (referrerId === userId) return "own";
  const createdAt = await readAccountCreatedAt(userId);
  if (!isNewAccount(createdAt)) return "old";
  const invited: InvitedBy = { by: referrerId, at: Date.now() };
  if (!(await kv.set(invitedByKey(userId), invited, { nx: true }))) return "used";
  let stillOwner = false;
  try {
    await kv.hset(referralsKey(referrerId), { [userId]: REFERRAL_PENDING });
    stillOwner = (await resolveInvite(input))?.ownerId === referrerId;
  } catch (error) {
    await undoReferral(userId, referrerId);
    throw error;
  }
  if (!stillOwner) {
    await undoReferral(userId, referrerId);
    return "unknown";
  }
  if ((await tables.transactions.count(userId)) > 0) await activateReferral(userId);
  return "applied";
}

export const isNewAccount = (createdAt: number): boolean => createdAt > 0 && Date.now() - createdAt <= REFERRAL_MAX_ACCOUNT_AGE_MS;

/** Dice a mano quién le invitó (llegó sin el enlace). Lanza con el motivo si no se puede. */
export async function claimInvite(userId: string, input: string): Promise<void> {
  const outcome = await tryReferral(userId, input);
  if (outcome === "applied") return;
  const message = {
    unknown: tr("No encontramos a nadie con esa dirección o ese enlace. Revísalo.", "We can’t find anyone with that address or link. Check it."),
    own: tr("Ese enlace es el tuyo.", "That link is yours."),
    old: tr("Solo se puede decir durante la primera semana.", "You can only do this during your first week."),
    used: tr("Ya nos habías dicho quién te invitó.", "You’ve already told us who invited you."),
  }[outcome];
  throw new ApiError(outcome === "used" ? 409 : 400, message, { invite: message });
}

/** Deshace una invitación a medio aplicar (si el HSET recreó el hash, al quedar vacío desaparece). */
async function undoReferral(userId: string, referrerId: string): Promise<void> {
  await kv.hdel(referralsKey(referrerId), userId).catch(() => 0);
  await kv.del(invitedByKey(userId)).catch(() => 0);
}

/** Personas invitadas: las que ya cuentan y las que aún no han apuntado nada (una orden). */
export async function countReferrals(userId: string): Promise<{ active: number; pending: number }> {
  const values = await kv.hvals<number>(referralsKey(userId));
  const active = values.filter((v) => Number(v) === REFERRAL_ACTIVE).length;
  return { active, pending: values.length - active };
}
