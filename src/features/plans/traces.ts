import "server-only";
import { PLAN_KEY, kv, userKey } from "@/lib/db";
import type { PlanRecord } from "@/lib/db/schema";

/** Lo que los planes guardan fuera de `u:<id>:*`. Aparte para que la baja de la cuenta lo borre sin cargar los servicios. */

/** Quién ha pagado alguna vez, para la revisión diaria. */
export const PLAN_USERS_KEY = "plans:users";
/** Cobro → persona, para reconocer una devolución. */
export const paymentKey = (paymentIntent: string) => `plans:payment:${paymentIntent}`;
/** Cobro ya devuelto, sin decir de quién: así un aviso de pago que llegue tarde o repetido no vuelve a dar lo comprado. */
export const refundedKey = (paymentIntent: string) => `plans:refunded:${paymentIntent}`;

export async function purgePlanTraces(userId: string): Promise<void> {
  const record = await kv.get<PlanRecord>(userKey(userId, PLAN_KEY));
  if (!record) return;
  const keys = [...record.payments, ...record.taxReports].flatMap((p) => (p.paymentIntent ? [paymentKey(p.paymentIntent)] : []));
  if (keys.length > 0) await kv.del(...keys);
  await kv.srem(PLAN_USERS_KEY, userId);
}
