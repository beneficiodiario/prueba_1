import { z } from "zod";
import { catchUpRecurring } from "@/features/recurring/service";
import { handleApi, parseOrThrow, readJsonBody } from "@/server/api";
import { assertRateLimit } from "@/server/rate-limit";
import { requireApiUser } from "@/server/session";

const bodySchema = z.object({ timeZone: z.string().max(64).nullish() });

/** Al abrir la aplicación: apunta lo que tocaba si la tarea diaria aún no lo ha hecho. */
export const POST = handleApi(async (request) => {
  const user = await requireApiUser();
  await assertRateLimit(`recurring-sync:${user.id}`, { limit: 30, windowMs: 10 * 60_000 });
  const { timeZone } = parseOrThrow(bodySchema, await readJsonBody(request, { maxBytes: 1024 }));
  return catchUpRecurring(user.id, timeZone);
});
