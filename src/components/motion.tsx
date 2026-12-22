"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import { MotionConfig } from "motion/react";

const QUERY = "(prefers-reduced-motion: reduce)";

function subscribe(callback: () => void): () => void {
  const media = window.matchMedia(QUERY);
  media.addEventListener("change", callback);
  return () => media.removeEventListener("change", callback);
}

const readPreference = () => window.matchMedia(QUERY).matches;

/**
 * `true` si se ha pedido «reducir movimiento». Sustituye al `useReducedMotion` de Motion, que ya
 * responde `true` al hidratar: el servidor no conoce la preferencia, el HTML no coincidía y React
 * rehacía la página entera (y perdía el tema oscuro). Este hidrata con `false` y se corrige después.
 */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribe, readPreference, () => false);
}

/**
 * Con «reducir movimiento», Motion salta al estado final, igual que hace el CSS en `globals.css`.
 * Esta opción no cambia el HTML: por eso aquí sí se lee la preferencia al hidratar, antes de que
 * arranque la entrada de lo que pintó el servidor.
 */
export function MotionProvider({ children }: { children: ReactNode }) {
  const reduced = useSyncExternalStore(subscribe, readPreference, () => typeof window !== "undefined" && readPreference());
  return <MotionConfig skipAnimations={reduced}>{children}</MotionConfig>;
}
