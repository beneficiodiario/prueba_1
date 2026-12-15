"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { CategoryIcon } from "@/components/category-icon";
import { useI18n } from "@/components/i18n/provider";
import { cn } from "@/lib/cn";
import type { CategoryOption } from "../types";

interface CategoryPickerProps {
  categories: CategoryOption[];
  value: string;
  onChange: (id: string) => void;
  labelledBy: string;
}

const COLLAPSED = 8;

/** Rejilla de categorías con icono (radio group accesible). */
export function CategoryPicker({ categories, value, onChange, labelledBy }: CategoryPickerProps) {
  const { t } = useI18n();
  const selectedIndex = categories.findIndex((c) => c.id === value);
  const [expanded, setExpanded] = useState(selectedIndex >= COLLAPSED);
  const visible = expanded ? categories : categories.slice(0, COLLAPSED);

  return (
    <div>
      <div role="radiogroup" aria-labelledby={labelledBy} className="grid grid-cols-4 gap-2">
        {visible.map((c) => {
          const selected = c.id === value;
          return (
            <button
              key={c.id}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onChange(c.id)}
              className={cn(
                "flex min-h-[76px] flex-col items-center justify-center gap-1.5 rounded-[20px] border px-1 py-2 text-center transition-[background-color,border-color,transform] duration-200 ease-out-quart active:scale-[0.96]",
                selected ? "border-brand-500 bg-brand-500/10" : "border-line bg-surface hover:bg-surface-sunken",
              )}
            >
              <span
                aria-hidden
                className="flex size-9 items-center justify-center rounded-[14px]"
                style={{ backgroundColor: `${c.color}22`, color: c.color }}
              >
                <CategoryIcon name={c.icon} className="size-[18px]" />
              </span>
              <span className={cn("line-clamp-2 text-[11.5px] leading-tight", selected ? "font-semibold text-fg" : "text-fg-muted")}>
                {c.name}
              </span>
            </button>
          );
        })}
      </div>
      {categories.length > COLLAPSED && (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          className="mt-2 inline-flex h-11 items-center gap-1 rounded-pill px-3 text-sm font-medium text-brand-fg hover:bg-brand-500/10"
        >
          {expanded ? t("Ver menos", "Show less") : t("Ver todas las categorías", "Show all categories")}
          <ChevronDown aria-hidden className={cn("size-4 transition-transform", expanded && "rotate-180")} />
        </button>
      )}
    </div>
  );
}
