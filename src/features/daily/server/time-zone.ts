import "server-only";
import { headers } from "next/headers";
import { APP_TIME_ZONE } from "@/lib/dates";

/**
 * Huso de quien hace la petición, según Vercel. Solo sirve para comparar la hora a la que se apunta algo con
 * la hora de la compra, que es la de su reloj (en Canarias, una menos). No se guarda.
 */
export async function requestTimeZone(): Promise<string> {
  const zone = (await headers()).get("x-vercel-ip-timezone");
  if (!zone) return APP_TIME_ZONE;
  try {
    return new Intl.DateTimeFormat("en-GB", { timeZone: zone }).resolvedOptions().timeZone;
  } catch {
    return APP_TIME_ZONE;
  }
}
