"use client";

import { CalendarCheck2, ChevronRight } from "lucide-react";
import Link from "@/components/host/link";
import { useI18n } from "@/components/i18n/provider";
import { IconTile } from "@/components/ui";
import { monthReviewHref } from "../links";
import { monthName } from "../text";

/** Acceso al cierre de un mes desde otras pantallas. */
export function MonthReviewLink({ month, isNew = false }: { month: string; /** Acaba de terminar: se invita a repasarlo. */ isNew?: boolean }) {
  const { t, locale } = useI18n();
  const name = monthName(month, locale);
  return (
    <Link
      href={monthReviewHref(month)}
      className="group flex items-center gap-3 rounded-card border border-line bg-surface p-4 shadow-e1 transition-[transform,box-shadow] duration-300 ease-out-expo hover:-translate-y-0.5 hover:shadow-e3 active:scale-[0.985]"
    >
      <IconTile icon={<CalendarCheck2 />} size="md" />
      <span className="min-w-0 flex-1">
        <span className="block font-display text-[15px] font-semibold text-fg">
          {isNew ? t(`Ya puedes repasar ${name}`, `${name} is ready to review`) : t(`Cierre de ${name}`, `${name} review`)}
        </span>
        <span className="mt-0.5 block text-sm text-fg-muted">{t("Qué ha cambiado y qué conviene mirar", "What changed and what’s worth a look")}</span>
      </span>
      <ChevronRight aria-hidden className="size-5 shrink-0 text-fg-subtle transition-transform group-hover:translate-x-0.5" />
    </Link>
  );
}
