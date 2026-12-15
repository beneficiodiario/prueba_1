"use client";

import { createContext, useContext, type ReactNode } from "react";
import { DEFAULT_LANG, i18nFor, type I18n, type Lang } from "@/lib/i18n";

const I18nContext = createContext<I18n>(i18nFor(DEFAULT_LANG));

export function I18nProvider({ lang, children }: { lang: Lang; children: ReactNode }) {
  return <I18nContext.Provider value={i18nFor(lang)}>{children}</I18nContext.Provider>;
}

/** Idioma activo en componentes cliente: `const { t, locale, lang } = useI18n()`. */
export function useI18n(): I18n {
  return useContext(I18nContext);
}
