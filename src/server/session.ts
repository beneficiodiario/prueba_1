import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { readProfile } from "@/features/profile/server/store";
import { auth } from "@/lib/auth";
import { routes } from "@/lib/site";
import { ApiError } from "./api";
import { tr } from "./i18n";

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  image: string | null;
  emailVerified: boolean;
}

/** Sesión actual (memorizada durante la petición). null si no hay sesión válida. */
export const getSession = cache(async () => {
  try {
    return await auth.api.getSession({ headers: await headers() });
  } catch {
    return null;
  }
});

export async function getCurrentUser(): Promise<SessionUser | null> {
  const session = await getSession();
  if (!session?.user) return null;
  const { id, name, email, image, emailVerified } = session.user;
  return { id, name, email, image: image ?? null, emailVerified };
}

/** Nombre que la persona ha escrito en "Mi perfil" ("" si ninguno). El que se puso solo al publicarlo no cuenta. */
const chosenName = cache(async (userId: string): Promise<string> => {
  const profile = await readProfile(userId).catch(() => null);
  return (profile?.nameChosen && profile.displayName?.trim()) || "";
});

/**
 * Para páginas y Server Actions: redirige al login si no hay sesión. Una cuenta creada al entrar con
 * un código puede no tener nombre: entonces es el que haya elegido en su perfil (una orden más).
 */
export async function requireUser(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) redirect(routes.login);
  return user.name.trim() ? user : { ...user, name: await chosenName(user.id) };
}

/** Para Route Handlers: lanza ApiError(401) si no hay sesión (úsalo dentro de `handleApi`). */
export async function requireApiUser(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) throw new ApiError(401, tr("Inicia sesión para continuar.", "Sign in to continue."));
  return user;
}
