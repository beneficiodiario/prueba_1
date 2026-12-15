"use client";

import { useI18n } from "@/components/i18n/provider";

/** Esqueleto mientras se cargan los datos de una pantalla de la zona privada. */
export default function AppLoading() {
  const { t } = useI18n();
  return (
    <div className="flex flex-col gap-5" aria-busy="true" aria-live="polite">
      <span className="sr-only">{t("Cargando…", "Loading…")}</span>
      <div className="skeleton h-9 w-48" />
      <div className="skeleton h-44 w-full rounded-blob" />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="skeleton h-32 rounded-card" />
        <div className="skeleton h-32 rounded-card" />
      </div>
      <div className="skeleton h-64 w-full rounded-card" />
    </div>
  );
}
