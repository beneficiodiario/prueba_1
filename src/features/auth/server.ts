import "server-only";
import { redirect } from "next/navigation";
import { authProviders } from "@/lib/auth";
import { getCurrentUser } from "@/server/session";
import { isDemoOutboxEnabled, isMailConfigured } from "@/server/mailer";
import { decideSignInMethods, type SignInMethods } from "./methods";
import { safeNextPath } from "./safe-next";

/** Métodos de acceso que se muestran con la configuración actual del servidor. */
export function getSignInMethods(): SignInMethods {
  return decideSignInMethods({
    mailConfigured: isMailConfigured(),
    demoOutbox: isDemoOutboxEnabled(),
    google: authProviders.google,
    x: authProviders.x,
  });
}

/** Si ya hay una sesión válida, sale de las pantallas de acceso hacia la app (o al `next` seguro). */
export async function redirectIfSignedIn(next?: unknown): Promise<void> {
  const user = await getCurrentUser();
  if (user) redirect(safeNextPath(next));
}

/** Primer valor de un parámetro de búsqueda. */
export function firstParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}
