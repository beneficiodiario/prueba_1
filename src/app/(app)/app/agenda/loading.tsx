"use client";

import { useI18n } from "@/components/i18n/provider";
import { Skeleton } from "@/components/ui";

/** Esqueleto de la agenda mientras llegan los datos. */
export default function AgendaLoading() {
  const { t } = useI18n();
  return (
    <div aria-busy="true" aria-label={t("Cargando la agenda", "Loading the calendar")} className="flex flex-col gap-5">
      <div className="flex items-end justify-between pt-2">
        <Skeleton className="h-9 w-40 rounded-btn" />
        <Skeleton className="h-11 w-32 rounded-btn" />
      </div>
      <Skeleton className="h-12 rounded-pill sm:w-72" />
      <div className="flex flex-col gap-6 lg:grid lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-8">
        <div className="flex flex-col gap-4">
          {Array.from({ length: 3 }, (_, i) => (
            <div key={i} className="flex flex-col gap-2">
              <Skeleton className="h-5 w-32 rounded-pill" />
              <Skeleton className="h-16 rounded-card" />
            </div>
          ))}
        </div>
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-3">
            <Skeleton className="h-20 rounded-card" />
            <Skeleton className="h-20 rounded-card" />
          </div>
          <Skeleton className="h-40 rounded-card" />
        </div>
      </div>
    </div>
  );
}
