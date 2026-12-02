"use client";

import { cn } from "@/lib/cn";
import { openCookiePreferences } from "./cookie-consent";

/** Botón que vuelve a abrir el panel de preferencias de cookies. */
export function CookiePreferencesButton({ className }: { className?: string }) {
  return (
    <button type="button" onClick={openCookiePreferences} className={cn("text-left", className)}>
      Preferencias de cookies
    </button>
  );
}
