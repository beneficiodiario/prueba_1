import type { ReactNode } from "react";
import { SiteFooter } from "@/components/legal/site-footer";
import { SiteHeader } from "./site-header";

/** Estructura de las páginas públicas: enlace de salto, cabecera fija, contenido y pie. */
export function PublicShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#contenido"
        className="sr-only z-50 rounded-pill bg-surface px-4 py-2 font-semibold text-fg shadow-e3 focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Saltar al contenido
      </a>
      <SiteHeader />
      <main id="contenido" className="flex-1">
        {children}
      </main>
      <SiteFooter />
    </div>
  );
}
