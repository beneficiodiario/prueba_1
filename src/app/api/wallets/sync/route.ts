import { STALE_AFTER_MS, getWallets, syncStaleWallets } from "@/features/wallets/service";
import { handleApi, readJsonBody } from "@/server/api";
import { assertRateLimit } from "@/server/rate-limit";
import { requireApiUser } from "@/server/session";
import { getUserSettings } from "@/server/settings";

/** Las lecturas se cortan a los 40 s en total (SYNC_STALE_BUDGET_MS); luego guardado y precios. */
export const maxDuration = 60;

/**
 * Actualiza varias wallets. Body opcional: { staleOnly?: boolean }.
 * Con staleOnly (por defecto) solo las leídas hace más de 10 minutos; si no, todas.
 */
export const POST = handleApi(async (request) => {
  const user = await requireApiUser();
  // Sin cuerpo: solo las desactualizadas.
  const body = (await readJsonBody(request, { optional: true })) as { staleOnly?: unknown } | null;
  const staleOnly = !(body && typeof body === "object" && body.staleOnly === false);
  await assertRateLimit(`wallets-sync-all:${user.id}`, { limit: staleOnly ? 30 : 10, windowMs: 10 * 60_000 });
  // Petición explícita del usuario: ya limitada arriba, sin la pausa de la sincronización automática.
  const result = await syncStaleWallets(user.id, staleOnly ? STALE_AFTER_MS : 0, { throttle: false });
  const { baseCurrency } = await getUserSettings(user.id);
  return { ...(await getWallets(user.id, baseCurrency)), sync: result };
});
