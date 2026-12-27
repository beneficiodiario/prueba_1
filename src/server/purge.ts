import "server-only";
import { IMAGE_INDEX_KEY, USER_KEY_NAMES, kv, releaseUserLocks, takeOverUserLocks, userKey } from "@/lib/db";
import { purgeSharingTraces } from "@/features/accounts/sharing-store";
import { purgeCaptureTokens } from "@/features/captures/devices";
import { disconnectAllAssistants } from "@/features/assistants/purge";
import { purgeConnectionTraces } from "@/features/connections/server/traces";
import { removeAllDevices } from "@/features/notifications/devices";
import { purgePlanTraces } from "@/features/plans/traces";
import { purgeProfileTraces } from "@/features/profile/server/lifecycle";
import { purgeRecurringTraces } from "@/features/recurring/traces";
import { purgeSplitLinks } from "@/features/splits/link-store";
import { deleteUserFiles } from "./storage";

/**
 * Derecho de supresión (art. 17 RGPD): elimina TODOS los datos de un usuario.
 *
 * Todo lo que guarda la aplicación de una persona vive bajo claves `u:<userId>:*`
 * (ver `USER_KEY_NAMES`). Orden:
 *  1. Ocupar todos sus cerrojos (`takeOverUserLocks`, ~90 s, sin soltarlos): quien esté a
 *     mitad de una escritura protegida termina primero (hasta 10 s); quien llegue después
 *     (p. ej. una sincronización de wallets lanzada con `after()`) se queda sin cerrojo y
 *     falla en vez de dejar claves sin dueño. Caducan solos.
 *  2. Lo que el perfil tiene fuera de `u:<id>:*` (`purgeProfileTraces`): su dirección pública,
 *     su código de invitación, su rastro en quien le invitó y en quienes invitó, y los bytes
 *     de su foto de perfil. También las cuentas compartidas (`purgeSharingTraces`): quienes se
 *     unieron a las suyas pierden el acceso y sale de aquellas a las que se unió. Los enlaces de sus
 *     gastos divididos y los códigos de los móviles que apuntan pagos dejan de valer (`purgeSplitLinks`,
 *     `purgeCaptureTokens`), y los asistentes conectados se quedan sin acceso y sin tokens
 *     (`disconnectAllAssistants`). Y los índices de sus dispositivos con avisos (`removeAllDevices`).
 *     Después, las fotos de tickets (y sus bytes
 *     vuelven al contador global), los índices de sus compras (`purgePlanTraces`) y el de quien tiene
 *     recurrentes que se apuntan solos (`purgeRecurringTraces`) o conexiones con brókers (`purgeConnectionTraces`).
 *  3. Todas las tablas y preferencias, de golpe, en una operación atómica.
 *  4. Un barrido final de `u:<userId>:*` (`sweepUserData`), por si alguna escritura que ya
 *     estaba en marcha llegó después o queda alguna clave que no esté en la lista.
 * Repetir la baja es inofensivo. Las cuentas, credenciales y sesiones las elimina
 * better-auth a continuación, y después se repite el barrido (ver `afterDelete` en
 * `src/lib/auth.ts`).
 *
 * Si algo falla a mitad, la baja no se completa y la cuenta sigue existiendo: se sueltan
 * los cerrojos para que pueda seguir usándose (y repetir la baja) sin esperar a que caduquen.
 */
export async function purgeUserData(userId: string): Promise<void> {
  const lockToken = await takeOverUserLocks(userId);
  try {
    // Antes que las claves propias: hay que leer el perfil para soltar lo que tiene fuera.
    await purgeProfileTraces(userId);
    await purgeSharingTraces(userId);
    await purgeSplitLinks(userId);
    await disconnectAllAssistants(userId);
    await purgeCaptureTokens(userId);
    await removeAllDevices(userId);
    await deleteUserFiles(userId);
    await purgePlanTraces(userId);
    await purgeRecurringTraces(userId);
    await purgeConnectionTraces(userId);
    await kv.atomic(USER_KEY_NAMES.map((name) => ({ op: "del" as const, key: userKey(userId, name) })));
    await sweepUserData(userId);
  } catch (error) {
    await releaseUserLocks(userId, lockToken);
    throw error;
  }
}

/**
 * Borra cualquier clave `u:<userId>:*` que quede. Si entre ellas está el índice de fotos
 * (una foto que se estaba guardando justo durante la baja), se borra con sus fotos para que
 * sus bytes también vuelvan al contador global.
 */
export async function sweepUserData(userId: string): Promise<void> {
  let leftovers = await kv.keys(`${userKey(userId, "")}*`);
  if (leftovers.includes(userKey(userId, IMAGE_INDEX_KEY))) {
    await deleteUserFiles(userId);
    leftovers = await kv.keys(`${userKey(userId, "")}*`);
  }
  if (leftovers.length > 0) await kv.del(...leftovers);
}
