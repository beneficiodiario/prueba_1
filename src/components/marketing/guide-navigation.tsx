"use client";

import { useEffect } from "react";
import { isAdPath } from "@/lib/ads";

/**
 * Entrar en una guía o salir de ella recarga el documento entero. Así el script de anuncios nunca
 * sigue vivo en el acceso o en la app, y la guía recibe su propia política de seguridad.
 * `Link` deja actuar al navegador cuando el enlace lleva `target`.
 */
export function GuideNavigation() {
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest("a") : null;
      if (!link?.href || link.target) return;
      const { origin, pathname } = new URL(link.href);
      if (origin !== location.origin || pathname === location.pathname) return;
      if (isAdPath(pathname) || isAdPath(location.pathname)) link.target = "_top";
    };
    window.addEventListener("click", onClick, true);
    return () => window.removeEventListener("click", onClick, true);
  }, []);
  return null;
}
