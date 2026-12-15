"use client";

import { Check } from "lucide-react";
import { CHART_COLORS } from "@/components/charts";
import { useI18n } from "@/components/i18n/provider";
import { cn } from "@/lib/cn";
import type { Lang } from "@/lib/i18n";
import { radioGroupKeyDown, radioTabIndex } from "./radio-keys";

const COLOR_LABELS: Record<Lang, readonly string[]> = {
  es: ["Cian", "Azul océano", "Esmeralda", "Ámbar", "Índigo", "Rosa", "Violeta", "Verde azulado", "Naranja", "Pizarra"],
  en: ["Cyan", "Ocean blue", "Emerald", "Amber", "Indigo", "Pink", "Violet", "Teal", "Orange", "Slate"],
};

/** Elección de color entre los de los gráficos (categorías propias y cuentas). */
export function ColorSwatches({ value, onChange }: { value: string; onChange: (color: string) => void }) {
  const { t, lang } = useI18n();
  const selectedIndex = CHART_COLORS.findIndex((c) => c.toLowerCase() === value.toLowerCase());
  return (
    <div
      role="radiogroup"
      aria-label={t("Color", "Colour")}
      onKeyDown={(e) => radioGroupKeyDown(e, (i) => onChange(CHART_COLORS[i]))}
      className="flex flex-wrap gap-2.5"
    >
      {CHART_COLORS.map((c, i) => {
        const selected = i === selectedIndex;
        return (
          <button
            key={c}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={radioTabIndex(i, selectedIndex)}
            aria-label={COLOR_LABELS[lang][i] ?? `${t("Color", "Colour")} ${i + 1}`}
            onClick={() => onChange(c)}
            className={cn(
              "grid size-11 place-items-center rounded-full transition-transform duration-300 ease-spring active:scale-90",
              selected && "scale-110 ring-2 ring-fg/80 ring-offset-2 ring-offset-surface",
            )}
            style={{ backgroundColor: c }}
          >
            {selected && <Check aria-hidden className="size-5 text-white" strokeWidth={3} />}
          </button>
        );
      })}
    </div>
  );
}
