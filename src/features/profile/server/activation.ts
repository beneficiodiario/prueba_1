import "server-only";
import { kv } from "@/lib/db";
import { describeError } from "@/server/api";
import { invitedByKey, referralsKey, REFERRAL_ACTIVE, type InvitedBy } from "./keys";

/**
 * La invitación cuenta para quien invita cuando la persona invitada apunta su primer movimiento.
 *
 * Lo llama el núcleo de movimientos (`createTransaction`) SOLO cuando el usuario no tenía
 * ninguno (ya lo sabe por el HLEN que hace para el tope): un movimiento normal no cuesta
 * ninguna orden extra; el primero de cada cuenta, una (GET); el de una persona invitada, dos.
 * Marcar "cuenta" es idempotente (siempre el mismo valor) y solo si la entrada sigue en el
 * hash de quien invita (HSET condicionado): si esa cuenta se borró, no se recrea nada.
 * Nunca lanza: un fallo aquí no puede impedir guardar el movimiento.
 */
export async function activateReferralOnFirstMovement(userId: string): Promise<void> {
  try {
    await activateReferral(userId);
  } catch (error) {
    console.error("[referidos] No se pudo contar la invitación:", describeError(error));
  }
}

/** Marca como activa la invitación de `userId`, si la tiene. Devuelve true si había a quién contarla. */
export async function activateReferral(userId: string): Promise<boolean> {
  const invited = await kv.get<InvitedBy>(invitedByKey(userId));
  if (!invited || typeof invited.by !== "string" || invited.by === userId) return false;
  return kv.hsetIfExists(referralsKey(invited.by), userId, REFERRAL_ACTIVE);
}
