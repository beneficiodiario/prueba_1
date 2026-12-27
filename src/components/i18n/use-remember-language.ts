"use client";

import { useEffect } from "react";
import { useHost } from "@/components/host/host";
import { LANG_COOKIE, LANG_COOKIE_MAX_AGE } from "@/lib/i18n";
import { useI18n } from "./provider";

/**
 * Con sesión y sin idioma elegido en este dispositivo, el servidor usa el de la cuenta, que hay que
 * leer de la base de datos. Se copia a la cookie para que las siguientes peticiones no lo consulten.
 */
export function useRememberLanguage(): void {
  const { lang } = useI18n();
  const hosted = useHost() !== null;
  useEffect(() => {
    if (hosted || document.cookie.includes(`${LANG_COOKIE}=`)) return;
    const secure = window.location.protocol === "https:" ? "; Secure" : "";
    document.cookie = `${LANG_COOKIE}=${lang}; Path=/; Max-Age=${LANG_COOKIE_MAX_AGE}; SameSite=Lax${secure}`;
  }, [hosted, lang]);
}
