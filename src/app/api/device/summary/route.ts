import { getDeviceSummary } from "@/features/device/server/summary";
import { handleApi } from "@/server/api";
import { assertRateLimit } from "@/server/rate-limit";
import { requireApiUser } from "@/server/session";

/** Una cotización en frío puede encadenar respaldos de varios proveedores. */
export const maxDuration = 30;

/**
 * GET /api/device/summary → lo que enseña el widget de la app móvil. La pide la web al abrir la app y al salir de
 * ella, y solo si la persona ha elegido ver los importes: el widget nunca llama al servidor.
 */
export const GET = handleApi(async () => {
  const user = await requireApiUser();
  await assertRateLimit(`device-summary:${user.id}`, { limit: 30, windowMs: 60_000, shared: false });
  return getDeviceSummary(user.id);
});
