"use client";

import { useI18n } from "@/components/i18n/provider";
import { Skeleton } from "@/components/ui";

/** Esqueleto del cierre mientras llegan los datos. */
export default function MonthReviewLoading() {
  const { t } = useI18n();
  return (
    <div aria-busy="true" aria-label={t("Cargando el cierre del mes", "Loading the month review")} className="flex flex-col gap-5">
      <div className="flex flex-col gap-2 pt-12">
        <Skeleton className="h-9 w-60 rounded-btn" />
        <Skeleton className="h-5 w-72 max-w-full rounded-pill" />
      </div>
      <Skeleton className="h-12 rounded-pill sm:w-72" />
      <div className="flex flex-col gap-8 lg:grid lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex flex-col gap-8">
          <Skeleton className="h-52 rounded-card" />
          {Array.from({ length: 2 }, (_, i) => (
            <div key={i} className="flex flex-col gap-3">
              <Skeleton className="h-6 w-44 rounded-pill" />
              <Skeleton className="h-44 rounded-card" />
            </div>
          ))}
        </div>
        <div className="flex flex-col gap-3">
          <Skeleton className="h-6 w-32 rounded-pill" />
          <Skeleton className="h-40 rounded-card" />
        </div>
      </div>
    </div>
  );
}
