"use client";

import { useEffect, useRef } from "react";
import Link from "@/components/host/link";
import { Settings2 } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import { categoryName, type Category } from "@/lib/categories";
import { cn } from "@/lib/cn";
import { CATEGORIES_PATH } from "../paths";
import { CategoryTile } from "./category-tile";
import { radioGroupKeyDown, radioTabIndex } from "./radio-keys";

export interface CategoryPickerProps {
  categories: Category[];
  value: string | null;
  onChange: (id: string) => void;
  /** Muestra el acceso "Gestionar" al final. */
  manageHref?: string | null;
  /** Id del elemento de error para `aria-describedby`. */
  describedBy?: string;
  invalid?: boolean;
  label?: string;
  className?: string;
}

/**
 * Selector de categoría en rejilla de dos filas con desplazamiento horizontal:
 * cabe en una pantalla de móvil sin anidar scroll vertical dentro de la hoja.
 */
export function CategoryPicker({
  categories,
  value,
  onChange,
  manageHref = CATEGORIES_PATH,
  describedBy,
  invalid = false,
  label,
  className,
}: CategoryPickerProps) {
  const { t, lang } = useI18n();
  const scroller = useRef<HTMLDivElement>(null);
  const selectedIndex = categories.findIndex((c) => c.id === value);

  // Al abrir con una categoría elegida, la trae a la vista.
  useEffect(() => {
    const el = scroller.current?.querySelector<HTMLElement>('[aria-checked="true"]');
    el?.scrollIntoView({ block: "nearest", inline: "center" });
  }, []);

  return (
    <div
      ref={scroller}
      role="radiogroup"
      aria-label={label ?? t("Categoría", "Category")}
      aria-describedby={describedBy}
      aria-invalid={invalid || undefined}
      aria-required
      // Rejilla de dos filas que fluye en columnas: ↑/↓ = ±1, ←/→ = ±2.
      onKeyDown={(e) => radioGroupKeyDown(e, (i) => onChange(categories[i].id), { horizontal: 2, vertical: 1 })}
      className={cn(
        "no-scrollbar -mx-5 grid snap-x scroll-px-5 grid-flow-col grid-rows-2 auto-cols-[78px] gap-1.5 overflow-x-auto px-5 py-1 sm:-mx-6 sm:scroll-px-6 sm:px-6",
        className,
      )}
    >
      {categories.map((c, i) => {
        const selected = c.id === value;
        return (
          <button
            key={c.id}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={categoryName(c, lang)}
            tabIndex={radioTabIndex(i, selectedIndex)}
            onClick={() => onChange(c.id)}
            className={cn(
              "flex snap-start flex-col items-center gap-1.5 rounded-[18px] px-1 pb-2 pt-2.5 text-center",
              "transition-[background-color,box-shadow,transform] duration-200 ease-out-quart active:scale-[0.94]",
              selected
                ? "bg-brand-500/10 ring-2 ring-brand-500/70"
                : "hover:bg-surface-sunken",
            )}
          >
            <CategoryTile category={c} className={cn("transition-transform duration-300 ease-spring", selected && "scale-110")} />
            <span
              aria-hidden
              className={cn("line-clamp-2 text-xs leading-tight", selected ? "font-semibold text-fg" : "text-fg-muted")}
            >
              {categoryName(c, lang)}
            </span>
          </button>
        );
      })}
      {manageHref && (
        <Link
          href={manageHref}
          aria-label={t("Gestionar categorías", "Manage categories")}
          className="flex snap-start flex-col items-center gap-1.5 rounded-[18px] px-1 pb-2 pt-2.5 text-center transition-colors hover:bg-surface-sunken active:scale-[0.94]"
        >
          <span className="squircle grid size-11 place-items-center border border-dashed border-line-strong text-fg-muted">
            <Settings2 aria-hidden className="size-5" />
          </span>
          <span className="text-xs leading-tight text-fg-muted">{t("Gestionar", "Manage")}</span>
        </Link>
      )}
    </div>
  );
}
