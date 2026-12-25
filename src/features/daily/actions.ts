"use server";

import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/lib/result";
import { DAILY_ENABLED, routes } from "@/lib/site";
import { ApiError, runAction } from "@/server/api";
import { tr } from "@/server/i18n";
import { assertRateLimit } from "@/server/rate-limit";
import { requireUser } from "@/server/session";
import { choosePersonal, closeYesterday, swapVelora } from "./server/service";
import { requestTimeZone } from "./server/time-zone";
import type { CloseResult } from "./types";

/** Comprueba la sesión, ejecuta y refresca la aplicación (el nivel puede dar un marco, que sale en todas partes). */
const dailyAction = <T>(fn: (userId: string, timeZone: string) => Promise<T>): Promise<ActionResult<T>> =>
  runAction(async () => {
    if (!DAILY_ENABLED) throw new ApiError(404, tr("Las metas diarias no están disponibles ahora.", "Daily goals aren’t available right now."));
    const user = await requireUser();
    await assertRateLimit(`daily:${user.id}`, { limit: 40, windowMs: 60_000, shared: false });
    const result = await fn(user.id, await requestTimeZone());
    revalidatePath(routes.app, "layout");
    return result;
  });

export async function closeDayAction(day: string): Promise<ActionResult<CloseResult>> {
  return dailyAction((userId, timeZone) => closeYesterday(userId, day, timeZone));
}

export async function swapVeloraAction(): Promise<ActionResult<void>> {
  return dailyAction((userId, timeZone) => swapVelora(userId, timeZone));
}

export async function choosePersonalAction(input: { goal: string | null; weekdays: number[] }): Promise<ActionResult<{ startsTomorrow: boolean }>> {
  return dailyAction((userId, timeZone) => choosePersonal(userId, input, timeZone));
}
