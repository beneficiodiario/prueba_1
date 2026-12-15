"use server";

import { cookies } from "next/headers";
import { z } from "zod";
import { LANGS, LANG_COOKIE, LANG_COOKIE_MAX_AGE, LOCALES, type Lang } from "@/lib/i18n";
import type { ActionResult } from "@/lib/result";
import { parseOrThrow, runAction } from "@/server/api";
import { getCurrentUser } from "@/server/session";
import { updateUserSettings } from "@/server/settings";

const schema = z.object({ lang: z.enum(LANGS) });

/**
 * Cambia el idioma: lo recuerda en este dispositivo (cookie) y, con sesión, en la cuenta, para
 * que los dispositivos nuevos entren ya en ese idioma. Al escribir una cookie desde una acción,
 * Next vuelve a pintar la página y sus layouts: no hace falta recargar ni se pierde lo escrito.
 */
export async function setLanguageAction(input: unknown): Promise<ActionResult<{ lang: Lang }>> {
  return runAction(async () => {
    const { lang } = parseOrThrow(schema, input);
    const user = await getCurrentUser();
    if (user) await updateUserSettings(user.id, { locale: LOCALES[lang] });
    (await cookies()).set(LANG_COOKIE, lang, {
      path: "/",
      maxAge: LANG_COOKIE_MAX_AGE,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production" && !process.env.NEXT_PUBLIC_APP_URL?.startsWith("http://"),
    });
    return { lang };
  });
}
