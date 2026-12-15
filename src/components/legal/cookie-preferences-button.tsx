"use client";

import { useI18n } from "@/components/i18n/provider";
import { cn } from "@/lib/cn";
import { openCookiePreferences } from "./cookie-consent";

/** Botón que vuelve a abrir el panel de preferencias de cookies. */
export function CookiePreferencesButton({ className }: { className?: string }) {
  const { t } = useI18n();
  return (
    <button type="button" onClick={openCookiePreferences} className={cn("text-left", className)}>
      {t("Preferencias de cookies", "Cookie preferences")}
    </button>
  );
}
