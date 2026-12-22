import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { pushEnabled } from "@/features/notifications/config";
import { runPlanTasks } from "@/features/investor/daily";
import { runDailyNotifications } from "@/features/notifications/daily";
import { kv } from "@/lib/db";
import { describeError } from "@/server/api";

export const maxDuration = 300;
/** Lo que pueden sumar los planes y los avisos: el resto queda para acabar la última cuenta y contestar. */
const BUDGET_MS = 280_000;

const digest = (value: string) => createHash("sha256").update(value).digest();

/** Vercel firma sus tareas con CRON_SECRET. Sin esa variable no entra nadie. */
function isCron(request: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim() ?? "";
  if (secret.length < 16) return false;
  return timingSafeEqual(digest(request.headers.get("authorization") ?? ""), digest(`Bearer ${secret}`));
}

/** Un fallo en los planes no puede dejar a los demás sin sus avisos. */
const reviewPlans = () =>
  runPlanTasks().catch((error: unknown) => {
    console.error("[planes] la revisión diaria ha fallado:", describeError(error));
    return null;
  });

/** Revisión de cada mañana (`crons` en vercel.json). Repetir la llamada no repite los avisos. */
export async function GET(request: Request): Promise<Response> {
  const respond = (body: object, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
  if (!isCron(request)) return respond({ error: "No autorizado." }, 401);
  // Dos llamadas a la vez leerían lo mismo y avisarían dos veces. Caduca solo si la función muere.
  if (!(await kv.set("lock:push-daily", 1, { nx: true, ex: maxDuration }))) return respond({ skipped: "en curso" });
  try {
    // Los planes también mandan correo: se revisan aunque no haya claves para los avisos push.
    const started = Date.now();
    const plans = await reviewPlans();
    if (!pushEnabled()) return respond({ skipped: "sin claves", plans });
    const report = { ...(await runDailyNotifications(undefined, Math.min(240_000, BUDGET_MS - (Date.now() - started)))), plans };
    console.info("[avisos] revisión diaria", JSON.stringify(report));
    return respond(report);
  } finally {
    await kv.del("lock:push-daily").catch(() => undefined);
  }
}
