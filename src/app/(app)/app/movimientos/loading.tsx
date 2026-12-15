"use client";

import { useI18n } from "@/components/i18n/provider";
import { Skeleton } from "@/components/ui";

/** Esqueleto de la pantalla de movimientos mientras llegan los datos. */
export default function MovementsLoading() {
  const { t } = useI18n();
  return (
    <div aria-busy="true" aria-label={t("Cargando movimientos", "Loading transactions")} className="flex flex-col gap-5">
      <div className="flex items-end justify-between pt-2">
        <Skeleton className="h-9 w-48 rounded-btn" />
        <Skeleton className="h-11 w-28 rounded-btn" />
      </div>
      <div className="flex gap-2 overflow-hidden">
        {Array.from({ length: 5 }, (_, i) => (
          <Skeleton key={i} className="h-10 w-24 shrink-0 rounded-pill" />
        ))}
      </div>
      <div className="flex flex-col gap-6 lg:grid lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-8">
        <div className="flex flex-col gap-3 lg:col-start-2 lg:row-start-1">
          <Skeleton className="h-36 rounded-blob" />
          <div className="grid grid-cols-2 gap-3">
            <Skeleton className="h-24 rounded-card" />
            <Skeleton className="h-24 rounded-card" />
          </div>
        </div>
        <div className="flex flex-col gap-3 lg:col-start-1 lg:row-start-1">
          <Skeleton className="h-12 rounded-pill" />
          {Array.from({ length: 3 }, (_, i) => (
            <div key={i} className="flex flex-col gap-2">
              <Skeleton className="h-5 w-32 rounded-pill" />
              <Skeleton className="h-[130px] rounded-card" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
