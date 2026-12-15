"use client";

import type { ReactNode } from "react";
import { useI18n } from "@/components/i18n/provider";
import { SiteFooter } from "@/components/legal/site-footer";
import { SiteHeader } from "./site-header";

/** Estructura de las páginas públicas: enlace de salto, cabecera fija, contenido (pintado en el servidor) y pie. */
export function PublicShell({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#contenido"
        className="sr-only z-50 rounded-pill bg-surface px-4 py-2 font-semibold text-fg shadow-e3 focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        {t("Saltar al contenido", "Skip to content")}
      </a>
      <SiteHeader />
      <main id="contenido" className="flex-1">
        {children}
      </main>
      <SiteFooter />
    </div>
  );
}
