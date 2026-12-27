"use client";

import type { ReactNode } from "react";
import { useI18n } from "@/components/i18n/provider";
import { Badge } from "@/components/ui";
import { MonthStepper } from "@/features/transactions/components/month-stepper";
import { useUrlParams } from "@/features/transactions/components/use-url-params";
import { cn } from "@/lib/cn";
import type { ReviewMonth } from "../months";

/** Selector de mes y, debajo, el cierre. Mientras llega otro mes, el que se ve se atenúa. */
export function ReviewFrame({ month, min, max, open, children }: Pick<ReviewMonth, "month" | "min" | "max" | "open"> & { children: ReactNode }) {
  const { t } = useI18n();
  const { update, isPending } = useUrlParams();
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <MonthStepper month={month} min={min} max={max} onChange={(next) => update({ mes: next })} className="w-full sm:w-72" />
        {open && <Badge tone="warning">{t("Sin terminar", "Not finished")}</Badge>}
      </div>
      <div aria-busy={isPending} className={cn("mt-5 transition-opacity duration-150", isPending && "opacity-60")}>
        {children}
      </div>
    </>
  );
}
