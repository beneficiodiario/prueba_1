import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { unstable_rethrow } from "next/navigation";
import {
  DEFAULT_LANG,
  LANG_COOKIE,
  LOCALES,
  i18nFor,
  isLang,
  langFromAcceptLanguage,
  langFromLocale,
  type I18n,
  type Lang,
} from "@/lib/i18n";

/** Idioma ya resuelto para la petición que se está pintando (componentes de servidor). */
const rendered = cache((): { lang: Lang | null } => ({ lang: null }));

/** Idioma de la acción o ruta en curso (ver `withRequestLang`). */
const running = new AsyncLocalStorage<Lang>();

/** Idioma guardado en la cuenta, o null sin sesión. Import diferido: evita ciclos con `auth`. */
async function accountLang(): Promise<Lang | null> {
  const { getCurrentUser } = await import("./session");
  const user = await getCurrentUser();
  if (!user) return null;
  const { getUserSettings } = await import("./settings");
  return langFromLocale((await getUserSettings(user.id)).locale);
}

/**
 * Idioma de la petición, por orden: el elegido en este dispositivo (cookie), el de la cuenta
 * con sesión iniciada y, en la primera visita, el del navegador.
 */
export const getLang = cache(async (): Promise<Lang> => {
  let lang: Lang = DEFAULT_LANG;
  try {
    const chosen = (await cookies()).get(LANG_COOKIE)?.value;
    if (isLang(chosen)) lang = chosen;
    else lang = (await accountLang()) ?? langFromAcceptLanguage((await headers()).get("accept-language"));
  } catch (error) {
    // Señales internas de Next (render dinámico…). Fuera de una petición (tests, scripts): español.
    unstable_rethrow(error);
  }
  rendered().lang = lang;
  return lang;
});

/** Para páginas, layouts y componentes de servidor: `const { t, locale } = await getI18n()`. */
export async function getI18n(): Promise<I18n> {
  return i18nFor(await getLang());
}

/**
 * Idioma actual sin esperar, para servicios y esquemas. Vale dentro de `runAction`, `handleApi`
 * o `withLang`, y al pintar una página que ya haya llamado a `getI18n()`. Si no, español.
 */
export function currentLang(): Lang {
  return running.getStore() ?? rendered().lang ?? DEFAULT_LANG;
}

export const currentLocale = (): string => LOCALES[currentLang()];

/** Texto en el idioma de la petición: `throw new ApiError(404, tr("No existe.", "Not found."))`. */
export function tr<V>(es: V, en: V): V {
  return i18nFor(currentLang()).t(es, en);
}

export function withLang<T>(lang: Lang, fn: () => T): T {
  return running.run(lang, fn);
}

/** Ejecuta una acción o ruta con el idioma de quien la pide. */
export async function withRequestLang<T>(fn: () => Promise<T>): Promise<T> {
  return running.run(await getLang(), fn);
}
